/* ------------------------------------------------------------------ *
 * The inbox, and who can be @mentioned on a board.
 *
 * Notifications are written by the sync server (see `notifyMentions`
 * below), because that is where a comment arrives; these routes only read
 * them and mark them read.
 * ------------------------------------------------------------------ */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireUser } from '../auth/guard'
import { roleOn } from '../boards/membership'
import { db } from '../db'
import { initialsOf } from '../users'

const INBOX_SIZE = 30
const MAX_MENTIONS = 20

const markRead = z.object({ ids: z.array(z.string().max(64)).max(100).optional() })

export async function notificationRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser)
  const me = (req: { claims?: { sub: string } }) => req.claims!.sub

  app.get('/api/notifications', async (req) => {
    const userId = me(req)
    const [items, unread] = await Promise.all([
      db.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: INBOX_SIZE,
        include: { board: { select: { name: true } } },
      }),
      db.notification.count({ where: { userId, readAt: null } }),
    ])
    return {
      unread,
      items: items.map((n) => ({
        id: n.id,
        kind: n.kind,
        boardId: n.boardId,
        boardName: n.board.name,
        threadId: n.threadId,
        actorName: n.actorName,
        body: n.body,
        read: !!n.readAt,
        at: n.createdAt.getTime(),
      })),
    }
  })

  /** Mark some read, or every one when no ids are given. */
  app.post('/api/notifications/read', async (req, reply) => {
    const parsed = markRead.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })
    const { ids } = parsed.data
    await db.notification.updateMany({
      where: { userId: me(req), readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    })
    return { ok: true }
  })

  /**
   * Everyone who can open the board: the people it was shared with, and the
   * members of its team. Anyone on the board may see this — it is who they
   * can mention, not who controls access.
   */
  app.get('/api/boards/:id/people', async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!(await roleOn(id, me(req)))) return reply.code(404).send({ error: 'not_found' })
    const board = await db.board.findUnique({
      where: { id },
      select: {
        members: { select: { user: { select: { id: true, name: true, color: true } } } },
        team: { select: { members: { select: { user: { select: { id: true, name: true, color: true } } } } } },
      },
    })
    if (!board) return reply.code(404).send({ error: 'not_found' })
    const people = new Map<string, { id: string; name: string; color: string; initials: string }>()
    for (const { user } of [...board.members, ...(board.team?.members ?? [])]) {
      people.set(user.id, { id: user.id, name: user.name, color: user.color, initials: initialsOf(user.name) })
    }
    return { people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)) }
  })
}

/**
 * Called by the sync server with the replies a person just added. Each
 * mention of someone else who can open the board becomes one notification;
 * a mention of anyone who cannot is dropped, so a comment cannot be used
 * to reach strangers.
 */
export async function notifyMentions(
  boardId: string,
  actor: { id: string; name: string },
  replies: { threadId: string; body: string; mentions: string[] }[],
): Promise<void> {
  const rows: {
    userId: string
    boardId: string
    actorId: string
    actorName: string
    kind: string
    threadId: string
    body: string
  }[] = []
  const allowed = new Map<string, boolean>()

  for (const r of replies) {
    const targets = [...new Set(r.mentions)].filter((id) => typeof id === 'string' && id !== actor.id)
    for (const userId of targets.slice(0, MAX_MENTIONS)) {
      if (!allowed.has(userId)) allowed.set(userId, !!(await roleOn(boardId, userId)))
      if (!allowed.get(userId)) continue
      rows.push({
        userId,
        boardId,
        actorId: actor.id,
        actorName: actor.name.slice(0, 120),
        kind: 'mention',
        threadId: r.threadId.slice(0, 64),
        body: r.body.slice(0, 500),
      })
    }
  }
  if (rows.length) await db.notification.createMany({ data: rows })
}
