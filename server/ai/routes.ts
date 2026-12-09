/* ------------------------------------------------------------------ *
 * The AI command bar's endpoint.
 *
 * Behind authentication and behind the plan: an open route here is an open
 * wallet, and the canvas context it receives is somebody's board. Two things
 * can close it — no provider key, which is the operator's doing, and a Free
 * plan, which is the customer's. /api/ai/status distinguishes them so the
 * command bar can say which one it is. Keys are only ever read here and in
 * the provider modules beside this file.
 *
 * Two providers answer to the same contract — one forced call to
 * apply_canvas_ops, ops and a sentence back. OpenAI wins when both are
 * configured, because a deployment that sets OPENAI_API_KEY has chosen it.
 * ------------------------------------------------------------------ */

import type { FastifyInstance } from 'fastify'
import { requireUser } from '../auth/guard'
import { aiDenial, entitlementsFor, recordAiUse, type AiDenial } from '../billing/entitlements'
import { OPS_TOOL, SYSTEM_PROMPT } from '../opsSchema'
import { askOpenAi, openAiConfig, RateLimited, writeWithOpenAi, type AiAnswer } from './openai'

const CLAUDE_MODEL = 'claude-opus-5'

type Engine = 'openai' | 'claude'

/** Which provider this deployment will use, and under which model. */
function provider(): { engine: Engine; model: string } | null {
  const openai = openAiConfig()
  if (openai) return { engine: 'openai', model: openai.model }
  if (process.env.ANTHROPIC_API_KEY) return { engine: 'claude', model: CLAUDE_MODEL }
  return null
}

async function askClaude(prompt: string, context: string): Promise<AiAnswer | 'refused'> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic()

  const response = await client.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    // Adaptive thinking is the current API; budget_tokens is gone on Opus 5.
    thinking: { type: 'adaptive' },
    // Route around a safety refusal instead of failing the request.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    tools: [OPS_TOOL],
    tool_choice: { type: 'tool', name: OPS_TOOL.name },
    messages: [
      {
        role: 'user',
        content: `Current canvas:\n${context || '(empty canvas)'}\n\nRequest: ${prompt}`,
      },
    ],
  // The SDK's published types trail the fallbacks beta; the wire shape
  // above is what the API expects.
  } as never)

  if (response.stop_reason === 'refusal') return 'refused'

  const call = response.content.find(
    (block: { type: string; name?: string }) =>
      block.type === 'tool_use' && block.name === OPS_TOOL.name,
  ) as { input?: { ops?: unknown; reply?: unknown } } | undefined

  if (!call?.input) throw new Error('no_tool_call')

  return {
    ops: Array.isArray(call.input.ops) ? call.input.ops : [],
    reply: typeof call.input.reply === 'string' ? call.input.reply : 'Done.',
  }
}

/* ------------------------------ the document ------------------------------ */

/**
 * The document asks for writing, not for ops: markdown comes back and the
 * browser turns it into blocks with the same reader a paste goes through.
 * So the prompt pins the dialect to what that reader understands.
 */
const DOC_SYSTEM_PROMPT = `You are the writing assistant inside a collaborative document editor.

You are given the current document as markdown and a request. Where the request is about the whole document, use all of it. The line "[[AI: write here]]" marks where your text will be inserted. When a SELECTION is given, the request is about that text and your answer will replace it.

Answer with the text to put in the document and nothing else: no preamble ("Sure, here is…"), no closing remarks, no wrapping code fence around the whole answer.

Write in markdown, limited to what the editor supports:
- headings: #, ##, ###
- lists: "- " bullets, "1. " numbered, "- [ ] " to-dos; indent nested items by two spaces
- "> " quotes, fenced code blocks, "---" dividers
- inline: **bold**, *italic*, \`code\`, [links](https://…)
No tables, no images, no HTML.

Match the document's language and tone. When replacing a selection, keep roughly its length and form unless asked otherwise, and do not add headings to a sentence.`

async function writeWithClaude(user: string): Promise<string | 'refused'> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic()

  const response = await client.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: DOC_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: user }],
  } as never)

  if (response.stop_reason === 'refusal') return 'refused'

  const text = response.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('')
  if (!text.trim()) throw new Error('empty_reply')
  return text
}

/** A model that wraps its whole answer in a fence has not answered in blocks. */
function unwrapFence(text: string): string {
  const fenced = text.trim().match(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/)
  return fenced ? fenced[1] : text.trim()
}

/** Whether buying something would lift this refusal. */
const upgradeFor = (denial: AiDenial) => denial.code === 'ai_locked' || denial.upgrade

