/* ------------------------------------------------------------------ *
 * Boards and the links that share them.
 *
 * A board is reached at /b/<id>; a link handed to someone else is
 * /join/<shareToken>, which adds them as a member and forwards them on. The
 * token is separate from the id precisely so it can be rotated: revoking a
 * link should not change the URL the existing members have bookmarked.
 * ------------------------------------------------------------------ */

import { Role } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { attachUser, requireUser } from '../auth/guard'
import { safeNext } from '../auth/google'
import { boardDenial, entitlementsFor, teamBoardDenial, teamEntitlements } from '../billing/entitlements'
import { db } from '../db'
import { closeBoardRoom, onlineOn, setLiveRole } from '../sync/rooms'
import { initialsOf } from '../users'
import { atLeast, newShareToken, roleFromTeam, roleOn, teamRoleOn } from './membership'

/** Templates are built by the first client to open the board, not stored
 *  here: the doc is left null and the name of the builder recorded beside
 *  it, through the same path an empty room already used. */
const BLANK_DOC = { elements: [], comments: [], docBlocks: [] }

/** Must stay in step with the builders in src/state/templates.ts. */
const TEMPLATES = ['blank', 'demo', 'flowchart', 'retro', 'kanban', 'roadmap', 'mindmap', 'brainstorm'] as const

const createBody = z.object({
  name: z.string().trim().min(1).max(200).default('Untitled board'),
  template: z.enum(TEMPLATES).default('demo'),
  /** Make it in a team, and optionally straight into one of its folders. */
  teamId: z.string().max(64).optional(),
  folderId: z.string().max(64).optional(),
})

const patchBody = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  shareRole: z.enum([Role.viewer, Role.commenter, Role.editor]).optional(),
  shareEnabled: z.boolean().optional(),
  /** Switch the public, read-only link on (a fresh token) or off (gone). */
  publicLink: z.boolean().optional(),
  /** File it in a folder of its team, or null to take it out of one. */
  folderId: z.string().max(64).nullable().optional(),
  /** Move a personal board into a team, or a team board back out (null). */
  teamId: z.string().max(64).nullable().optional(),
})

