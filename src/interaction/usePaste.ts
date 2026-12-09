/* ------------------------------------------------------------------ *
 * Pasting onto the board.
 *
 * The clipboard is the shortest path between a spreadsheet and a chart, so
 * this listens for the real `paste` event rather than reading ⌘V off the
 * keyboard: only the event carries what was actually copied — the image,
 * the tab-separated grid, the text.
 *
 * What arrives decides what is made, in this order:
 *
 *   1. elements of ours, from this board or another tab
 *   2. an image file
 *   3. anything that squares up as a grid          -> a table block
 *   4. elements we copied but could not write out  -> see lib/clipboard
 *   5. any other text                              -> a note, or a passage
 *
 * The grid is read before the memory fallback so that copying in Excel and
 * pasting here gives the spreadsheet, not whatever was selected last.
 * ------------------------------------------------------------------ */

import { useEffect } from 'react'
import { cloneForPaste, elementsFromText, fallbackElements, lastCopied } from '../lib/clipboard'
import { modKey } from '../lib/platform'
import { looksTabular, tableFromText } from '../lib/csv'
import { placeImageFile, placeTableData, placeTextContent } from '../state/insert'
import { useDoc } from '../state/doc'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { isTypingTarget } from './useKeyboard'

export function usePaste() {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      // A paste into a field is that field's business.
      if (isTypingTarget(e.target)) return
      // The document pane has its own paste; with the canvas hidden, so does everything.
      if (e.target instanceof Element && e.target.closest('[data-doc-pane]')) return
      if (useDoc.getState().view === 'doc') return
      if (!useStore.getState().canEdit()) return

      const data = e.clipboardData
      if (!data) return

      const image = Array.from(data.files ?? []).find((f) => f.type.startsWith('image/')) ?? null
      const handled = pasteContent(
        { text: data.getData('text/plain'), image },
        useTransient.getState().pointer,
      )
      if (handled) e.preventDefault()
    }

    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])
}

/**
 * Place whatever the clipboard held, in the order the header describes.
 * False when there was nothing worth placing.
 */
export function pasteContent(
  { text, image }: { text: string; image: File | null },
  at: { x: number; y: number } | null,
): boolean {
  const s = useStore.getState()
  if (!s.canEdit()) return false

  const mine = elementsFromText(text)
  if (mine) {
    s.addElements(cloneForPaste(mine, at), { label: 'Paste' })
    return true
  }

  if (image) {
    placeImageFile(image, at)
    return true
  }

  if (text && looksTabular(text)) {
    pasteTable(text, at)
    return true
  }

  const remembered = fallbackElements()
  if (remembered) {
    s.addElements(cloneForPaste(remembered, at), { label: 'Paste' })
    return true
  }

  if (text.trim()) {
    // What is placed is selected by `addElements`, so there is nothing
    // else to do with it.
    placeTextContent(text, at)
    return true
  }
  return false
}

/**
 * A paste with no paste event behind it — the context menu. The async
 * clipboard read may be refused or unsupported; then the last in-app copy
 * is the best guess at what was meant.
 */
export async function pasteFromClipboard(at: { x: number; y: number } | null): Promise<void> {
  let text = ''
  let image: File | null = null
  let read = false

  try {
    const items = await navigator.clipboard.read()
    read = true
    for (const item of items) {
      const picture = item.types.find((type) => type.startsWith('image/') && type !== 'image/svg+xml')
      if (picture && !image) {
        const blob = await item.getType(picture)
        image = new File([blob], 'pasted', { type: picture })
      }
      if (item.types.includes('text/plain') && !text) {
        text = await (await item.getType('text/plain')).text()
      }
    }
  } catch {
    try {
      text = await navigator.clipboard.readText()
      read = true
    } catch {
      /* refused — fall through to memory */
    }
  }

  if (read && pasteContent({ text, image }, at)) return

  const remembered = lastCopied()
  if (remembered) {
    useStore.getState().addElements(cloneForPaste(remembered, at), { label: 'Paste' })
    return
  }
  useTransient
    .getState()
    .setNotice(read ? 'The clipboard is empty.' : `The browser would not share the clipboard — press ${modKey()}V instead.`)
}

/**
 * Shared by the paste above, by a dropped .csv and by the import button.
 * Announces
 * the shape of what landed, because a table is often placed under the
 * pointer at a zoom where its far edge is off-screen — and because an
 * import that was cut short has to say so.
 */
export function pasteTable(
  text: string,
  at: { x: number; y: number } | null,
  opts: { title?: string; verb?: 'Pasted' | 'Imported' } = {},
): void {
  const data = tableFromText(text)
  if (!data) return

  const el = placeTableData(data, at, opts.title)
  if (!el) return

  const size = `${data.rows.length} row${data.rows.length === 1 ? '' : 's'} × ${data.columns.length} columns`
  const left: string[] = []
  if (data.dropped.rows) left.push(`${data.dropped.rows} more rows`)
  if (data.dropped.columns) left.push(`${data.dropped.columns} more columns`)

  useTransient
    .getState()
    .setNotice(
      left.length
        ? `${opts.verb ?? 'Pasted'} ${size}. ${left.join(' and ')} did not fit.`
        : `${opts.verb ?? 'Pasted'} ${size}.`,
    )
}
