/* Who may do what on a board. Shared by the HTTP routes and the sync server,
 * so there is exactly one answer to the question. */

import { Role, TeamRole } from '@prisma/client'
import { randomBytes } from 'node:crypto'
import { db } from '../db'

/** Ascending authority. A check is "is your rank at least this one". */
const RANK: Record<Role, number> = { viewer: 0, commenter: 1, editor: 2, owner: 3 }

export const atLeast = (role: Role, minimum: Role) => RANK[role] >= RANK[minimum]

export const canEdit = (role: Role) => atLeast(role, Role.editor)
export const canComment = (role: Role) => atLeast(role, Role.commenter)

/**
 * What belonging to a team gives you on its boards. Admins run the team, so
 * they own every board in it — they can share, rename and delete any of
 * them. Members can open and edit every one.
 */
export const roleFromTeam = (role: TeamRole): Role =>
  role === TeamRole.member ? Role.editor : Role.owner

/**
 * The caller's role on a board, or null if they cannot open it at all.
 *
 * Two ways in: a membership of the board itself (it was shared with you),
 * and a membership of the team it belongs to. When both apply the higher
 * wins — a team member who was also made owner of one board by its link
 * keeps that.
 */
export async function roleOn(boardId: string, userId: string): Promise<Role | null> {
  const board = await db.board.findUnique({
    where: { id: boardId },
    select: {
      members: { where: { userId }, select: { role: true } },
      team: { select: { members: { where: { userId }, select: { role: true } } } },
    },
  })
  if (!board) return null
  const direct = board.members[0]?.role ?? null
  const viaTeam = board.team?.members[0] ? roleFromTeam(board.team.members[0].role) : null
  if (!direct) return viaTeam
  if (!viaTeam) return direct
  return RANK[viaTeam] > RANK[direct] ? viaTeam : direct
}

/** The caller's role in a team, or null if they are not in it. */
export async function teamRoleOn(teamId: string, userId: string): Promise<TeamRole | null> {
  const member = await db.teamMember.findUnique({
    where: { teamId_userId: { teamId, userId } },
    select: { role: true },
  })
  return member?.role ?? null
}

/** Admins and the owner run a team; members take part in it. */
export const runsTeam = (role: TeamRole | null) => role === TeamRole.owner || role === TeamRole.admin

/** 24 bytes of base64url — unguessable, and short enough to paste in chat. */
export const newShareToken = () => randomBytes(24).toString('base64url').slice(0, 32)
