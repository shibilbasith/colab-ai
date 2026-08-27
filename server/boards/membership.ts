/* Who may do what on a board. Shared by the HTTP routes and the sync server,
 * so there is exactly one answer to the question. */

import { Role } from '@prisma/client'
import { randomBytes } from 'node:crypto'
import { db } from '../db'

/** Ascending authority. A check is "is your rank at least this one". */
const RANK: Record<Role, number> = { viewer: 0, commenter: 1, editor: 2, owner: 3 }

export const atLeast = (role: Role, minimum: Role) => RANK[role] >= RANK[minimum]

export const canEdit = (role: Role) => atLeast(role, Role.editor)
export const canComment = (role: Role) => atLeast(role, Role.commenter)

/** The caller's role on a board, or null if they are not a member at all. */
export async function roleOn(boardId: string, userId: string): Promise<Role | null> {
  const member = await db.boardMember.findUnique({
    where: { boardId_userId: { boardId, userId } },
    select: { role: true },
  })
  return member?.role ?? null
}

/** 24 bytes of base64url — unguessable, and short enough to paste in chat. */
export const newShareToken = () => randomBytes(24).toString('base64url').slice(0, 32)
