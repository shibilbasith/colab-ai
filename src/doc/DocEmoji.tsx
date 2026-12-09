/* ------------------------------------------------------------------ *
 * The emoji picker, as the document uses it: a glyph typed in at the
 * caret, or the icon at the head of a callout.
 * ------------------------------------------------------------------ */

import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { loadRecentEmoji, rememberEmoji } from '../lib/emoji'
import { setCaret } from '../lib/richtext'
import { useDoc } from '../state/doc'
import { EmojiPicker } from '../ui/EmojiPicker'
import { editableFor } from './SlashMenu'

type Target = { mode: 'insert'; blockId: string; offset: number } | { mode: 'icon'; blockId: string }

interface DocEmojiState {
  target: Target | null
  /** Viewport point the picker hangs from. */
  at: { x: number; y: number }
  open: (target: Target, at: { x: number; y: number }) => void
  close: () => void
}

export const useDocEmoji = create<DocEmojiState>()((set) => ({
  target: null,
  at: { x: 0, y: 0 },
  open: (target, at) => set({ target, at }),
  close: () => set({ target: null }),
}))

const PICKER_W = 296
const PICKER_H = 380

export function DocEmojiPicker() {
  const target = useDocEmoji((s) => s.target)
  const at = useDocEmoji((s) => s.at)
  const [recent, setRecent] = useState<string[]>(loadRecentEmoji)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!target) return
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) done()
    }
    // Captured: the search box stops its own keys from travelling further.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      done()
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc, true)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', esc, true)
    }
    // `done` only reads the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  if (!target) return null

  /** Close, and put the caret back where the picker was opened from. */
  function done(char?: string) {
    const t = useDocEmoji.getState().target
    useDocEmoji.getState().close()
    if (!t) return
    const node = editableFor(t.blockId)
    if (t.mode === 'icon') {
      if (char) useDoc.getState().updateBlock(t.blockId, { icon: char })
      if (node) useDoc.getState().requestFocus(t.blockId, 'end')
      return
    }
    if (!node) return
    node.focus()
    setCaret(node, t.offset)
    // Typed in through the editor, so it lands in the block's own undo.
    if (char) document.execCommand('insertText', false, char)
  }

  const pick = (char: string) => {
    setRecent((r) => rememberEmoji(char, r))
    done(char)
  }

  const left = Math.max(8, Math.min(window.innerWidth - PICKER_W - 8, at.x - 16))
  const below = at.y + PICKER_H + 8 < window.innerHeight

  return (
    <div
      ref={ref}
      className="doc-emoji fixed z-[70]"
      style={{ left, ...(below ? { top: at.y + 6 } : { bottom: window.innerHeight - at.y + 30 }) }}
      data-interactive
    >
      <EmojiPicker
        recent={recent}
        onPick={pick}
        hint={target.mode === 'icon' ? 'Pick the icon for this callout.' : 'Pick one to add it at the cursor.'}
      />
    </div>
  )
}
