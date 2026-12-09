/* ------------------------------------------------------------------ *
 * The document pane: the written half of a board.
 *
 * Laid out as a page — a title that is the board's own name, then blocks —
 * and edited by everyone on the board at once. Who is writing where comes
 * from the same presence channel as canvas cursors.
 * ------------------------------------------------------------------ */

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { IS_MAC } from '../lib/platform'
import { getSelectionOffsets, plainText } from '../lib/richtext'
import { listNumbers, subtreeEnd, useDoc, visibleBlocks } from '../state/doc'
import { useStore } from '../state/store'
import type { DocBlockType, Peer } from '../types'
import { IconCopy, IconCrown, IconSparkle, IconTrash } from '../ui/Icons'
import { BLOCK_OPTIONS, blocksFromText } from './blockTypes'
import { BlockRow } from './BlockRow'
import { DocAiPanel, openDocAiHere, useDocAi } from './DocAi'
import { DocEmojiPicker, useDocEmoji } from './DocEmoji'
import { FormatBar } from './format'
import { SlashMenu } from './SlashMenu'

const NO_PEERS: Peer[] = []

export function DocPane() {
  const blocks = useDoc((s) => s.blocks)
  const collapsed = useDoc((s) => s.collapsed)
  const canEdit = useStore((s) => s.canEdit())
  const peers = useStore((s) => s.peers)
  const scrollRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  /** `index` into the whole document; `row` into the rows on screen. */
  const [drag, setDrag] = useState<{ id: string; index: number; row: number } | null>(null)
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)

  const aiTarget = useDocAi((s) => s.target)
  const aiLock = useStore((s) => s.aiLock)

  const numbers = useMemo(() => listNumbers(blocks), [blocks])
  const visible = useMemo(() => visibleBlocks(blocks, collapsed), [blocks, collapsed])

  /** Open toggles with nothing inside, which get a hint to add something. */
  const emptyToggles = useMemo(() => {
    const out = new Set<string>()
    blocks.forEach((b, i) => {
      if (b.type === 'toggle' && subtreeEnd(blocks, i) === i + 1) out.add(b.id)
    })
    return out
  }, [blocks])

  const peersByBlock = useMemo(() => {
    const out = new Map<string, Peer[]>()
    for (const p of Object.values(peers)) {
      if (!p.docBlock) continue
      out.set(p.docBlock, [...(out.get(p.docBlock) ?? []), p])
    }
    return out
  }, [peers])

  const writers = useMemo(() => {
    const seen = new Map<string, Peer>()
    for (const p of Object.values(peers)) if (p.docBlock) seen.set(p.userId, p)
    return [...seen.values()]
  }, [peers])

  /* --------------------- my caret, for everyone else --------------------- */

  useEffect(() => {
    const report = () => {
      const sel = window.getSelection()
      const anchor = sel?.focusNode ?? null
      const el = anchor instanceof Element ? anchor : anchor?.parentElement
      const editable = el?.closest<HTMLElement>('[data-doc-editable]') ?? null
      const { me, setMe } = useStore.getState()
      if (!editable) {
        if (me.docBlock) setMe({ docBlock: null, docCaret: null })
        return
      }
      const id = editable.dataset.docEditable ?? null
      const caret = getSelectionOffsets(editable)?.end ?? null
      if (me.docBlock !== id || me.docCaret !== caret) setMe({ docBlock: id, docCaret: caret })
    }
    document.addEventListener('selectionchange', report)
    return () => {
      document.removeEventListener('selectionchange', report)
      const { me, setMe } = useStore.getState()
      if (me.docBlock) setMe({ docBlock: null, docCaret: null })
    }
  }, [])

  /* ------------------------ multi-line paste ------------------------ */

  useEffect(() => {
    const onPaste = (e: Event) => {
      const { id, text } = (e as CustomEvent<{ id: string; text: string }>).detail
      const doc = useDoc.getState()
      const parsed = blocksFromText(text)
      if (!parsed.length) return
      const current = doc.blocks.find((b) => b.id === id)
      // An empty paragraph is simply replaced by what was pasted.
      const replace = current && current.type === 'p' && !plainText(current.html).trim()
      const made = doc.insertBlocks(id, parsed)
      if (replace) doc.removeBlock(id)
      const last = made[made.length - 1]
      if (last) doc.requestFocus(last.id, 'end')
    }
    window.addEventListener('colab:doc-paste', onPaste)
    return () => window.removeEventListener('colab:doc-paste', onPaste)
  }, [])

  /* ------------------------- drag to reorder ------------------------- */

  /** Where a drop at `y` lands, both on screen and in the document. */
  const dropAt = (y: number) => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-block-row]') ?? []
    const all = useDoc.getState().blocks
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect()
      if (y < r.top + r.height / 2) {
        // Folded rows are not on screen, so map through the row's own id.
        return { row: i, index: all.findIndex((b) => b.id === rows[i].dataset.blockRow) }
      }
    }
    return { row: rows.length, index: all.length }
  }

  const onGripDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return
    e.preventDefault()
    const handle = e.currentTarget as HTMLElement
    handle.setPointerCapture(e.pointerId)
    const startY = e.clientY
    let moved = false

    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientY - startY) < 4) return
      moved = true
      setDrag({ id, ...dropAt(ev.clientY) })
    }
    const up = (ev: PointerEvent) => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('pointercancel', up)
      setDrag(null)
      if (moved) {
        if (ev.type === 'pointerup') useDoc.getState().moveBlock(id, dropAt(ev.clientY).index)
        return
      }
      const r = handle.getBoundingClientRect()
      setMenu({ id, x: r.left, y: r.bottom + 4 })
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', up)
  }

  const indicatorTop = (() => {
    if (!drag || !listRef.current) return null
    const rows = listRef.current.querySelectorAll<HTMLElement>('[data-block-row]')
    const base = listRef.current.getBoundingClientRect().top
    if (!rows.length) return 0
    const row = rows[Math.min(drag.row, rows.length - 1)].getBoundingClientRect()
    return (drag.row >= rows.length ? row.bottom : row.top) - base
  })()

  /* ----------------------------- writing ----------------------------- */

  /** A click in the empty page below the last block writes at the end. */
  const writeAtEnd = () => {
    if (!canEdit) return
    const doc = useDoc.getState()
    const last = doc.blocks[doc.blocks.length - 1]
    if (last && last.type === 'p' && !plainText(last.html)) {
      doc.requestFocus(last.id, 'end')
      return
    }
    const made = doc.insertBlock(last?.id ?? null)
    doc.requestFocus(made.id, 'start')
  }

  /** The AI panel sits under its block — or at the end, if that block is hidden or gone. */
  const aiAfter =
    aiTarget?.anchorId && visible.some((b) => b.id === aiTarget.anchorId) ? aiTarget.anchorId : null

  const words = useMemo(
    () =>
      blocks.reduce((n, b) => n + (plainText(b.html).trim().match(/\S+/g)?.length ?? 0), 0),
    [blocks],
  )

  return (
    <div
      ref={scrollRef}
      data-doc-pane
      className="thin-scroll h-full w-full overflow-y-auto bg-[var(--color-surface)]"
      onPointerDown={() => {
        // Writing here means the canvas selection no longer has the keyboard.
        const s = useStore.getState()
        if (s.selection.length) s.clearSelection()
        if (s.editingId) s.setEditing(null)
      }}
    >
      <article className="doc-page mx-auto flex min-h-full w-full max-w-[760px] flex-col px-6 pt-[92px] pb-10 sm:px-16">
        <DocTitle />

        <div className="mb-6 flex items-center gap-3 text-[11.5px] text-[var(--color-ink-400)]">
          <span>{words.toLocaleString()} {words === 1 ? 'word' : 'words'}</span>
          {writers.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="flex -space-x-1">
                {writers.slice(0, 4).map((p) => (
                  <span
                    key={p.userId}
                    className="grid h-4 w-4 place-items-center rounded-full text-[7.5px] font-bold text-white ring-1 ring-[var(--color-surface)]"
                    style={{ background: p.color }}
                  >
                    {p.initials}
                  </span>
                ))}
              </span>
              {writers.length === 1 ? `${writers[0].name} is writing` : `${writers.length} people writing`}
            </span>
          )}
          {canEdit && (
            <button
              className="doc-ai-open"
              title={aiLock?.reason === 'plan' ? 'Ask AI · Premium' : `Ask AI (${IS_MAC ? '⌘' : 'Ctrl+'}J)`}
              // Keep the caret where it is: that is where the answer goes.
              onMouseDown={(e) => e.preventDefault()}
              onClick={openDocAiHere}
            >
              {aiLock?.reason === 'plan' ? <IconCrown size={12} /> : <IconSparkle size={12} />}
              Ask AI
            </button>
          )}
          {!canEdit && (
            <span className="rounded-full bg-[var(--color-shell)] px-2 py-0.5 font-medium">Read only</span>
          )}
        </div>

        <div ref={listRef} className="relative">
          {visible.map((block) => (
            <Fragment key={block.id}>
              <BlockRow
                block={block}
                number={numbers.get(block.id)}
                editable={canEdit}
                peers={peersByBlock.get(block.id) ?? NO_PEERS}
                folded={!!collapsed[block.id]}
                onGripDown={onGripDown}
              />
              {emptyToggles.has(block.id) && !collapsed[block.id] && (
                <button
                  className="doc-toggle-empty"
                  style={{ paddingLeft: ((block.indent ?? 0) + 1) * 26 + 2 }}
                  disabled={!canEdit}
                  onClick={() => {
                    const doc = useDoc.getState()
                    const made = doc.insertBlock(block.id, {
                      type: 'p',
                      indent: Math.min(3, (block.indent ?? 0) + 1),
                    })
                    doc.requestFocus(made.id, 'start')
                  }}
                >
                  {canEdit ? 'Empty toggle — click to add a line inside, or press Enter at its end' : 'Empty toggle'}
                </button>
              )}
              {aiTarget && aiAfter === block.id && <DocAiPanel />}
            </Fragment>
          ))}
          {aiTarget && !aiAfter && <DocAiPanel />}
          {indicatorTop !== null && (
            <div
              className="pointer-events-none absolute right-0 left-0 h-[3px] -translate-y-1/2 rounded-full bg-[var(--color-brand-500)]"
              style={{ top: indicatorTop }}
            />
          )}
        </div>

        {blocks.length === 0 && (
          <button
            className="doc-empty"
            disabled={!canEdit}
            onClick={writeAtEnd}
          >
            {canEdit
              ? "Start writing — type '/' for headings, lists, to-dos and more"
              : 'Nothing has been written here yet.'}
          </button>
        )}

        {/* The rest of the page is a place to click to keep writing. */}
        <div className="min-h-[30vh] flex-1 cursor-text" onClick={writeAtEnd} />
      </article>

      {menu && <BlockMenu {...menu} onClose={() => setMenu(null)} />}
      <SlashMenu />
      <DocEmojiPicker />
      <FormatBar />
    </div>
  )
}

