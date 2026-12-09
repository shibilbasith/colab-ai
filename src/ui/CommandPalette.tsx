/* ------------------------------------------------------------------ *
 * ⌘K: every action on the board, and everything on it, one search away.
 *
 * Three kinds of row, ranked together by how well they match:
 *  - commands: tools, view, session, arranging, export…
 *  - places: frames and the words on notes, text and titles — "go to"
 *  - the ask: whatever was typed, handed to the AI as a command
 *
 * Commands only appear when they can run for this person right now, so
 * the list never offers what would be refused.
 * ------------------------------------------------------------------ */

import { useEffect, useMemo, useRef, useState } from 'react'
import { runAiCommand } from '../ai/actions'
import { withAi } from '../ai/gate'
import { shortcut } from '../lib/platform'
import { navigate } from '../lib/router'
import { summonEveryone } from '../state/collab'
import { useDoc } from '../state/doc'
import { act, useSession } from '../state/session'
import { useStore } from '../state/store'
import { hasStrokes, cleanUpSelection, sortNotes } from '../state/tidy'
import { useTransient } from '../state/transient'
import type { BlockKind, CanvasElement, Tool } from '../types'
import { IconCommand, IconSearch, IconSparkle } from './Icons'
import { useBoardPeople } from './Mentions'
import { usePresent } from './Present'
import { labelOf } from './VoteLayer'

interface Row {
  id: string
  label: string
  group: 'Actions' | 'Go to' | 'Ask AI'
  hint?: string
  keys?: string
  /** Extra words it should be found by. */
  also?: string
  run: () => void
}

const TOOLS: { tool: Tool; label: string; key: string; also?: string }[] = [
  { tool: 'select', label: 'Select tool', key: 'V', also: 'pointer cursor' },
  { tool: 'hand', label: 'Hand tool', key: 'H', also: 'pan move' },
  { tool: 'rect', label: 'Rectangle', key: 'R', also: 'box square shape' },
  { tool: 'ellipse', label: 'Oval', key: 'O', also: 'circle ellipse shape' },
  { tool: 'diamond', label: 'Rhombus', key: 'D', also: 'diamond decision shape' },
  { tool: 'arrow', label: 'Arrow', key: 'A', also: 'connector link' },
  { tool: 'line', label: 'Line', key: 'L' },
  { tool: 'draw', label: 'Draw', key: 'P', also: 'pen pencil ink freehand' },
  { tool: 'text', label: 'Text', key: 'T', also: 'type write' },
  { tool: 'sticky', label: 'Sticky note', key: 'N', also: 'post-it note' },
  { tool: 'frame', label: 'Frame', key: 'F', also: 'section slide' },
  { tool: 'comment', label: 'Comment', key: 'C', also: 'discuss note' },
  { tool: 'image', label: 'Image', key: 'I', also: 'picture photo upload' },
  { tool: 'eraser', label: 'Eraser', key: 'E', also: 'delete rub' },
]

const VIEWS = [
  { view: 'canvas', label: 'Show the canvas only' },
  { view: 'doc', label: 'Show the document only' },
  { view: 'both', label: 'Show document and canvas side by side' },
] as const

/**
 * Label: substring, then subsequence — every typed character in order.
 * Matches at a word start score higher. The extra words only count as a
 * substring: a loose subsequence over a bag of synonyms matches everything.
 */
function score(query: string, label: string, also = ''): number {
  if (!query) return 1
  const q = query.toLowerCase()
  const test = (text: string, loose: boolean) => {
    const t = text.toLowerCase()
    const at = t.indexOf(q)
    if (at === 0) return 100
    if (at > 0) return /\s/.test(t[at - 1]) ? 80 : 60
    if (!loose) return 0
    let i = 0
    let run = 0
    for (const ch of t) {
      if (ch === q[i]) {
        i++
        run++
        if (i === q.length) return 20 + run
      }
    }
    return 0
  }
  return Math.max(test(label, true), test(also, false) * 0.6)
}