export async function boardRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser)

  const me = (req: { claims?: { sub: string } }) => req.claims!.sub

  /**
   * Every board I can open, most recently touched first: the ones shared
   * with me directly, and every board in every team I am in.
   */
  app.get('/api/boards', async (req) => {
    const userId = me(req)
    const boards = await db.board.findMany({
      where: {
        OR: [{ members: { some: { userId } } }, { team: { members: { some: { userId } } } }],
      },
      include: {
        _count: { select: { members: true } },
        owner: true,
        members: { where: { userId }, select: { role: true, joinedAt: true } },
        team: { select: { members: { where: { userId }, select: { role: true, joinedAt: true } } } },
      },
      orderBy: { updatedAt: 'desc' },
    })

    // Live from the sync server's open rooms: the same people the canvas
    // would show as cursors, minus anyone who is only a stored member.
    const online = onlineOn(boards.map((board) => board.id))

    return {
      boards: boards.map((board) => {
        const direct = board.members[0]
        const viaTeam = board.team?.members[0]
        const teamRole = viaTeam ? roleFromTeam(viaTeam.role) : null
        // The same rule roleOn applies, from rows already in hand.
        const role =
          direct && teamRole ? (atLeast(teamRole, direct.role) ? teamRole : direct.role) : (direct?.role ?? teamRole!)
        return {
          id: board.id,
          name: board.name,
          role,
          teamId: board.teamId,
          folderId: board.folderId,
          memberCount: board._count.members,
          updatedAt: board.updatedAt,
          createdAt: board.createdAt,
          joinedAt: direct?.joinedAt ?? viaTeam?.joinedAt ?? board.createdAt,
          owner: {
            id: board.owner.id,
            name: board.owner.name,
            initials: initialsOf(board.owner.name),
            color: board.owner.color,
            avatarUrl: board.owner.avatarUrl,
          },
          online: online.get(board.id) ?? [],
        }
      }),
    }
  })

  app.post('/api/boards', async (req, reply) => {
    const parsed = createBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })

    const { teamId, folderId } = parsed.data
    if (teamId) {
      // A team board counts against the team's allowance, not yours.
      if (!(await teamRoleOn(teamId, me(req)))) return reply.code(404).send({ error: 'not_found' })
      if (folderId && !(await db.folder.findFirst({ where: { id: folderId, teamId }, select: { id: true } }))) {
        return reply.code(400).send({ error: 'invalid_input' })
      }
      const full = teamBoardDenial(await teamEntitlements(teamId))
      if (full) return reply.code(402).send({ error: full.code, message: full.message, limit: full.limit })
    }

    // The plan's ceiling counts boards you own. A board someone shared with
    // you is theirs, and costs you nothing — which is what keeps the free
    // plan usable for the person being invited rather than the one inviting.
    const denial = teamId ? null : boardDenial(await entitlementsFor(me(req)))
    if (denial) {
      return reply
        .code(402)
        .send({ error: denial.code, message: denial.message, limit: denial.limit, used: denial.used })
    }

    const board = await db.board.create({
      data: {
        name: parsed.data.name,
        ownerId: me(req),
        doc:
          parsed.data.template === 'blank'
            ? BLANK_DOC
            : { elements: null, comments: [], template: parsed.data.template },
        shareToken: newShareToken(),
        ...(teamId ? { teamId, folderId: folderId || null } : {}),
        // The owner is an ordinary member row too, so every permission check
        // is one lookup rather than "member row, or else compare ownerId".
        members: { create: { userId: me(req), role: Role.owner } },
      },
    })
    return reply.code(201).send({ board: { id: board.id, name: board.name, role: Role.owner, teamId: board.teamId } })
  })

  /** Metadata, my role, and — for the owner — the share link and roster. */
  app.get('/api/boards/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const role = await roleOn(id, me(req))
    if (!role) return reply.code(404).send({ error: 'not_found' })

    const board = await db.board.findUnique({
      where: { id },
      include: { members: { include: { user: true }, orderBy: { joinedAt: 'asc' } } },
    })
    if (!board) return reply.code(404).send({ error: 'not_found' })

    return {
      board: {
        id: board.id,
        name: board.name,
        role,
        shareRole: board.shareRole,
        shareEnabled: board.shareEnabled,
        // Only the owner can hand out or revoke access, so only the owner
        // needs the token.
        shareUrl: role === Role.owner ? `/join/${board.shareToken}` : null,
        // Anyone on the board may see the public link exists; only the owner
        // controls it, but it is public by definition.
        publicUrl: board.publicToken ? `/p/${board.publicToken}` : null,
        members: board.members.map((m) => ({
          id: m.user.id,
          name: m.user.name,
          email: role === Role.owner ? m.user.email : null,
          color: m.user.color,
          initials: initialsOf(m.user.name),
          role: m.role,
        })),
      },
    }
  })

  app.patch('/api/boards/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const role = await roleOn(id, me(req))
    if (!role) return reply.code(404).send({ error: 'not_found' })

    const parsed = patchBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })

    // Editors may rename a board; only the owner controls who gets in.
    const touchesSharing =
      parsed.data.shareRole !== undefined ||
      parsed.data.shareEnabled !== undefined ||
      parsed.data.publicLink !== undefined
    if (touchesSharing && role !== Role.owner) return reply.code(403).send({ error: 'forbidden' })
    if (parsed.data.name !== undefined && !atLeast(role, Role.editor)) {
      return reply.code(403).send({ error: 'forbidden' })
    }

    const { teamId, folderId, publicLink, ...rest } = parsed.data
    const data: Record<string, unknown> = { ...rest }
    // Off means the token is gone, so every copy of the link dies with it;
    // on again is a new token, not the old one back.
    if (publicLink !== undefined) data.publicToken = publicLink ? newShareToken() : null
    const current = await db.board.findUnique({ where: { id }, select: { teamId: true } })
    if (!current) return reply.code(404).send({ error: 'not_found' })

    // Moving between personal and team is the owner's decision, and you can
    // only move a board into a team you are in.
    if (teamId !== undefined && teamId !== current.teamId) {
      if (role !== Role.owner) return reply.code(403).send({ error: 'forbidden' })
      if (teamId) {
        if (!(await teamRoleOn(teamId, me(req)))) return reply.code(404).send({ error: 'not_found' })
        const full = teamBoardDenial(await teamEntitlements(teamId))
        if (full) return reply.code(402).send({ error: full.code, message: full.message, limit: full.limit })
      }
      data.teamId = teamId
      data.folderId = null
    }

    // Filing is housekeeping: anyone who can edit the board can move it between folders.
    if (folderId !== undefined) {
      if (!atLeast(role, Role.editor)) return reply.code(403).send({ error: 'forbidden' })
      const inTeam = (data.teamId as string | null | undefined) ?? current.teamId
      if (folderId) {
        const folder = await db.folder.findUnique({ where: { id: folderId }, select: { teamId: true } })
        if (!folder || folder.teamId !== inTeam) return reply.code(400).send({ error: 'invalid_input' })
      }
      data.folderId = folderId
    }

    const board = await db.board.update({ where: { id }, data })
    return {
      board: {
        id: board.id,
        name: board.name,
        shareRole: board.shareRole,
        shareEnabled: board.shareEnabled,
        teamId: board.teamId,
        folderId: board.folderId,
        publicUrl: board.publicToken ? `/p/${board.publicToken}` : null,
      },
    }
  })

  /**
   * Delete a board, for everyone. Owner only, and irreversible: the document
   * lives in the row being removed, so there is nothing left to restore from.
   * Membership rows go with it through the schema's cascade.
   */
  app.delete('/api/boards/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    if ((await roleOn(id, me(req))) !== Role.owner) {
      return reply.code(403).send({ error: 'forbidden' })
    }

    // Put everyone off the board before the row goes, so a debounced save
    // cannot land on a board that no longer exists.
    closeBoardRoom(id)
    await db.board.delete({ where: { id } })
    req.log.info({ boardId: id }, 'board deleted')
    return { ok: true }
  })

  /** Burn every link handed out so far and mint a new one. */
  app.post('/api/boards/:id/share/rotate', async (req, reply) => {
    const { id } = req.params as { id: string }
    if ((await roleOn(id, me(req))) !== Role.owner) {
      return reply.code(403).send({ error: 'forbidden' })
    }
    const board = await db.board.update({
      where: { id },
      data: { shareToken: newShareToken() },
    })
    return { shareUrl: `/join/${board.shareToken}` }
  })

  app.delete('/api/boards/:id/members/:userId', async (req, reply) => {
    const { id, userId } = req.params as { id: string; userId: string }
    if ((await roleOn(id, me(req))) !== Role.owner) {
      return reply.code(403).send({ error: 'forbidden' })
    }
    // Removing the owner would leave a board nobody can administer.
    if (userId === me(req)) return reply.code(400).send({ error: 'cannot_remove_owner' })

    await db.boardMember.deleteMany({ where: { boardId: id, userId } })
    // They may still reach the board through its team.
    setLiveRole(id, userId, await roleOn(id, userId))
    return { ok: true }
  })

  app.patch('/api/boards/:id/members/:userId', async (req, reply) => {
    const { id, userId } = req.params as { id: string; userId: string }
    if ((await roleOn(id, me(req))) !== Role.owner) {
      return reply.code(403).send({ error: 'forbidden' })
    }
    if (userId === me(req)) return reply.code(400).send({ error: 'cannot_demote_owner' })

    const parsed = z
      .object({ role: z.enum([Role.viewer, Role.commenter, Role.editor]) })
      .safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })

    await db.boardMember.update({
      where: { boardId_userId: { boardId: id, userId } },
      data: { role: parsed.data.role },
    })
    // Their team may give them more than this row does; push the effective role.
    const effective = await roleOn(id, userId)
    if (effective) setLiveRole(id, userId, effective)
    return { ok: true, role: effective }
  })
}

/* ---------------------------------------------------------------- *
 * The join link. Registered outside boardRoutes because it must be
 * reachable while signed out — that is the whole point of the bounce.
 * ---------------------------------------------------------------- */

export async function joinRoute(app: FastifyInstance) {
  app.get('/join/:token', async (req, reply) => {
    const { token } = req.params as { token: string }
    const here = safeNext(`/join/${encodeURIComponent(token)}`)

    // Anonymous: sign in first, then come straight back here. This is what
    // makes "only signed-in people can collaborate" true of shared links too.
    await attachUser(req)
    if (!req.claims) return reply.redirect(`/login?next=${encodeURIComponent(here)}`)

    const board = await db.board.findUnique({ where: { shareToken: token } })
    if (!board) return reply.redirect('/?error=bad_link')

    const existing = await roleOn(board.id, req.claims.sub)
    if (existing) return reply.redirect(`/b/${board.id}`)

    if (!board.shareEnabled) return reply.redirect('/?error=link_disabled')

    await db.boardMember.create({
      data: { boardId: board.id, userId: req.claims.sub, role: board.shareRole },
    })
    return reply.redirect(`/b/${board.id}`)
  })
}