/** The page title is the board's name; renaming either renames both. */
function DocTitle() {
  const boardName = useStore((s) => s.boardName)
  const canEdit = useStore((s) => s.canEdit())
  const [draft, setDraft] = useState<string | null>(null)

  const commit = () => {
    const next = draft?.trim()
    if (next && next !== boardName) useStore.setState({ boardName: next.slice(0, 200) })
    setDraft(null)
  }

  return (
    <input
      aria-label="Document title"
      className="doc-title"
      value={draft ?? boardName}
      readOnly={!canEdit}
      placeholder="Untitled"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setDraft(null)
          e.currentTarget.blur()
        }
        if (e.key === 'Enter' || e.key === 'ArrowDown') {
          e.preventDefault()
          commit()
          const doc = useDoc.getState()
          const first = doc.blocks[0]
          if (first) doc.requestFocus(first.id, 'start')
          else if (canEdit) doc.requestFocus(doc.insertBlock(null).id, 'start')
        }
      }}
    />
  )
}

const TURN_INTO: DocBlockType[] = ['p', 'h1', 'h2', 'h3', 'bullet', 'numbered', 'todo', 'toggle', 'quote', 'callout', 'code']

function BlockMenu({ id, x, y, onClose }: { id: string; x: number; y: number; onClose: () => void }) {
  const block = useDoc((s) => s.blocks.find((b) => b.id === id))
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', esc)
    }
  }, [onClose])

  if (!block) return null
  const doc = useDoc.getState()
  const below = y + 380 < window.innerHeight

  return (
    <div
      ref={ref}
      data-doc-menu
      data-interactive
      className="island island-solid rise fixed z-[70] w-[220px] p-1.5"
      style={{ left: x, ...(below ? { top: y } : { bottom: window.innerHeight - y + 36 }) }}
      role="menu"
    >
      {block.type !== 'divider' && (
        <>
          <div className="px-2 pt-1 pb-1 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
            Turn into
          </div>
          <div className="grid grid-cols-5 gap-1 px-1 pb-1.5">
            {TURN_INTO.map((type) => {
              const o = BLOCK_OPTIONS.find((opt) => opt.type === type)!
              return (
                <button
                  key={type}
                  title={o.label}
                  data-active={block.type === type}
                  className="tool-btn !h-8 !w-full text-[11px] font-semibold"
                  onClick={() => {
                    doc.updateBlock(id, { type, ...(type === 'p' ? { indent: 0 } : {}) })
                    doc.requestFocus(id, 'end')
                    onClose()
                  }}
                >
                  {o.glyph}
                </button>
              )
            })}
          </div>
          <div className="mx-1 mb-1 h-px bg-[var(--color-line)]" />
        </>
      )}
      {block.type === 'callout' && (
        <button
          className="menu-row"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            onClose()
            useDocEmoji.getState().open({ mode: 'icon', blockId: id }, { x: r.left + 16, y: r.top })
          }}
        >
          <span className="w-[15px] text-center">{block.icon || '💡'}</span> Change icon
        </button>
      )}
      <button
        className="menu-row"
        onClick={() => {
          const made = doc.duplicateBlock(id)
          if (made) doc.requestFocus(made.id, 'end')
          onClose()
        }}
      >
        <IconCopy size={15} /> Duplicate
      </button>
      <button
        className="menu-row"
        onClick={() => {
          // Above the previous block at this depth, children and all.
          const all = doc.blocks
          const index = all.findIndex((b) => b.id === id)
          const depth = all[index]?.indent ?? 0
          let to = index - 1
          while (to > 0 && (all[to].indent ?? 0) > depth) to--
          if (to >= 0) doc.moveBlock(id, to)
          onClose()
        }}
      >
        <span className="w-[15px] text-center">↑</span> Move up
      </button>
      <button
        className="menu-row"
        onClick={() => {
          // Past the next block and everything nested under it.
          const all = doc.blocks
          const end = subtreeEnd(all, all.findIndex((b) => b.id === id))
          if (end < all.length) doc.moveBlock(id, subtreeEnd(all, end))
          onClose()
        }}
      >
        <span className="w-[15px] text-center">↓</span> Move down
      </button>
      <button
        className="menu-row !text-rose-600"
        onClick={() => {
          doc.removeBlock(id)
          onClose()
        }}
      >
        <IconTrash size={15} /> Delete
      </button>
    </div>
  )
}
