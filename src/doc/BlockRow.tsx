/* ------------------------------------------------------------------ *
 * One block of the document.
 *
 * Each block is its own contentEditable. The DOM is the source of truth
 * while someone is typing in it: keystrokes are read back out, sanitised and
 * committed, and the DOM is only rewritten when the stored html moves on
 * without us — a peer's edit, a merge, a split. That keeps the browser's own
 * caret, spellcheck, IME and undo working inside a paragraph.
 * ------------------------------------------------------------------ */

import { memo, useLayoutEffect, useRef, useState } from 'react'
import {
  caretOnEdgeLine,
  caretRect,
  extractAfterCaret,
  getSelectionOffsets,
  plainText,
  removeRange,
  sanitizeInline,
  setCaret,
  shiftOffset,
  textLength,
} from '../lib/richtext'
import { IS_MAC } from '../lib/platform'
import { subtreeEnd, useDoc, visibleBlocks } from '../state/doc'
import type { DocBlock, Peer } from '../types'
import { IconGrip, IconPlus } from '../ui/Icons'
import { CONTINUES, LIST_TYPES, PLACEHOLDER, matchShortcut } from './blockTypes'
import { useDocEmoji } from './DocEmoji'
import { openDocAiHere } from './DocAi'
import { handleSlashKey, useSlash } from './SlashMenu'
import { runFormat } from './format'

interface Props {
  block: DocBlock
  number?: number
  editable: boolean
  /** Other people whose caret is in this block. */
  peers: Peer[]
  /** Toggle only: this reader has folded it shut. */
  folded?: boolean
  onGripDown: (e: React.PointerEvent, id: string) => void
}

const TYPE_CLASS: Record<DocBlock['type'], string> = {
  p: 'doc-p',
  h1: 'doc-h1',
  h2: 'doc-h2',
  h3: 'doc-h3',
  bullet: 'doc-p',
  numbered: 'doc-p',
  todo: 'doc-p',
  toggle: 'doc-p',
  quote: 'doc-quote',
  callout: 'doc-p',
  code: 'doc-code',
  divider: '',
}

const BULLETS = ['•', '◦', '▪', '•']

/** Blocks that can hold others nested under them. */
const NESTS = new Set<DocBlock['type']>(['bullet', 'numbered', 'todo', 'toggle'])
/** Blocks that never indent: a heading or a rule belongs to the page. */
const FLAT = new Set<DocBlock['type']>(['h1', 'h2', 'h3', 'divider'])

const isMod = (e: { metaKey: boolean; ctrlKey: boolean }) => (IS_MAC ? e.metaKey : e.ctrlKey)