function useCommands(): Row[] {
  const canEdit = useStore((s) => s.canEdit())
  const canComment = useStore((s) => s.canComment())
  const selection = useStore((s) => s.selection)
  const elements = useStore((s) => s.elements)
  const theme = useStore((s) => s.resolvedTheme)
  const others = useStore((s) => Object.keys(s.peers).length)
  const timer = useSession((s) => !!s.view?.timer)
  const vote = useSession((s) => s.view?.vote ?? null)
  const people = useBoardPeople()

  return useMemo(() => {
    const s = () => useStore.getState()
    const rows: Row[] = []
    const add = (row: Omit<Row, 'group'>) => rows.push({ ...row, group: 'Actions' })
    const picked = elements.filter((el) => selection.includes(el.id))
    const notes = elements.filter((el) => el.family === 'block' && el.kind === 'sticky').length

    for (const t of TOOLS) {
      if (!canEdit && t.tool !== 'select' && t.tool !== 'hand' && (t.tool !== 'comment' || !canComment)) continue
      add({
        id: `tool:${t.tool}`,
        label: t.label,
        keys: t.key,
        also: `tool ${t.also ?? ''}`,
        run: () => s().setTool(t.tool),
      })
    }

    if (canEdit) {
      const place = (kind: BlockKind, label: string) =>
        add({
          id: `place:${kind}`,
          label,
          also: 'insert add analytics block',
          run: () => {
            s().setTool('analytics')
            useTransient.getState().setPendingBlock(kind)
            useTransient.getState().setNotice('Click the canvas where it should go.')
          },
        })
      place('chart', 'Insert a chart')
      place('table', 'Insert a table')
      add({
        id: 'emoji',
        label: 'Insert an emoji',
        keys: 'M',
        run: () => {
          s().setTool('emoji')
          window.dispatchEvent(new CustomEvent('colab:open-emoji'))
        },
      })
      add({
        id: 'import',
        label: 'Import a spreadsheet',
        hint: '.csv or .tsv',
        also: 'csv upload data',
        run: () => window.dispatchEvent(new CustomEvent('colab:import-data')),
      })
      add({
        id: 'link',
        label: 'Table from a link',
        hint: 'Google Sheet, CSV or JSON',
        also: 'live data source api sheets',
        run: () => window.dispatchEvent(new CustomEvent('colab:table-from-link')),
      })
    }

    add({
      id: 'fit',
      label: 'Zoom to fit',
      keys: shortcut({ shift: true, key: '1' }),
      also: 'whole board',
      run: () => s().zoomToFit(),
    })
    if (selection.length)
      add({
        id: 'fit-sel',
        label: 'Zoom to selection',
        keys: shortcut({ shift: true, key: '2' }),
        run: () => s().zoomToFit(s().selection),
      })
    add({
      id: 'z100',
      label: 'Zoom to 100%',
      keys: shortcut({ mod: true, key: '0' }),
      also: 'actual size reset',
      run: () => s().zoomTo(1),
    })
    add({ id: 'zin', label: 'Zoom in', keys: shortcut({ mod: true, key: '+' }), run: () => s().zoomBy(1.2) })
    add({ id: 'zout', label: 'Zoom out', keys: shortcut({ mod: true, key: '−' }), run: () => s().zoomBy(1 / 1.2) })
    add({
      id: 'grid',
      label: 'Toggle the background grid',
      keys: "'",
      also: 'dots pattern',
      run: () => s().toggleGrid(),
    })
    add({
      id: 'theme',
      label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
      keys: shortcut({ alt: true, shift: true, key: 'D' }),
      also: 'theme appearance',
      run: () => s().setTheme(theme === 'dark' ? 'light' : 'dark'),
    })
    for (const v of VIEWS)
      add({
        id: `view:${v.view}`,
        label: v.label,
        also: 'view layout split',
        run: () => useDoc.getState().setView(v.view),
      })

    add({
      id: 'present',
      label: 'Present',
      hint: 'Frames become slides',
      also: 'slideshow presentation',
      run: () => usePresent.getState().start(),
    })
    if (canEdit && others > 0) {
      add({ id: 'summon', label: 'Bring everyone to me', also: 'follow summon attention', run: () => summonEveryone() })
    }
    if (canEdit) {
      if (!timer)
        for (const min of [3, 5, 10])
          add({
            id: `timer:${min}`,
            label: `Start a ${min} minute timer`,
            also: 'countdown clock',
            run: () => act({ a: 'timer.start', ms: min * 60_000 }),
          })
      else add({ id: 'timer:stop', label: 'Stop the timer', run: () => act({ a: 'timer.stop' }) })
      if (!vote)
        add({
          id: 'vote',
          label: 'Start dot voting',
          hint: '5 dots each',
          also: 'vote poll prioritise',
          run: () => act({ a: 'vote.start', per: 5 }),
        })
      else if (vote.phase === 'open')
        add({ id: 'vote:reveal', label: 'Reveal the vote', run: () => act({ a: 'vote.reveal' }) })
      else add({ id: 'vote:end', label: 'End voting', run: () => act({ a: 'vote.end' }) })
    }

    add({ id: 'undo', label: 'Undo', keys: shortcut({ mod: true, key: 'Z' }), run: () => s().undo() })
    add({ id: 'redo', label: 'Redo', keys: shortcut({ mod: true, shift: true, key: 'Z' }), run: () => s().redo() })
    add({ id: 'all', label: 'Select all', keys: shortcut({ mod: true, key: 'A' }), run: () => s().selectAll() })
    if (canEdit && selection.length) {
      add({
        id: 'dup',
        label: 'Duplicate selection',
        keys: shortcut({ mod: true, key: 'D' }),
        run: () => s().duplicateSelection(),
      })
      if (selection.length > 1)
        add({
          id: 'group',
          label: 'Group selection',
          keys: shortcut({ mod: true, key: 'G' }),
          run: () => s().groupSelection(),
        })
      add({
        id: 'del',
        label: 'Delete selection',
        keys: '⌫',
        also: 'remove',
        run: () => s().deleteElements(s().selection),
      })
      if (hasStrokes(picked))
        add({
          id: 'clean',
          label: 'Clean up shapes',
          keys: shortcut({ shift: true, key: 'X' }),
          also: 'autoshape tidy recognise straighten',
          run: cleanUpSelection,
        })
    }
    if (canEdit && notes >= 2) {
      const names = new Map(people.map((p) => [p.id, p.name]))
      add({
        id: 'sort:color',
        label: 'Sort notes by colour',
        also: 'arrange cluster group affinity',
        run: () => sortNotes('color'),
      })
      add({
        id: 'sort:author',
        label: 'Sort notes by who last edited',
        also: 'arrange cluster group affinity person author',
        run: () => sortNotes('author', names),
      })
    }

    add({
      id: 'export',
      label: 'Export',
      hint: 'PNG, SVG or PDF',
      keys: shortcut({ mod: true, shift: true, key: 'E' }),
      also: 'download save image pdf',
      run: () => window.dispatchEvent(new CustomEvent('colab:export')),
    })
    add({
      id: 'comments',
      label: 'Open comments',
      also: 'discussion threads',
      run: () => s().rightPanel !== 'comments' && s().setRightPanel('comments'),
    })
    add({
      id: 'history',
      label: 'Open version history',
      also: 'activity restore',
      run: () => s().rightPanel !== 'history' && s().setRightPanel('history'),
    })
    add({
      id: 'share',
      label: 'Share this board',
      also: 'invite link people',
      run: () => s().rightPanel !== 'share' && s().setRightPanel('share'),
    })
    add({ id: 'home', label: 'All boards', also: 'home back', run: () => navigate('/') })
    return rows
  }, [canEdit, canComment, selection, elements, theme, others, timer, vote, people])
}

