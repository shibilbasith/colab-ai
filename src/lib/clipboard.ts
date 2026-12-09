/* ------------------------------------------------------------------ *
 * Copying elements.
 *
 * Copy writes the selection to the system clipboard as JSON under a marker
 * of ours, which is what makes ⌘C in one board and ⌘V in another — another
 * tab, another window — carry the actual elements rather than nothing.
 *
 * The write can be refused (an insecure origin, a browser that wants a
 * gesture we did not give it), so the same elements are kept in memory as
 * well. The paste side prefers the clipboard when our marker is on it and
 * falls back to memory only when the write is known to have failed —
 * otherwise a stale in-memory copy would beat the spreadsheet someone just
 * copied in another app.
 * ------------------------------------------------------------------ */

import { uid } from './id'
import type { Binding, CanvasElement } from '../types'

const MARKER = 'colab-ai/elements'

interface Payload {
  type: typeof MARKER
  version: 1
  elements: CanvasElement[]
}

let memory: CanvasElement[] = []
/** False once a write is refused: only then is the memory copy authoritative. */
let onSystemClipboard = false

/** Take a copy of the selection, and offer it to the rest of the machine. */
export function copyElements(elements: CanvasElement[]): void {
  memory = elements.map((el) => ({ ...el }))
  onSystemClipboard = false
  if (!elements.length) return

  const payload: Payload = { type: MARKER, version: 1, elements: memory }
  try {
    void navigator.clipboard
      ?.writeText(JSON.stringify(payload))
      .then(() => {
        onSystemClipboard = true
      })
      .catch(() => {
        onSystemClipboard = false
      })
  } catch {
    onSystemClipboard = false
  }
}

/**
 * Put plain text on the system clipboard; true when it got there.
 *
 * The async clipboard only exists on a secure origin — https or localhost —
 * so a board opened by LAN address over plain http has no navigator.clipboard
 * at all. There the old select-and-copy command still works, provided it runs
 * inside the click, which it does: nothing is awaited before it.
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      /* refused — try the old way */
    }
  }
  return copyWithSelection(text)
}

function copyWithSelection(text: string): boolean {
  const active = document.activeElement as HTMLElement | null
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
  document.body.appendChild(area)
  area.select()
  area.setSelectionRange(0, text.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  active?.focus({ preventScroll: true })
  return ok
}

/** Elements off a clipboard payload of ours, or null for anyone else's text. */
export function elementsFromText(text: string): CanvasElement[] | null {
  if (!text.includes(MARKER)) return null
  try {
    const parsed = JSON.parse(text) as Payload
    if (parsed?.type !== MARKER || !Array.isArray(parsed.elements)) return null
    // Trust the shape only as far as needing an id and a family to draw.
    const elements = parsed.elements.filter(
      (el) => el && typeof el === 'object' && 'family' in el && 'id' in el,
    )
    return elements.length ? elements : null
  } catch {
    return null
  }
}

/** What was copied, when the system clipboard could not be written to. */
export function fallbackElements(): CanvasElement[] | null {
  if (onSystemClipboard || !memory.length) return null
  return memory
}

/**
 * Whatever was copied last, regardless of where it went. For a paste that
 * could not read the system clipboard at all — a menu click has no paste
 * event to read it from, and the browser may refuse the async read.
 */
export function lastCopied(): CanvasElement[] | null {
  return memory.length ? memory : null
}

/**
 * Fresh ids, fresh groups, moved so the top-left of the batch lands where it
 * was asked for. Group membership is remapped rather than shared, so ungroup
 * on the copy leaves the original alone.
 *
 * Arrow bindings follow the same remapping: an arrow copied along with the
 * box it points at stays glued to the copy, and an arrow copied without it
 * comes away loose rather than reaching back across the board — or, after a
 * paste into a different board, at an id that is not there at all.
 */
export function cloneForPaste(
  items: CanvasElement[],
  at: { x: number; y: number } | null,
  offset = 28,
): CanvasElement[] {
  if (!items.length) return []
  const originX = Math.min(...items.map((i) => i.x))
  const originY = Math.min(...items.map((i) => i.y))
  const dx = at ? at.x - originX : offset
  const dy = at ? at.y - originY : offset

  const groups = new Map<string, string>()
  const ids = new Map<string, string>()
  for (const item of items) ids.set(item.id, uid(item.kind))

  return items.map((item) => {
    let groupId = item.groupId
    if (groupId) {
      if (!groups.has(groupId)) groups.set(groupId, uid('group'))
      groupId = groups.get(groupId)!
    }

    const clone = {
      ...item,
      id: ids.get(item.id)!,
      x: item.x + dx,
      y: item.y + dy,
      groupId,
    } as CanvasElement

    if (clone.family === 'shape') {
      clone.startBinding = rebind(clone.startBinding, ids)
      clone.endBinding = rebind(clone.endBinding, ids)
    }
    return clone
  })
}

function rebind(binding: Binding | null | undefined, ids: Map<string, string>): Binding | null {
  if (!binding) return null
  const target = ids.get(binding.elementId)
  return target ? { ...binding, elementId: target } : null
}