export const BlockRow = memo(function BlockRow({ block, number, editable, peers, folded, onGripDown }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  /** The html the DOM currently shows, as last committed or applied. */
  const shown = useRef<string | null>(null)
  /** Which element `shown` describes — a divider and a paragraph are different nodes. */
  const shownIn = useRef<HTMLElement | null>(null)
  const focus = useDoc((s) => (s.focus?.id === block.id ? s.focus : null))
  const indent = block.indent ?? 0

  /* ------------------------- store -> DOM ------------------------- */

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (shownIn.current !== node) {
      shownIn.current = node
      shown.current = null
    }
    const clean = sanitizeInline(block.html)
    if (clean === shown.current) return
    const before = shown.current === null ? '' : plainText(shown.current)
    const selection = document.activeElement === node ? getSelectionOffsets(node) : null
    node.innerHTML = clean
    shown.current = clean
    if (selection) {
      // Someone else changed this paragraph under my caret; keep my place.
      const after = plainText(clean)
      setCaret(node, shiftOffset(before, after, selection.start), shiftOffset(before, after, selection.end))
    }
  }, [block.html, block.type])

  useLayoutEffect(() => {
    if (!focus) return
    const node = ref.current
    if (node) {
      node.focus({ preventScroll: false })
      if (block.type !== 'divider') setCaret(node, focus.offset)
      node.scrollIntoView({ block: 'nearest' })
    }
    useDoc.getState().clearFocus()
  }, [focus, block.type])

  /* ------------------------- DOM -> store ------------------------- */

  const commit = () => {
    const node = ref.current
    if (!node) return ''
    const html = sanitizeInline(node.innerHTML)
    // A browser leaves a <br> behind in an emptied line; clear it so the placeholder shows.
    if (!html && node.innerHTML) node.innerHTML = ''
    shown.current = html
    const current = useDoc.getState().blocks.find((b) => b.id === block.id)
    if (current && current.html !== html) useDoc.getState().updateBlock(block.id, { html })
    return html
  }

  const onInput = (e: React.FormEvent<HTMLDivElement>) => {
    const node = ref.current
    if (!node) return
    const composing = (e.nativeEvent as InputEvent).isComposing
    const caret = getSelectionOffsets(node)?.start ?? null
    const text = node.textContent ?? ''

    // Markdown-style prefixes turn a paragraph into something else.
    if (block.type === 'p' && !composing && caret !== null) {
      const hit = matchShortcut(text)
      if (hit && caret === hit.length) {
        removeRange(node, 0, hit.length)
        const html = commit()
        const doc = useDoc.getState()
        if (hit.type === 'divider') {
          doc.updateBlock(block.id, { type: 'divider', html: '' })
          const next = doc.insertBlock(block.id, { type: 'p', html })
          doc.requestFocus(next.id, 'start')
        } else {
          doc.updateBlock(block.id, { type: hit.type })
          doc.requestFocus(block.id, 'start')
        }
        return
      }
    }

    // The slash menu opens on a "/" typed at the start or after a space,
    // and follows the caret until it is used or abandoned.
    const slash = useSlash.getState()
    if (caret !== null && block.type !== 'code') {
      if (slash.blockId === block.id) {
        const query = text.slice(slash.from + 1, caret)
        if (caret <= slash.from || text[slash.from] !== '/' || query.length > 24 || /\s\s/.test(query)) {
          slash.close()
        } else {
          slash.setQuery(query)
        }
      } else if (
        (e.nativeEvent as InputEvent).data === '/' &&
        text[caret - 1] === '/' &&
        (caret === 1 || /\s/.test(text[caret - 2]))
      ) {
        const rect = caretRect(node, caret)
        if (rect) slash.open(block.id, caret - 1, { x: rect.left, y: rect.bottom })
      }
    }

    commit()
  }

  /* ---------------------------- keys ---------------------------- */

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const node = ref.current
    if (!node || e.nativeEvent.isComposing) return
    if (handleSlashKey(e, block.id)) return

    const doc = useDoc.getState()
    // Moving between blocks skips whatever a folded toggle is hiding.
    const visible = visibleBlocks(doc.blocks, doc.collapsed)
    const index = visible.findIndex((b) => b.id === block.id)
    const prev = visible[index - 1]
    const next = visible[index + 1]
    const mod = isMod(e)
    const key = e.key.toLowerCase()

    if (block.type === 'divider') {
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        doc.removeBlock(block.id)
        const target = prev ?? next
        if (target) doc.requestFocus(target.id, prev ? 'end' : 'start')
      } else if (e.key === 'Enter') {
        e.preventDefault()
        doc.requestFocus(doc.insertBlock(block.id).id, 'start')
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowLeft') && prev) {
        e.preventDefault()
        doc.requestFocus(prev.id, 'end')
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowRight') && next) {
        e.preventDefault()
        doc.requestFocus(next.id, 'start')
      }
      return
    }

    if (mod && !e.altKey && key === 'j' && !e.shiftKey) {
      e.preventDefault()
      openDocAiHere()
      return
    }

    if (mod && !e.altKey) {
      const format =
        key === 'b' && !e.shiftKey ? 'bold'
        : key === 'i' && !e.shiftKey ? 'italic'
        : key === 'u' && !e.shiftKey ? 'underline'
        : (key === 'x' || key === 's') && e.shiftKey ? 'strike'
        : key === 'e' ? 'code'
        : key === 'k' ? 'link'
        : null
      if (format) {
        e.preventDefault()
        runFormat(format)
        return
      }
    }

    const offsets = getSelectionOffsets(node)
    const collapsed = !!offsets && offsets.start === offsets.end
    const total = textLength(node)

    switch (e.key) {
      case 'Enter': {
        if (block.type === 'code') {
          if (mod) {
            e.preventDefault()
            doc.requestFocus(doc.insertBlock(block.id).id, 'start')
          } else {
            e.preventDefault()
            document.execCommand('insertText', false, '\n')
          }
          return
        }
        if (e.shiftKey) {
          e.preventDefault()
          document.execCommand('insertLineBreak')
          return
        }
        e.preventDefault()
        const empty = !(node.textContent ?? '').length

        // Enter on an empty list item steps out of the list.
        const stepsOut =
          LIST_TYPES.has(block.type) ||
          block.type === 'toggle' ||
          block.type === 'quote' ||
          block.type === 'callout'
        if (empty && (stepsOut || indent > 0)) {
          if (indent > 0) doc.updateBlock(block.id, { indent: indent - 1 })
          else doc.updateBlock(block.id, { type: 'p', indent: 0 })
          return
        }
        const carries = CONTINUES.has(block.type)
        // At the very start of a non-empty block, open a line above instead.
        if (collapsed && offsets.start === 0 && !empty) {
          const above = doc.blocks[doc.blocks.findIndex((b) => b.id === block.id) - 1]
          doc.insertBlock(above?.id ?? null, { type: carries ? block.type : 'p', indent })
          return
        }
        const tail = extractAfterCaret(node)
        commit()

        if (block.type === 'toggle') {
          const all = doc.blocks
          const at = all.findIndex((b) => b.id === block.id)
          // Open: the new line goes inside. Folded: a sibling after what it hides.
          const made = folded
            ? doc.insertBlock(all[subtreeEnd(all, at) - 1].id, { type: 'toggle', indent, html: tail })
            : doc.insertBlock(block.id, { type: 'p', indent: Math.min(3, indent + 1), html: tail })
          doc.requestFocus(made.id, 'start')
          return
        }

        const made = doc.insertBlock(block.id, {
          type: carries ? block.type : 'p',
          // Writing inside a toggle or a list stays at that depth.
          indent,
          html: tail,
        })
        doc.requestFocus(made.id, 'start')
        return
      }

      case 'Backspace': {
        if (!collapsed || offsets.start !== 0) return
        e.preventDefault()
        if (block.type !== 'p') {
          if (indent > 0) doc.updateBlock(block.id, { indent: indent - 1 })
          else doc.updateBlock(block.id, { type: 'p' })
          return
        }
        if (indent > 0) {
          doc.updateBlock(block.id, { indent: indent - 1 })
          return
        }
        if (!prev) return
        if (prev.type === 'divider') {
          doc.removeBlock(prev.id)
          return
        }
        const html = commit()
        const at = plainText(prev.html).length
        if (html) doc.updateBlock(prev.id, { html: prev.html + html })
        doc.removeBlock(block.id)
        doc.requestFocus(prev.id, at)
        return
      }

      case 'Delete': {
        if (!collapsed || offsets.start !== total || !next) return
        e.preventDefault()
        if (next.type === 'divider') {
          doc.removeBlock(next.id)
          return
        }
        const html = commit()
        doc.updateBlock(block.id, { html: html + next.html })
        doc.removeBlock(next.id)
        doc.requestFocus(block.id, total)
        return
      }

      case 'ArrowUp':
        if (prev && !e.shiftKey && caretOnEdgeLine(node, 'first')) {
          e.preventDefault()
          doc.requestFocus(prev.id, 'end')
        }
        return

      case 'ArrowDown':
        if (next && !e.shiftKey && caretOnEdgeLine(node, 'last')) {
          e.preventDefault()
          doc.requestFocus(next.id, 'start')
        }
        return

      case 'ArrowLeft':
        if (prev && !e.shiftKey && collapsed && offsets.start === 0) {
          e.preventDefault()
          doc.requestFocus(prev.id, 'end')
        }
        return

      case 'ArrowRight':
        if (next && !e.shiftKey && collapsed && offsets.start === total) {
          e.preventDefault()
          doc.requestFocus(next.id, 'start')
        }
        return

      case 'Tab': {
        e.preventDefault()
        if (block.type === 'code') {
          if (!e.shiftKey) document.execCommand('insertText', false, '  ')
          return
        }
        if (FLAT.has(block.type)) return
        // One level deeper than the block above, at most — and only under
        // something that can hold children, or alongside its existing ones.
        const ceiling = prev ? Math.min(3, (prev.indent ?? 0) + (NESTS.has(prev.type) ? 1 : 0)) : 0
        const nextIndent = e.shiftKey ? Math.max(0, indent - 1) : Math.min(ceiling, indent + 1)
        if (nextIndent === indent) return
        // Tucking a line under a folded toggle would hide it mid-sentence.
        if (!e.shiftKey && prev?.type === 'toggle' && doc.collapsed[prev.id]) doc.setCollapsed(prev.id, false)
        doc.updateBlock(block.id, { indent: nextIndent })
        return
      }

      case 'Escape':
        node.blur()
        return
    }
  }

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    if (!text) return
    // Several lines become several blocks; one line is just typed in.
    if (block.type === 'code' || !text.includes('\n')) {
      document.execCommand('insertText', false, text)
      return
    }
    window.dispatchEvent(new CustomEvent('colab:doc-paste', { detail: { id: block.id, text } }))
  }

  const onClick = (e: React.MouseEvent) => {
    const link = (e.target as HTMLElement).closest('a')
    if (!link) return
    // Editing text means a click lands the caret; mod-click follows the link.
    if (!editable || isMod(e)) {
      e.preventDefault()
      window.open(link.href, '_blank', 'noopener,noreferrer')
    }
  }

  /* --------------------------- render --------------------------- */

  const placeholder =
    PLACEHOLDER[block.type] ?? (editable ? "Type '/' for commands" : '')

  const gutter = editable && (
    <div className="doc-gutter" contentEditable={false}>
      <button
        className="doc-gutter-btn"
        title="Add a block below"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const doc = useDoc.getState()
          const made = doc.insertBlock(block.id)
          doc.requestFocus(made.id, 'start')
          // Open the menu once the new block has painted and taken the caret.
          requestAnimationFrame(() => {
            const node = document.querySelector<HTMLElement>(`[data-doc-editable="${made.id}"]`)
            if (!node) return
            document.execCommand('insertText', false, '/')
          })
        }}
      >
        <IconPlus size={22} />
      </button>
      <button
        className="doc-gutter-btn cursor-grab touch-none"
        title="Drag to move · click for options"
        onPointerDown={(e) => onGripDown(e, block.id)}
      >
        <IconGrip size={22} />
      </button>
    </div>
  )

  if (block.type === 'divider') {
    return (
      <div className="doc-row group" data-block-row={block.id} data-type="divider">
        {gutter}
        <div
          ref={ref}
          tabIndex={editable ? 0 : -1}
          data-doc-divider={block.id}
          className="doc-divider"
          onKeyDown={editable ? onKeyDown : undefined}
        >
          <hr />
        </div>
      </div>
    )
  }

  const marker =
    block.type === 'bullet' ? (
      <span className="doc-marker" contentEditable={false}>{BULLETS[indent] ?? '•'}</span>
    ) : block.type === 'numbered' ? (
      <span className="doc-marker doc-marker-num" contentEditable={false}>{number ?? 1}.</span>
    ) : block.type === 'todo' ? (
      <span className="doc-marker" contentEditable={false}>
        <input
          type="checkbox"
          className="doc-check"
          checked={!!block.checked}
          disabled={!editable}
          onChange={(e) => useDoc.getState().updateBlock(block.id, { checked: e.target.checked })}
        />
      </span>
    ) : block.type === 'toggle' ? (
      <span className="doc-marker" contentEditable={false}>
        <button
          className="doc-toggle"
          data-open={!folded}
          aria-expanded={!folded}
          title={folded ? 'Expand' : 'Collapse'}
          // Folding is personal, so readers may do it too; the caret stays put.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => useDoc.getState().setCollapsed(block.id, !folded)}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <path d="M4 2.5 8 6 4 9.5Z" fill="currentColor" />
          </svg>
        </button>
      </span>
    ) : block.type === 'callout' ? (
      <span className="doc-marker" contentEditable={false}>
        <button
          className="doc-callout-icon"
          title={editable ? 'Change icon' : undefined}
          disabled={!editable}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            useDocEmoji.getState().open({ mode: 'icon', blockId: block.id }, { x: r.left + 16, y: r.bottom })
          }}
        >
          {block.icon || '💡'}
        </button>
      </span>
    ) : null

  return (
    <div
      className={`doc-row group ${block.type === 'callout' ? 'doc-callout' : ''}`}
      data-block-row={block.id}
      data-type={block.type}
      style={{ paddingLeft: indent * 26, ['--indent' as string]: `${indent * 26}px` }}
    >
      {gutter}
      {marker}
      <div
        ref={ref}
        data-doc-editable={block.id}
        className={`doc-editable ${TYPE_CLASS[block.type]} ${block.type === 'todo' && block.checked ? 'doc-done' : ''}`}
        contentEditable={editable}
        suppressContentEditableWarning
        spellCheck={block.type !== 'code'}
        role="textbox"
        aria-multiline
        aria-label={placeholder || 'Document text'}
        data-placeholder={placeholder}
        data-always={block.type !== 'p' ? 'true' : undefined}
        onInput={onInput}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onClick={onClick}
        onBlur={() => {
          if (useSlash.getState().blockId === block.id) useSlash.getState().close()
        }}
      />
      {peers.length > 0 && <RemoteCarets target={ref} peers={peers} html={block.html} />}
    </div>
  )
})

