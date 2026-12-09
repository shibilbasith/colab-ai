/* ------------------------------------------------------------------ *
 * Previewing a data source before it is connected.
 *
 * The panel sends the link here first: the person sees the columns it
 * will produce, or why it cannot be read, before anything on the board
 * changes. Once connected, refreshing is the board room's job (see
 * sync/server.ts), not this route's.
 * ------------------------------------------------------------------ */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireUser } from '../auth/guard'
import { readSource } from './read'

const previewBody = z.object({
  url: z.string().trim().min(1).max(2000),
  path: z.string().trim().max(200).optional(),
})

export async function sourceRoutes(app: FastifyInstance) {
  app.post(
    '/api/sources/preview',
    {
      preHandler: requireUser,
      // Each call is an outbound fetch this server makes on someone's say-so.
      config: { rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: (req) => req.claims?.sub ?? req.ip } },
    },
    async (req, reply) => {
      const parsed = previewBody.safeParse(req.body ?? {})
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_input', message: 'That link is not valid.' })

      const result = await readSource(parsed.data.url, parsed.data.path)
      if ('error' in result) return reply.code(422).send({ error: 'unreadable', message: result.error })
      return { kind: result.kind, ...result.data }
    },
  )
}
