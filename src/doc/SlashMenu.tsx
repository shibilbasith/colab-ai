/* ------------------------------------------------------------------ *
 * The "/" menu: type a slash, pick what this block should be.
 * ------------------------------------------------------------------ */

import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { plainText, removeRange, sanitizeInline } from '../lib/richtext'
import { useDoc } from '../state/doc'
import { filterOptions, type BlockOption } from './blockTypes'
import { openDocAi } from './DocAi'
import { useDocEmoji } from './DocEmoji'

interface SlashState {
  blockId: string | null
  /** Plain-text offset of the "/" itself. */
  from: number
  query: string
  /** Where to draw the menu, in viewport pixels. */
  at: { x: number; y: number }
  active: number
  open: (blockId: string, from: number, at: { x: number; y: number }) => void
  setQuery: (query: string) => void
  close: () => void
}

export const useSlash = create<SlashState>()((set) => ({
  blockId: null,
  from: 0,
  query: '',
  at: { x: 0, y: 0 },
  active: 0,
  open: (blockId, from, at) => set({ blockId, from, at, query: '', active: 0 }),
  setQuery: (query) => set({ query, active: 0 }),
  close: () => set({ blockId: null, query: '' }),
}))

export const editableFor = (id: string) =>
  document.querySelector<HTMLElement>(`[data-doc-editable="${CSS.escape(id)}"]`)

/** Turn the block into the picked type — or, if it already has words, add one after it. */
export function applySlash(option: BlockOption) {
  const { blockId, from, query, at, close } = useSlash.getState()
  close()
  if (!blockId) return
  const node = editableFor(blockId)
  const doc = useDoc.getState()
  if (!node) return

  removeRange(node, from, from + 1 + query.length)
  const html = sanitizeInline(node.innerHTML)
  const empty = !plainText(html).trim()
  // Let the row record the removal the way it records typing.
  node.dispatchEvent(new Event('input', { bubbles: true }))

  if (option.action === 'ai') {
    openDocAi({ anchorId: blockId, selection: null })
    return
  }
  if (option.action === 'emoji') {
    useDocEmoji.getState().open({ mode: 'insert', blockId, offset: from }, at)
    return
  }
  if (!option.type) return

  if (option.type === 'divider') {
    const anchor = empty ? blockId : doc.insertBlock(blockId, { type: 'divider' }).id
    if (empty) doc.updateBlock(blockId, { type: 'divider', html: '' })
    const after = doc.insertBlock(anchor, { type: 'p' })
    doc.requestFocus(after.id, 'start')
    return
  }
  if (empty) {
    doc.updateBlock(blockId, { type: option.type, html: '' })
    doc.requestFocus(blockId, 'start')
    return
  }
  const made = doc.insertBlock(blockId, { type: option.type })
  doc.requestFocus(made.id, 'start')
}

/**
 * Keys meant for the open menu. Returns true when the key was used, so the
 * block's own handling stands down.
 */
export function handleSlashKey(e: React.KeyboardEvent, blockId: string): boolean {
  const s = useSlash.getState()
  if (s.blockId !== blockId) return false
  const options = filterOptions(s.query)
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault()
      useSlash.setState({ active: (s.active + 1) % Math.max(1, options.length) })
      return true
    case 'ArrowUp':
      e.preventDefault()
      useSlash.setState({ active: (s.active - 1 + options.length) % Math.max(1, options.length) })
      return true
    case 'Enter':
    case 'Tab':
      if (!options.length) {
        s.close()
        return false
      }
      e.preventDefault()
      applySlash(options[Math.min(s.active, options.length - 1)])
      return true
    case 'Escape':
      e.preventDefault()
      s.close()
      return true
    default:
      return false
  }
}

export function SlashMenu() {
  const blockId = useSlash((s) => s.blockId)
  const query = useSlash((s) => s.query)
  const at = useSlash((s) => s.at)
  const active = useSlash((s) => s.active)
  const ref = useRef<HTMLDivElement>(null)
  const options = filterOptions(query)

  useEffect(() => {
    ref.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  useEffect(() => {
    if (!blockId) return
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) useSlash.getState().close()
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [blockId])

  if (!blockId || !options.length) return null

  // Flip above the caret when there is no room below.
  const below = at.y + 300 < window.innerHeight
  return (
    <div
      ref={ref}
      className="island island-solid thin-scroll rise fixed z-[70] max-h-[280px] w-[248px] overflow-y-auto p-1.5"
      style={{
        left: Math.min(at.x, window.innerWidth - 260),
        ...(below ? { top: at.y + 6 } : { bottom: window.innerHeight - at.y + 28 }),
      }}
      role="listbox"
      data-interactive
    >
      <div className="px-2 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
        {query ? `Matching “${query}”` : 'Blocks'}
      </div>
      {options.map((o, i) => (
        <button
          key={o.id}
          role="option"
          aria-selected={i === active}
          data-active={i === active}
          className="menu-row"
          onMouseEnter={() => useSlash.setState({ active: i })}
          // Keep the caret in the block, which is where the result goes.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applySlash(o)}
        >
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-ink-700)]">
            {o.glyph}
          </span>
          <span className="flex min-w-0 flex-col items-start">
            <span className="text-[12.5px] font-medium text-[var(--color-ink-900)]">{o.label}</span>
            <span className="truncate text-[11px] text-[var(--color-ink-400)]">{o.hint}</span>
          </span>
        </button>
      ))}
    </div>
  )
}
