/* ------------------------------------------------------------------ *
 * Searching every board I can open — names, and the words on them.
 *
 * The words come from each board's searchText (see src/lib/searchtext.ts),
 * which the room keeps current on every save. A board last saved before
 * search existed has none yet; it is worked out from the document the first
 * time a search could reach it, and kept.
 * ------------------------------------------------------------------ */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireUser } from '../auth/guard'
import { db } from '../db'
import { boardSearchText, findHits } from '../../src/lib/searchtext'
import type { CanvasElement, CommentThread, DocBlock } from '../../src/types'

const query = z.object({ q: z.string().trim().min(2).max(100) })

/** The boards someone can open: shared with them, or in one of their teams. */
const reachable = (userId: string) => ({
  OR: [{ members: { some: { userId } } }, { team: { members: { some: { userId } } } }],
})

export async function searchRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser)

  app.get(
    '/api/search',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const parsed = query.safeParse(req.query ?? {})
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })
      const q = parsed.data.q
      const userId = req.claims!.sub

      await backfill(userId)

      // Name or words, case-blind: `mode: 'insensitive'` makes `contains`
      // ILIKE '%q%', since PostgreSQL compares text case-sensitively by
      // default. The pattern is used as given, so a typed % or _ would be a
      // wildcard — "%%" would match every board. Escaped, they are just text.
      const literal = q.replace(/[\\%_]/g, '\\$&')
      const boards = await db.board.findMany({
        where: {
          AND: [
            reachable(userId),
            {
              OR: [
                { name: { contains: literal, mode: 'insensitive' } },
                { searchText: { contains: literal, mode: 'insensitive' } },
              ],
            },
          ],
        },
        select: { id: true, name: true, searchText: true },
        orderBy: { updatedAt: 'desc' },
        take: 50,
      })

      const needle = q.toLowerCase()
      return {
        results: boards.map((board) => {
          const { hits, total } = findHits(board.searchText ?? '', q)
          return { id: board.id, nameMatch: board.name.toLowerCase().includes(needle), hits, total }
        }),
      }
    },
  )
}

/** Work out the words for any of this person's boards that have none yet. */
async function backfill(userId: string) {
  const missing = await db.board.findMany({
    where: { AND: [reachable(userId), { searchText: null }] },
    select: { id: true, doc: true, updatedAt: true },
    take: 200,
  })
  for (const board of missing) {
    const doc = (board.doc ?? {}) as {
      elements?: CanvasElement[] | null
      comments?: CommentThread[]
      docBlocks?: DocBlock[]
    }
    // updatedAt passed through unchanged: indexing a board is not editing
    // it, and "Last modified" must not jump for every board at once.
    await db.board.update({
      where: { id: board.id },
      data: { searchText: boardSearchText(doc), updatedAt: board.updatedAt },
    })
  }
}
