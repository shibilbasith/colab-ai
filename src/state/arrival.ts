/* ------------------------------------------------------------------ *
 * Where to land when a board opens from a search result.
 *
 * The board frames the whole canvas on arrival; with a target set, it goes
 * to that one thing instead — a note selected and centred, a document block
 * focused, a comment thread opened. Read once: a reconnect later must not
 * pull the view back to a search the person has long moved on from.
 * ------------------------------------------------------------------ */

import type { HitKind } from '../lib/searchtext'
import { useDoc } from './doc'
import { useStore } from './store'

let target: { kind: HitKind; id: string } | null = null

/** Read `?find=<kind>:<id>` from the address, and take it off the address. */
export function takeArrivalFromUrl(): void {
  const params = new URLSearchParams(location.search)
  const find = params.get('find')
  if (!find) return
  const [kind, id] = find.split(':')
  if (kind && id) target = { kind: kind as HitKind, id }
  params.delete('find')
  const rest = params.toString()
  history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : ''))
}

/**
 * Go to the target if there is one and it is on the board. True when it did
 * — the caller then skips its usual framing.
 */
export function runArrival(): boolean {
  const found = target
  target = null
  if (!found) return false
  const s = useStore.getState()

  if (found.kind === 'doc') {
    const doc = useDoc.getState()
    if (!doc.blocks.some((b) => b.id === found.id)) return false
    if (doc.view === 'canvas') doc.setView('both')
    // After the pane has mounted, so the block is there to take the caret.
    requestAnimationFrame(() => useDoc.getState().requestFocus(found.id, 'start'))
    return false
  }

  if (found.kind === 'comment') {
    const thread = s.comments.find((t) => t.id === found.id)
    if (!thread) return false
    if (s.rightPanel !== 'comments') s.setRightPanel('comments')
    s.setActiveThread(thread.id)
    const anchor = thread.elementId && s.elements.find((el) => el.id === thread.elementId)
    if (anchor) s.zoomToFit([anchor.id], 240)
    return !!anchor
  }

  if (!s.elements.some((el) => el.id === found.id)) return false
  s.setSelection([found.id])
  s.zoomToFit([found.id], 240)
  return true
}
