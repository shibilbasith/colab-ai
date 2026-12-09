/* ------------------------------------------------------------------ *
 * Inline formatting: the shortcuts, and the bar that floats over a selection.
 *
 * execCommand is deprecated but it is still the only API that edits a
 * contentEditable while keeping the browser's undo stack intact. The html it
 * produces is normalised by sanitizeInline on the way into the store.
 * ------------------------------------------------------------------ */

import { useEffect, useState } from 'react'
import { IS_MAC } from '../lib/platform'
import { useStore } from '../state/store'
import { IconLink, IconSparkle } from '../ui/Icons'
import { openDocAiHere } from './DocAi'

export type Format = 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'link'

const editableOf = (node: Node | null): HTMLElement | null => {
  const el = node instanceof Element ? node : node?.parentElement
  return (el?.closest('[data-doc-editable]') as HTMLElement | null) ?? null
}

/** Report a DOM change made outside the browser's editing commands. */
const announce = (root: HTMLElement) => root.dispatchEvent(new Event('input', { bubbles: true }))

function toggleCode() {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  const root = editableOf(range.commonAncestorContainer)
  if (!root) return

  const anchor = range.commonAncestorContainer
  const inside = (anchor instanceof Element ? anchor : anchor.parentElement)?.closest('code')
  if (inside && root.contains(inside)) {
    // Unwrap: the text stays, the code styling goes.
    const parent = inside.parentNode!
    while (inside.firstChild) parent.insertBefore(inside.firstChild, inside)
    parent.removeChild(inside)
    announce(root)
    return
  }
  if (range.collapsed) return
  const code = document.createElement('code')
  code.textContent = range.toString()
  range.deleteContents()
  range.insertNode(code)
  sel.removeAllRanges()
  const after = document.createRange()
  after.selectNodeContents(code)
  sel.addRange(after)
  announce(root)
}

function makeLink() {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  const root = editableOf(sel.anchorNode)
  if (!root) return
  const anchor = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement
  const existing = anchor?.closest('a')
  if (existing && root.contains(existing)) {
    document.execCommand('unlink')
    return
  }
  if (sel.isCollapsed) return
  // Kept deliberately small: a prompt keeps the selection alive, which a
  // custom popover would have to save and restore.
  const saved = sel.getRangeAt(0).cloneRange()
  const raw = window.prompt('Link to', 'https://')?.trim()
  sel.removeAllRanges()
  sel.addRange(saved)
  if (!raw || raw === 'https://') return
  const href = /^(https?:|mailto:)/i.test(raw) ? raw : `https://${raw}`
  document.execCommand('createLink', false, href)
}

export function runFormat(format: Format) {
  if (!useStore.getState().canEdit()) return
  document.execCommand('styleWithCSS', false, 'false')
  switch (format) {
    case 'bold':
      document.execCommand('bold')
      return
    case 'italic':
      document.execCommand('italic')
      return
    case 'underline':
      document.execCommand('underline')
      return
    case 'strike':
      document.execCommand('strikeThrough')
      return
    case 'code':
      toggleCode()
      return
    case 'link':
      makeLink()
      return
  }
}

const mod = IS_MAC ? '⌘' : 'Ctrl+'

const BUTTONS: { format: Format; label: React.ReactNode; title: string; state?: string }[] = [
  { format: 'bold', label: <b>B</b>, title: `Bold (${mod}B)`, state: 'bold' },
  { format: 'italic', label: <i className="font-serif">I</i>, title: `Italic (${mod}I)`, state: 'italic' },
  { format: 'underline', label: <u>U</u>, title: `Underline (${mod}U)`, state: 'underline' },
  { format: 'strike', label: <s>S</s>, title: `Strikethrough (${mod}⇧S)`, state: 'strikeThrough' },
  { format: 'code', label: <span className="font-mono text-[11px]">{'</>'}</span>, title: `Inline code (${mod}E)` },
  { format: 'link', label: <IconLink size={14} />, title: `Link (${mod}K)` },
]

/** Floats above a non-empty selection inside the document. */
export function FormatBar() {
  const canEdit = useStore((s) => s.canEdit())
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const [, setTick] = useState(0)

  useEffect(() => {
    const update = () => {
      const sel = window.getSelection()
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return setAt(null)
      const range = sel.getRangeAt(0)
      const root = editableOf(range.startContainer)
      if (!root || root !== editableOf(range.endContainer)) return setAt(null)
      const rect = range.getBoundingClientRect()
      if (!rect.width && !rect.height) return setAt(null)
      setAt({ x: rect.left + rect.width / 2, y: rect.top })
      // Re-read the bold/italic states for the new selection.
      setTick((t) => t + 1)
    }
    document.addEventListener('selectionchange', update)
    window.addEventListener('scroll', update, true)
    return () => {
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [])

  if (!canEdit || !at) return null

  const x = Math.max(130, Math.min(window.innerWidth - 130, at.x))
  const above = at.y > 56
  return (
    <div
      className="island island-solid rise fixed z-[70] flex -translate-x-1/2 items-center gap-0.5 p-1"
      style={above ? { left: x, top: at.y - 44 } : { left: x, top: at.y + 28 }}
      data-interactive
      // Clicking a button must not collapse the selection it acts on.
      onMouseDown={(e) => e.preventDefault()}
    >
      <button
        className="flex h-[30px] items-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold text-[var(--color-brand-text)] transition hover:bg-[var(--color-brand-50)]"
        title={`Ask AI about the selection (${mod}J)`}
        onClick={() => {
          openDocAiHere()
          setAt(null)
        }}
      >
        <IconSparkle size={13} />
        Ask AI
      </button>
      <span className="mx-0.5 h-4 w-px bg-[var(--color-line)]" />
      {BUTTONS.map((b) => (
        <button
          key={b.format}
          className="tool-btn !h-[30px] !w-[30px] text-[13px]"
          title={b.title}
          data-active={b.state ? document.queryCommandState(b.state) : false}
          onClick={() => {
            runFormat(b.format)
            setTick((t) => t + 1)
          }}
        >
          {b.label}
        </button>
      ))}
    </div>
  )
}
