/* ------------------------------------------------------------------ *
 * The bridge between the HTTP routes and the sync server's live rooms.
 *
 * Two things the routes need to know or do about a board that is open right
 * now: who is on it, and — when it is deleted — that everyone has to be put
 * off it. Both live in the sync server's in-memory rooms, and the routes are
 * registered before that server exists, so it publishes its handles here on
 * start-up rather than either side holding a second copy of the state.
 * ------------------------------------------------------------------ */

import type { Role } from '@prisma/client'

export interface OnlineUser {
  userId: string
  name: string
  initials: string
  color: string
}

interface Bridge {
  /** Online members per board, for the board list. */
  online: (boardIds: string[]) => Map<string, OnlineUser[]>
  /** Drop everyone from a board and forget it, without saving it back. */
  close: (boardId: string) => void
  /** Re-stamp a person's role on their open sockets; null puts them off the board. */
  setRole: (boardId: string, userId: string, role: Role | null) => void
}

let bridge: Bridge | null = null

export const setRoomBridge = (next: Bridge) => {
  bridge = next
}

/** Online members per board, empty for any board with no open room. */
export const onlineOn = (boardIds: string[]): Map<string, OnlineUser[]> =>
  bridge ? bridge.online(boardIds) : new Map()

/**
 * Close a board's room before its row is deleted: a pending save would
 * otherwise try to write a board that no longer exists, and the people still
 * connected would sit on a document nothing is behind.
 */
export const closeBoardRoom = (boardId: string) => bridge?.close(boardId)

/**
 * A role changed (or a member was removed) while they may be on the board.
 * The sync server fixes a role at connect time, so without this the change
 * would only land on their next reconnect.
 */
export const setLiveRole = (boardId: string, userId: string, role: Role | null) =>
  bridge?.setRole(boardId, userId, role)