/** Other people's carets inside one block, plus who they are. */
function RemoteCarets({
  target,
  peers,
  html,
}: {
  target: React.RefObject<HTMLDivElement | null>
  peers: Peer[]
  html: string
}) {
  const [marks, setMarks] = useState<{ peer: Peer; x: number; y: number; h: number }[]>([])
  const key = peers.map((p) => `${p.id}:${p.docCaret}`).join('|')

  useLayoutEffect(() => {
    const node = target.current
    const row = node?.parentElement
    if (!node || !row) return
    const origin = row.getBoundingClientRect()
    const total = textLength(node)
    setMarks(
      peers.map((peer) => {
        const rect = caretRect(node, Math.min(peer.docCaret ?? 0, total))
        return {
          peer,
          x: (rect?.left ?? origin.left) - origin.left,
          y: (rect?.top ?? origin.top) - origin.top,
          h: rect?.height || 20,
        }
      }),
    )
    // The key captures every peer and caret change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, html, target])

  return (
    <>
      {marks.map(({ peer, x, y, h }) => (
        <span
          key={peer.id}
          className="doc-remote-caret"
          style={{ transform: `translate(${x}px, ${y}px)`, height: h, background: peer.color }}
          contentEditable={false}
        >
          <span className="doc-remote-flag" style={{ background: peer.color }}>
            {peer.name}
          </span>
        </span>
      ))}
      <span className="doc-presence" contentEditable={false}>
        {peers.slice(0, 3).map((p) => (
          <span key={p.id} title={`${p.name} is writing here`} style={{ background: p.color }}>
            {p.initials}
          </span>
        ))}
      </span>
    </>
  )
}
