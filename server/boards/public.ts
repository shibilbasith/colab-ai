/* ------------------------------------------------------------------ *
 * The public, read-only view of a board: /p/<token>.
 *
 * The one route in the app that answers without a session, so it gives out
 * as little as a picture of the board needs and nothing else:
 *   - the canvas only — not the comments, and not the written document,
 *     which people write for their team rather than for the internet;
 *   - no account ids: every element's `author` is dropped;
 *   - no data-source links: a live table's rows are shown, but the sheet
 *     or API it reads from — which may be private — is not.
 *
 * The token is its own column, not the join link's: handing a board to the
 * world must never also hand out a way into it.
 * ------------------------------------------------------------------ */

import type { FastifyInstance } from 'fastify'
import { db } from '../db'
import type { CanvasElement } from '../../src/types'

/** What an element looks like to a stranger. */
function scrub(el: CanvasElement): CanvasElement {
  const { author: _author, ...rest } = el as CanvasElement & { author?: string; source?: unknown }
  if ('source' in rest) delete (rest as { source?: unknown }).source
  return { ...rest, author: '' } as CanvasElement
}

export async function publicBoardRoutes(app: FastifyInstance) {
  app.get(
    '/api/public/:token',
    // Generous for a viewer that polls, tight enough that the token space
    // is not worth guessing at.
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { token } = req.params as { token: string }
      if (!/^[\w-]{16,40}$/.test(token)) return reply.code(404).send({ error: 'not_found' })

      const board = await db.board.findUnique({
        where: { publicToken: token },
        select: { name: true, doc: true, updatedAt: true },
      })
      if (!board) return reply.code(404).send({ error: 'not_found' })

      // The viewer re-asks every few seconds; say "nothing new" cheaply.
      const version = String(board.updatedAt.getTime())
      reply.header('Cache-Control', 'no-store')
      if ((req.query as { since?: string }).since === version) return reply.code(204).send()

      const doc = (board.doc ?? {}) as { elements?: CanvasElement[] | null }
      return {
        name: board.name,
        version,
        elements: (doc.elements ?? []).map(scrub),
      }
    },
  )
}