/** Frames first, then anything with words on it. */
function places(elements: CanvasElement[], query: string): Row[] {
  if (!query) {
    return elements.filter((el) => el.family === 'block' && el.kind === 'frame').map((el) => placeRow(el))
  }
  return elements
    .filter((el) => el.family === 'block' && el.kind !== 'emoji' && el.kind !== 'image')
    .map((el) => placeRow(el))
}

function placeRow(el: CanvasElement): Row {
  const label = labelOf(el)
  const kind =
    el.family === 'block'
      ? el.kind === 'frame'
        ? 'Frame'
        : el.kind === 'sticky'
          ? 'Note'
          : el.kind[0].toUpperCase() + el.kind.slice(1)
      : 'Shape'
  return {
    id: `go:${el.id}`,
    group: 'Go to',
    label: label.length > 80 ? `${label.slice(0, 80)}…` : label,
    hint: kind,
    run: () => {
      const s = useStore.getState()
      s.setSelection([el.id])
      s.zoomToFit([el.id], 200)
    },
  }
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        // Not while the document has the keys: ⌘K there is a link.
        if (e.target instanceof Element && e.target.closest('[data-doc-pane]')) return
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    const openIt = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('colab:command-palette', openIt)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('colab:command-palette', openIt)
    }
  }, [])

  if (!open) return null
  return <Palette onClose={() => setOpen(false)} />
}