export async function aiRoutes(app: FastifyInstance) {
  /** Whether the command bar should draw itself live or locked, and why. */
  app.get('/api/ai/status', { preHandler: requireUser }, async (req) => {
    const entitlements = await entitlementsFor(req.claims!.sub)
    const denial = aiDenial(entitlements)
    const configured = provider()

    return {
      // Configured *and* paid for: the bar only accepts a command when both
      // are true, so it reports the conjunction rather than the key alone.
      available: Boolean(configured) && !denial,
      configured: Boolean(configured),
      entitled: !denial,
      locked: denial?.code ?? null,
      lockedMessage: denial?.message ?? null,
      lockedUpgrade: denial ? upgradeFor(denial) : false,
      plan: entitlements.plan,
      quota:
        entitlements.limits.aiPerMonth === null
          ? null
          : { used: entitlements.aiUsed, limit: entitlements.limits.aiPerMonth },
      engine: configured?.engine ?? null,
      model: configured?.model ?? null,
    }
  })

  app.post('/api/ai', { preHandler: requireUser }, async (req, reply) => {
    // The plan is checked before the key: an account that cannot use this
    // feature should be told the price, not the operator's configuration.
    // Checked here rather than only in the browser — the client's lock is a
    // courtesy, this is the one that counts.
    const denial = aiDenial(await entitlementsFor(req.claims!.sub))
    if (denial) return reply.code(402).send({ error: denial.code, message: denial.message, upgrade: upgradeFor(denial) })

    const configured = provider()
    if (!configured) return reply.code(503).send({ error: 'no_api_key' })

    const body = (req.body ?? {}) as Record<string, unknown>
    const prompt = String(body.prompt ?? '').slice(0, 4000)
    // Room for a selection given in full on top of the board listing.
    const context = String(body.context ?? '').slice(0, 24000)
    if (!prompt) return reply.code(400).send({ error: 'empty_prompt' })

    try {
      const answer =
        configured.engine === 'openai'
          ? await askOpenAi(openAiConfig()!, prompt, context)
          : await askClaude(prompt, context)

      if (answer === 'refused') {
        return { ops: [], reply: 'I could not act on that request.', engine: configured.engine }
      }

      // Counted against the month only now — a refusal, an upstream error or
      // a malformed reply is our problem, not the customer's allowance.
      await recordAiUse(req.claims!.sub)

      return { ops: answer.ops, reply: answer.reply, engine: configured.engine }
    } catch (error) {
      // The server's own ceiling, not the customer's: say so plainly rather
      // than reporting it as an upstream fault.
      if (error instanceof RateLimited) {
        return reply.code(429).send({ error: 'rate_limited', message: error.message })
      }
      app.log.error({ err: error }, 'ai upstream failed')
      return reply.code(502).send({ error: 'upstream_failed', detail: (error as Error).message })
    }
  })

  /** Writing for the document: continue, summarise, rewrite a selection. */
  app.post('/api/ai/doc', { preHandler: requireUser }, async (req, reply) => {
    const denial = aiDenial(await entitlementsFor(req.claims!.sub))
    if (denial) return reply.code(402).send({ error: denial.code, message: denial.message, upgrade: upgradeFor(denial) })

    const configured = provider()
    if (!configured) return reply.code(503).send({ error: 'no_api_key' })

    const body = (req.body ?? {}) as Record<string, unknown>
    const prompt = String(body.prompt ?? '').slice(0, 4000).trim()
    const title = String(body.title ?? '').slice(0, 200)
    const document = String(body.document ?? '').slice(0, 24000)
    const selection = String(body.selection ?? '').slice(0, 8000)
    if (!prompt) return reply.code(400).send({ error: 'empty_prompt' })

    const user = [
      `Document title: ${title || 'Untitled'}`,
      `Document:\n${document.trim() || '(empty document)'}`,
      selection ? `SELECTION:\n${selection}` : '',
      `Request: ${prompt}`,
    ]
      .filter(Boolean)
      .join('\n\n')

    try {
      const answer =
        configured.engine === 'openai'
          ? await writeWithOpenAi(openAiConfig()!, DOC_SYSTEM_PROMPT, user)
          : await writeWithClaude(user)

      if (answer === 'refused') {
        return reply.code(422).send({ error: 'refused', message: 'I could not write that.' })
      }

      await recordAiUse(req.claims!.sub)
      return { text: unwrapFence(answer), engine: configured.engine }
    } catch (error) {
      if (error instanceof RateLimited) {
        return reply.code(429).send({ error: 'rate_limited', message: error.message })
      }
      app.log.error({ err: error }, 'ai doc upstream failed')
      return reply.code(502).send({ error: 'upstream_failed', detail: (error as Error).message })
    }
  })
}
