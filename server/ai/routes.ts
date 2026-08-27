/* ------------------------------------------------------------------ *
 * The AI command bar's endpoint.
 *
 * Behind authentication and behind the plan: an open route here is an open
 * wallet, and the canvas context it receives is somebody's board. Two things
 * can close it — a missing ANTHROPIC_API_KEY, which is the operator's doing,
 * and a Free plan, which is the customer's. /api/ai/status distinguishes them
 * so the command bar can say which one it is. The key is only ever read here.
 * ------------------------------------------------------------------ */

import type { FastifyInstance } from 'fastify'
import { requireUser } from '../auth/guard'
import { aiDenial, entitlementsFor, recordAiUse } from '../billing/entitlements'
import { OPS_TOOL, SYSTEM_PROMPT } from '../opsSchema'

const MODEL = 'claude-opus-5'

export async function aiRoutes(app: FastifyInstance) {
  /** Whether the command bar should draw itself live or locked, and why. */
  app.get('/api/ai/status', { preHandler: requireUser }, async (req) => {
    const entitlements = await entitlementsFor(req.claims!.sub)
    const denial = aiDenial(entitlements)

    return {
      // Configured *and* paid for: the bar only accepts a command when both
      // are true, so it reports the conjunction rather than the key alone.
      available: Boolean(process.env.ANTHROPIC_API_KEY) && !denial,
      configured: Boolean(process.env.ANTHROPIC_API_KEY),
      entitled: !denial,
      locked: denial?.code ?? null,
      lockedMessage: denial?.message ?? null,
      plan: entitlements.plan,
      quota:
        entitlements.limits.aiPerMonth === null
          ? null
          : { used: entitlements.aiUsed, limit: entitlements.limits.aiPerMonth },
      model: MODEL,
    }
  })

  app.post('/api/ai', { preHandler: requireUser }, async (req, reply) => {
    // The plan is checked before the key: an account that cannot use this
    // feature should be told the price, not the operator's configuration.
    // Checked here rather than only in the browser — the client's lock is a
    // courtesy, this is the one that counts.
    const denial = aiDenial(await entitlementsFor(req.claims!.sub))
    if (denial) return reply.code(402).send({ error: denial.code, message: denial.message })

    if (!process.env.ANTHROPIC_API_KEY) return reply.code(503).send({ error: 'no_api_key' })

    const body = (req.body ?? {}) as Record<string, unknown>
    const prompt = String(body.prompt ?? '').slice(0, 4000)
    const context = String(body.context ?? '').slice(0, 12000)
    if (!prompt) return reply.code(400).send({ error: 'empty_prompt' })

    try {
      const { default: Anthropic } = await import('@anthropic-ai/sdk')
      const client = new Anthropic()

      const response = await client.beta.messages.create({
        model: MODEL,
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

      if (response.stop_reason === 'refusal') {
        return { ops: [], reply: 'I could not act on that request.', engine: 'claude' }
      }

      const call = response.content.find(
        (block: { type: string; name?: string }) =>
          block.type === 'tool_use' && block.name === OPS_TOOL.name,
      ) as { input?: { ops?: unknown; reply?: unknown } } | undefined

      if (!call?.input) return reply.code(502).send({ error: 'no_tool_call' })

      // Counted against the month only now — a refusal, an upstream error or
      // a malformed reply is our problem, not the customer's allowance.
      await recordAiUse(req.claims!.sub)

      return {
        ops: Array.isArray(call.input.ops) ? call.input.ops : [],
        reply: typeof call.input.reply === 'string' ? call.input.reply : 'Done.',
        engine: 'claude',
      }
    } catch (error) {
      app.log.error({ err: error }, 'ai upstream failed')
      return reply.code(502).send({ error: 'upstream_failed', detail: (error as Error).message })
    }
  })
}
