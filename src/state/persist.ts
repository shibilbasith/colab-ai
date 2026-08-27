/* ------------------------------------------------------------------ *
 * A local cache of the board.
 *
 * The server holds the document now, so this is no longer the record of
 * truth — it exists so that reopening a board paints something familiar in
 * the moment before the socket delivers `init`. Keyed per board, because
 * there is more than one of them.
 * ------------------------------------------------------------------ */

import type { CanvasElement, CommentThread } from '../types'
import { useStore } from './store'

const key = (boardId: string) => `colab-ai:board:${boardId}`

export interface Snapshot {
  elements: CanvasElement[]
  comments: CommentThread[]
  boardName: string
  savedAt: number
}

export function loadSnapshot(boardId: string): Snapshot | null {
  try {
    const raw = localStorage.getItem(key(boardId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Snapshot
    if (!Array.isArray(parsed.elements)) return null
    return parsed
  } catch {
    return null
  }
}

export function clearSnapshot(boardId: string) {
  localStorage.removeItem(key(boardId))
}

/** Debounced write-behind so dragging never hits localStorage on every frame. */
export function startPersistence(boardId: string) {
  let timer: number | undefined

  const write = () => {
    const { elements, comments, boardName } = useStore.getState()
    try {
      localStorage.setItem(
        key(boardId),
        JSON.stringify({ elements, comments, boardName, savedAt: Date.now() } satisfies Snapshot),
      )
    } catch {
      /* quota exceeded — the server still has it, which is what matters now */
    }
  }

  const unsubscribe = useStore.subscribe((state, prev) => {
    if (state.elements === prev.elements && state.comments === prev.comments) return
    window.clearTimeout(timer)
    timer = window.setTimeout(write, 400)
  })

  return () => {
    window.clearTimeout(timer)
    unsubscribe()
  }
}
