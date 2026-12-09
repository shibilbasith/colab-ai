/* ------------------------------------------------------------------ *
 * The OpenAI side of the command bar.
 *
 * Same contract as the Claude path: one forced call to apply_canvas_ops,
 * and nothing but ops and a sentence comes back. The differences are all
 * dialect — OpenAI wants the tool under `function`, wants a JSON Schema
 * without union `type` arrays, and hands the arguments back as a string
 * rather than a parsed object.
 * ------------------------------------------------------------------ */

import { OPS_TOOL, SYSTEM_PROMPT } from '../opsSchema'

const ENDPOINT = 'https://api.openai.com/v1/chat/completions'

export interface AiAnswer {
  ops: unknown[]
  reply: string
}

/**
 * OpenAI's schema validator rejects `type: ['string', 'number']`, which the
 * shared tool uses for connect's endpoints. Rewriting to `anyOf` keeps one
 * source of truth for the ops vocabulary instead of a second copy that
 * drifts the first time a field is added.
 */
function toOpenAiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toOpenAiSchema)
  if (!node || typeof node !== 'object') return node

  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === 'type' && Array.isArray(value)) {
      out.anyOf = value.map((t) => ({ type: t }))
      continue
    }
    out[key] = toOpenAiSchema(value)
  }
  return out
}

const TOOL = {
  type: 'function' as const,
  function: {
    name: OPS_TOOL.name,
    description: OPS_TOOL.description,
    parameters: toOpenAiSchema(OPS_TOOL.input_schema),
  },
}

/* ---------------------------- rate limiting ---------------------------- */

/**
 * A ceiling this process keeps itself, so a runaway client is refused here
 * rather than on the account's bill. Per-process and in memory: it is a
 * guard rail on one box, not a distributed quota — the per-customer count
 * that actually meters the product lives in entitlements.
 */
const calls: number[] = []

function withinRateLimit(perMinute: number): boolean {
  const cutoff = Date.now() - 60_000
  while (calls.length && calls[0] < cutoff) calls.shift()
  if (calls.length >= perMinute) return false
  calls.push(Date.now())
  return true
}

export class RateLimited extends Error {
  constructor(perMinute: number) {
    super(`More than ${perMinute} AI commands in a minute on this server. Try again shortly.`)
    this.name = 'RateLimited'
  }
}

/* ------------------------------ the call ------------------------------- */

export interface OpenAiConfig {
  apiKey: string
  model: string
  fallbackModel: string | null
  temperature: number
  maxTokens: number
  rateLimitPerMinute: number
}

export function openAiConfig(): OpenAiConfig | null {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return null

  const number = (name: string, fallback: number) => {
    const value = Number(process.env[name])
    return Number.isFinite(value) ? value : fallback
  }

  return {
    apiKey,
    model: process.env.OPENAI_MODEL || 'gpt-4.1-mini-2025-04-14',
    fallbackModel: process.env.OPENAI_FALLBACK_MODEL || null,
    temperature: number('OPENAI_TEMPERATURE', 0.5),
    maxTokens: number('OPENAI_MAX_TOKENS', 10_000),
    rateLimitPerMinute: number('OPENAI_RATE_LIMIT_PER_MINUTE', 1000),
  }
}

async function callOnce(
  config: OpenAiConfig,
  model: string,
  prompt: string,
  context: string,
): Promise<AiAnswer> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: config.temperature,
      max_tokens: config.maxTokens,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Current canvas:\n${context || '(empty canvas)'}\n\nRequest: ${prompt}`,
        },
      ],
      tools: [TOOL],
      // Forced, for the same reason Claude's path forces it: a prose answer
      // would leave the canvas untouched and the user staring at a sentence.
      tool_choice: { type: 'function', function: { name: OPS_TOOL.name } },
    }),
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`openai ${res.status}: ${detail.slice(0, 400)}`)
  }

  const data = (await res.json()) as {
    choices?: { message?: { tool_calls?: { function?: { name?: string; arguments?: string } }[] } }[]
  }

  const call = data.choices?.[0]?.message?.tool_calls?.find(
    (c) => c.function?.name === OPS_TOOL.name,
  )
  if (!call?.function?.arguments) throw new Error('no_tool_call')

  // The arguments are a string the model wrote, so a truncated or malformed
  // reply is an upstream failure rather than something to hand to the client.
  let parsed: { ops?: unknown; reply?: unknown }
  try {
    parsed = JSON.parse(call.function.arguments)
  } catch {
    throw new Error('tool_arguments_not_json')
  }

  return {
    ops: Array.isArray(parsed.ops) ? parsed.ops : [],
    reply: typeof parsed.reply === 'string' ? parsed.reply : 'Done.',
  }
}

/** One command. Falls back to the second model once if the first errors. */
export async function askOpenAi(
  config: OpenAiConfig,
  prompt: string,
  context: string,
): Promise<AiAnswer> {
  if (!withinRateLimit(config.rateLimitPerMinute)) throw new RateLimited(config.rateLimitPerMinute)

  try {
    return await callOnce(config, config.model, prompt, context)
  } catch (error) {
    if (!config.fallbackModel || config.fallbackModel === config.model) throw error
    return callOnce(config, config.fallbackModel, prompt, context)
  }
}

/* ---------------------------- plain writing ---------------------------- */

/**
 * The document's side: no tool, just prose back. Markdown, because that is
 * what the document reads when it turns the answer into blocks.
 */
async function writeOnce(config: OpenAiConfig, model: string, system: string, user: string): Promise<string> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: config.temperature,
      max_tokens: config.maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`openai ${res.status}: ${detail.slice(0, 400)}`)
  }

  const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] }
  const text = data.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) throw new Error('empty_reply')
  return text
}

/** One piece of writing. Same rate limit and fallback as a canvas command. */
export async function writeWithOpenAi(config: OpenAiConfig, system: string, user: string): Promise<string> {
  if (!withinRateLimit(config.rateLimitPerMinute)) throw new RateLimited(config.rateLimitPerMinute)

  try {
    return await writeOnce(config, config.model, system, user)
  } catch (error) {
    if (!config.fallbackModel || config.fallbackModel === config.model) throw error
    return writeOnce(config, config.fallbackModel, system, user)
  }
}
