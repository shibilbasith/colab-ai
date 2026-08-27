/* ------------------------------------------------------------------ *
 * Wire protocol for live collaboration.
 *
 * Document changes travel as element-level deltas, not whole snapshots, so
 * two people editing different blocks at the same time do not clobber each
 * other. Ordering rides along as a plain id list, which is enough to keep
 * z-order consistent without a CRDT.
 *
 * Identity is not on this wire in the outbound direction. A client says where
 * its cursor is and what it selected; who it *is* and what it is allowed to do
 * are decided by the server from the session cookie on the upgrade, and sent
 * back in `init`. Anything else would let a peer name itself an editor.
 * ------------------------------------------------------------------ */

import type { CanvasElement, CommentThread, Peer, Point, Role, Tool } from '../types'

/** Elements changed since the sender's last message, plus the new z-order. */
export interface Delta {
  upserts: CanvasElement[]
  removes: string[]
  order: string[]
}

/** The mutable part of a peer — the only part a client gets to assert. */
export interface PresencePatch {
  cursor: Point | null
  selection: string[]
  tool: Tool
}

export type ClientMessage =
  | { t: 'presence'; presence: PresencePatch }
  | { t: 'ops'; delta: Delta }
  | { t: 'comments'; comments: CommentThread[] }
  /** Seeds a board that has no document yet. */
  | { t: 'full'; elements: CanvasElement[]; comments: CommentThread[] }
  /** A new board title. Persisted by the server, which owns the board row. */
  | { t: 'rename'; name: string }

export type ServerMessage =
  | {
      t: 'init'
      /** Who the server decided you are. Overrides anything held locally. */
      self: Peer
      peers: Peer[]
      boardId: string
      boardName: string
      /** Your role on this board, enforced server-side regardless of the UI. */
      role: Role
      /** null when the board has no document yet — the first client seeds it. */
      elements: CanvasElement[] | null
      /** Which starter document to build in that case. */
      template?: string | null
      comments: CommentThread[]
    }
  | { t: 'joined'; peer: Peer }
  | { t: 'presence'; peer: Peer }
  | { t: 'ops'; from: string; delta: Delta }
  | { t: 'comments'; from: string; comments: CommentThread[] }
  | { t: 'full'; from: string; elements: CanvasElement[]; comments: CommentThread[] }
  | { t: 'rename'; from: string; name: string }
  | { t: 'left'; id: string }
  /** A write was dropped because the sender's role does not permit it. */
  | { t: 'denied'; reason: 'read_only' | 'no_comments' }

export const SYNC_PATH = '/colab-sync'

/** Apply a delta to a local element list, keeping anything the sender lacks. */
export function applyDelta(current: CanvasElement[], delta: Delta): CanvasElement[] {
  const map = new Map(current.map((el) => [el.id, el]))
  for (const id of delta.removes) map.delete(id)
  for (const el of delta.upserts) map.set(el.id, el)

  const out: CanvasElement[] = []
  const placed = new Set<string>()
  for (const id of delta.order) {
    const el = map.get(id)
    if (el) {
      out.push(el)
      placed.add(id)
    }
  }
  // Elements the sender has not seen yet keep their local position at the end.
  for (const el of map.values()) if (!placed.has(el.id)) out.push(el)
  return out
}

/** Diff against the last synced snapshot. Relies on the store replacing
 *  objects rather than mutating them, so reference equality means unchanged. */
export function computeDelta(
  previous: Map<string, CanvasElement>,
  next: CanvasElement[],
): Delta | null {
  const upserts: CanvasElement[] = []
  const ids = new Set<string>()
  for (const el of next) {
    ids.add(el.id)
    if (previous.get(el.id) !== el) upserts.push(el)
  }
  const removes: string[] = []
  for (const id of previous.keys()) if (!ids.has(id)) removes.push(id)

  const orderChanged =
    previous.size !== next.length || next.some((el, i) => [...previous.keys()][i] !== el.id)

  if (!upserts.length && !removes.length && !orderChanged) return null
  return { upserts, removes, order: next.map((el) => el.id) }
}

export const snapshotOf = (elements: CanvasElement[]) =>
  new Map(elements.map((el) => [el.id, el]))