function Palette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const commands = useCommands()
  const elements = useStore((s) => s.elements)
  const canEdit = useStore((s) => s.canEdit())
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => inputRef.current?.focus(), [])

  const rows = useMemo(() => {
    const q = query.trim()
    const ranked = [...commands, ...places(elements, q)]
      .map((row) => ({ row, score: score(q, row.label, row.also) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => (q ? b.score - a.score : 0))
      .map((r) => r.row)
    const actions = ranked.filter((r) => r.group === 'Actions').slice(0, q ? 8 : 40)
    const goTo = ranked.filter((r) => r.group === 'Go to').slice(0, 8)
    const out = [...actions, ...goTo]
    if (q && canEdit) {
      out.push({
        id: 'ask',
        group: 'Ask AI',
        label: q,
        hint: 'Send to the AI',
        run: () =>
          withAi(() => {
            useTransient.getState().setAiOpen(true)
            void runAiCommand(q)
          }),
      })
    }
    return out
  }, [commands, elements, query, canEdit])

  useEffect(() => setActive(0), [query])

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (row: Row | undefined) => {
    if (!row) return
    onClose()
    // After the palette has gone, so a command that opens a panel or moves
    // focus is not fighting it.
    requestAnimationFrame(row.run)
  }

  let lastGroup = ''

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-[color-mix(in_srgb,var(--color-ink-900)_18%,transparent)] px-4 pt-[12vh]"
      data-interactive
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="island island-solid rise flex max-h-[min(560px,70vh)] w-full max-w-[560px] flex-col overflow-hidden"
        role="dialog"
        aria-label="Command menu"
        aria-modal
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--color-line)] px-3.5">
          <IconSearch size={17} className="shrink-0 text-[var(--color-ink-400)]" />
          <input
            ref={inputRef}
            data-typing
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={canEdit ? 'Search actions and the board, or ask the AI…' : 'Search actions and the board…'}
            className="h-[50px] min-w-0 flex-1 bg-transparent text-[14px] text-[var(--color-ink-900)] outline-none placeholder:text-[var(--color-ink-400)]"
            role="combobox"
            aria-expanded
            aria-controls="command-list"
            aria-activedescendant={rows[active] ? `cmd-${active}` : undefined}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActive((i) => Math.min(rows.length - 1, i + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((i) => Math.max(0, i - 1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                run(rows[active])
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault()
                onClose()
              }
            }}
          />
          <kbd className="rounded border border-[var(--color-line)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--color-ink-400)]">
            esc
          </kbd>
        </div>

        <div ref={listRef} id="command-list" role="listbox" className="thin-scroll overflow-auto p-1.5">
          {rows.length === 0 && (
            <p className="px-3 py-6 text-center text-[12.5px] text-[var(--color-ink-400)]">Nothing matches that.</p>
          )}
          {rows.map((row, i) => {
            const heading = row.group !== lastGroup ? row.group : null
            lastGroup = row.group
            return (
              <div key={row.id}>
                {heading && (
                  <div className="px-2.5 pt-2 pb-1 text-[11px] font-semibold text-[var(--color-ink-400)]">
                    {heading}
                  </div>
                )}
                <button
                  id={`cmd-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === active}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px]"
                  style={i === active ? { background: 'var(--color-brand-50)' } : undefined}
                  onMouseMove={() => setActive(i)}
                  onClick={() => run(row)}
                >
                  {row.group === 'Ask AI' ? (
                    <IconSparkle size={15} className="shrink-0 text-[var(--color-ink-700)]" />
                  ) : row.group === 'Go to' ? (
                    <IconSearch size={15} className="shrink-0 text-[var(--color-ink-400)]" />
                  ) : (
                    <IconCommand size={15} className="shrink-0 text-[var(--color-ink-400)]" />
                  )}
                  <span className="min-w-0 flex-1 truncate text-[var(--color-ink-900)]">{row.label}</span>
                  {row.hint && (
                    <span className="shrink-0 truncate text-[11.5px] text-[var(--color-ink-400)]">{row.hint}</span>
                  )}
                  {row.keys && (
                    <kbd className="shrink-0 rounded border border-[var(--color-line)] px-1.5 py-0.5 font-sans text-[10.5px] font-semibold text-[var(--color-ink-500)]">
                      {row.keys}
                    </kbd>
                  )}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
