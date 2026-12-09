/* ------------------------------------------------------------------ *
 * The right-click menu.
 *
 * Two menus in one: on empty board it offers what applies to the board, on
 * a selection what applies to the selection. What is offered follows the
 * role — a viewer sees copy and export, not cut and delete — and rows that
 * cannot do anything right now are dimmed rather than removed, so the menu
 * keeps its shape from one click to the next.
 * ------------------------------------------------------------------ */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { selectionActions } from '../ai/actions'
import { pasteFromClipboard } from '../interaction/usePaste'
import { shortcut } from '../lib/platform'
import {
  changeShape,
  commentOnSelection,
  copyAsPng,
  copyAsSvg,
  copySelection,
  copyStyle,
  cutSelection,
  frameSelection,
  hasCopiedStyle,
  isSwappable,
  pasteStyle,
  type SwappableShape,
} from '../state/commands'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { hasStrokes, cleanUpSelection, sortNotes } from '../state/tidy'
import { useBoardPeople } from './Mentions'

type Row = {
  label: string
  keys?: string
  run?: () => void
  danger?: boolean
  disabled?: boolean
  checked?: boolean
  children?: Entry[]
}
type Entry = Row | 'divider'

const MENU_W = 236
const SUB_W = 208
const EDGE = 8

const SHAPES: { kind: SwappableShape; label: string }[] = [
  { kind: 'rect', label: 'Rectangle' },
  { kind: 'ellipse', label: 'Ellipse' },
  { kind: 'diamond', label: 'Diamond' },
]

export function ContextMenu() {
  const menu = useTransient((s) => s.contextMenu)
  if (!menu) return null
  // Keyed by position so a second right-click starts a fresh menu.
  return <Menu key={`${menu.screen.x},${menu.screen.y}`} screen={menu.screen} world={menu.world} />
}

function Menu({ screen, world }: { screen: { x: number; y: number }; world: { x: number; y: number } }) {
  const close = () => useTransient.getState().setContextMenu(null)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(screen)

  const selection = useStore((s) => s.selection)
  const elements = useStore((s) => s.elements)
  const canEdit = useStore((s) => s.canEdit())
  const canComment = useStore((s) => s.canComment())
  const pattern = useStore((s) => s.canvasPattern)
  const people = useBoardPeople()

  // Keep the whole panel on screen: flip up or left when it would spill.
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const { width, height } = node.getBoundingClientRect()
    const x = screen.x + width + EDGE > window.innerWidth ? Math.max(EDGE, screen.x - width) : screen.x
    const y = screen.y + height + EDGE > window.innerHeight ? Math.max(EDGE, screen.y - height) : screen.y
    setPos({ x, y })
    node.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true })
  }, [screen])

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    // Captured so Escape closes the menu without also dropping the selection.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      close()
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc, true)
    window.addEventListener('wheel', close, { passive: true })
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', esc, true)
      window.removeEventListener('wheel', close)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
    }
  }, [])

  const s = useStore.getState()
  const picked = elements.filter((el) => selection.includes(el.id))
  const hasSelection = picked.length > 0
  const hasShape = picked.some((el) => el.family === 'shape')
  const swappable = hasSelection && picked.every(isSwappable)
  const grouped = picked.some((el) => el.groupId)
  const oneGroup = grouped && picked.every((el) => el.groupId === picked[0].groupId)

  const exportEntry: Row = {
    label: hasSelection ? 'Export selection' : 'Export canvas',
    keys: shortcut({ mod: true, shift: true, key: 'E' }),
    disabled: !elements.length,
    run: () => window.dispatchEvent(new CustomEvent('colab:export')),
  }

  const copyAs: Row = {
    label: 'Copy/Paste As',
    disabled: !elements.length,
    children: [
      { label: 'Copy as PNG', keys: shortcut({ shift: true, alt: true, key: 'C' }), run: () => void copyAsPng() },
      { label: 'Copy as SVG', run: () => void copyAsSvg() },
      ...(hasSelection
        ? ([
            'divider',
            { label: 'Copy style', disabled: !hasShape, run: copyStyle },
            ...(canEdit ? [{ label: 'Paste style', disabled: !hasCopiedStyle() || !hasShape, run: pasteStyle }] : []),
          ] satisfies Entry[])
        : []),
    ],
  }

  const paste: Row = {
    label: 'Paste',
    keys: shortcut({ mod: true, key: 'V' }),
    run: () => void pasteFromClipboard(world),
  }
  // Only for editors, and only when the selection gives the model something
  // to read — a lone image has nothing to cluster or write up.
  const aiActions = canEdit ? selectionActions(picked) : []
  const askAi: Row | null = aiActions.length
    ? { label: 'Ask AI', children: aiActions.map((action) => ({ label: action.label, run: action.run })) }
    : null

  const names = new Map(people.map((p) => [p.id, p.name]))
  const notesPicked = picked.filter((el) => el.family === 'block' && el.kind === 'sticky').length
  const notesOnBoard = elements.filter((el) => el.family === 'block' && el.kind === 'sticky').length
  const sortRow = (label: string): Row => ({
    label,
    children: [
      { label: 'By colour', run: () => sortNotes('color') },
      { label: 'By who last edited', run: () => sortNotes('author', names) },
    ],
  })

  const selectAll: Row = {
    label: 'Select all',
    keys: shortcut({ mod: true, key: 'A' }),
    disabled: !elements.length,
    run: s.selectAll,
  }

  const entries: Entry[] = hasSelection
    ? [
        ...(canEdit ? [{ label: 'Cut', keys: shortcut({ mod: true, key: 'X' }), run: cutSelection }] : []),
        { label: 'Copy', keys: shortcut({ mod: true, key: 'C' }), run: copySelection },
        ...(canEdit
          ? [
              paste,
              { label: 'Duplicate', keys: shortcut({ mod: true, key: 'D' }), run: () => s.duplicateSelection() },
            ]
          : []),
        selectAll,
        'divider',
        askAi,
        'divider',
        copyAs,
        exportEntry,
        'divider',
        ...(canComment
          ? [{ label: 'Add comment', keys: shortcut({ mod: true, shift: true, key: 'M' }), run: commentOnSelection }]
          : []),
        ...(canEdit
          ? ([
              { label: 'Create frame', keys: shortcut({ shift: true, key: 'F' }), run: frameSelection },
              picked.length > 1 && !oneGroup
                ? { label: 'Group', keys: shortcut({ mod: true, key: 'G' }), run: s.groupSelection }
                : null,
              grouped
                ? { label: 'Ungroup', keys: shortcut({ mod: true, shift: true, key: 'G' }), run: s.ungroupSelection }
                : null,
              'divider',
              {
                label: 'Change order',
                children: [
                  { label: 'Bring to front', keys: shortcut({ mod: true, key: ']' }), run: () => s.reorder('front') },
                  { label: 'Bring forward', keys: ']', run: () => s.reorder('forward') },
                  { label: 'Send backward', keys: '[', run: () => s.reorder('backward') },
                  { label: 'Send to back', keys: shortcut({ mod: true, key: '[' }), run: () => s.reorder('back') },
                ],
              },
              {
                label: 'Change shape',
                disabled: !swappable,
                children: SHAPES.map((shape) => ({
                  label: shape.label,
                  checked: picked.every((el) => el.kind === shape.kind),
                  run: () => changeShape(shape.kind),
                })),
              },
              hasStrokes(picked)
                ? { label: 'Clean up shapes', keys: shortcut({ shift: true, key: 'X' }), run: cleanUpSelection }
                : null,
              notesPicked >= 2 ? sortRow('Sort notes') : null,
              'divider',
              { label: 'Delete', keys: '⌫', danger: true, run: () => s.deleteElements(s.selection) },
            ] satisfies (Entry | null)[])
          : []),
      ].filter((entry): entry is Entry => entry !== null)
    : [
        ...(canEdit ? [paste] : []),
        selectAll,
        'divider',
        copyAs,
        exportEntry,
        'divider',
        {
          label: 'Zoom to fit',
          keys: shortcut({ shift: true, key: '1' }),
          disabled: !elements.length,
          run: () => s.zoomToFit(),
        },
        {
          label: pattern === 'plain' ? 'Show background' : 'Hide background',
          keys: "'",
          run: s.toggleGrid,
        },
        ...(canEdit && notesOnBoard >= 2 ? (['divider', sortRow('Sort all notes')] satisfies Entry[]) : []),
      ]

  return (
    <div
      ref={ref}
      className="island island-solid ctx-menu"
      role="menu"
      aria-label={hasSelection ? 'Selection actions' : 'Board actions'}
      data-interactive
      style={{ left: pos.x, top: pos.y, width: MENU_W }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Panel entries={tidy(entries)} onDone={close} />
    </div>
  )
}

/** No divider at either end, and never two in a row. */
function tidy(entries: Entry[]): Entry[] {
  const out: Entry[] = []
  for (const entry of entries) {
    if (entry === 'divider' && (!out.length || out[out.length - 1] === 'divider')) continue
    out.push(entry)
  }
  while (out[out.length - 1] === 'divider') out.pop()
  return out
}

function Panel({ entries, onDone, onBack }: { entries: Entry[]; onDone: () => void; onBack?: () => void }) {
  const [open, setOpen] = useState<number | null>(null)
  const hoverTimer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(hoverTimer.current), [])

  const hover = (index: number | null) => {
    window.clearTimeout(hoverTimer.current)
    // A short grace period lets the pointer cross other rows on the way
    // into an open submenu without snapping it shut.
    hoverTimer.current = window.setTimeout(() => setOpen(index), open === null ? 0 : 120)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button[role="menuitem"]:not(:disabled)'),
    )
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      const step = e.key === 'ArrowDown' ? 1 : -1
      items[(at + step + items.length) % items.length]?.focus()
    } else if (e.key === 'ArrowLeft' && onBack) {
      e.preventDefault()
      e.stopPropagation()
      onBack()
    }
  }

  return (
    <div className="flex flex-col" onKeyDown={onKeyDown}>
      {entries.map((entry, i) =>
        entry === 'divider' ? (
          <div key={`d${i}`} className="ctx-divider" role="separator" />
        ) : (
          <RowButton
            key={entry.label}
            row={entry}
            expanded={open === i}
            onHover={() => hover(entry.children && !entry.disabled ? i : null)}
            onOpen={() => {
              window.clearTimeout(hoverTimer.current)
              setOpen(i)
            }}
            onClose={() => setOpen(null)}
            onDone={onDone}
          />
        ),
      )}
    </div>
  )
}

function RowButton({
  row,
  expanded,
  onHover,
  onOpen,
  onClose,
  onDone,
}: {
  row: Row
  expanded: boolean
  onHover: () => void
  onOpen: () => void
  onClose: () => void
  onDone: () => void
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const subRef = useRef<HTMLDivElement>(null)
  const [side, setSide] = useState<{ left: boolean; dy: number }>({ left: false, dy: 0 })

  useLayoutEffect(() => {
    if (!expanded || !ref.current || !subRef.current) return
    const anchor = ref.current.getBoundingClientRect()
    const sub = subRef.current.getBoundingClientRect()
    const left = anchor.right + SUB_W + EDGE > window.innerWidth
    const overflow = anchor.top + sub.height + EDGE - window.innerHeight
    setSide({ left, dy: overflow > 0 ? -overflow : 0 })
  }, [expanded])

  const activate = () => {
    if (row.disabled) return
    if (row.children) {
      onOpen()
      // Keyboard users land inside the submenu they opened.
      requestAnimationFrame(() =>
        subRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus(),
      )
      return
    }
    onDone()
    row.run?.()
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        role="menuitem"
        className="ctx-row"
        data-danger={row.danger || undefined}
        data-open={expanded || undefined}
        disabled={row.disabled}
        aria-haspopup={row.children ? 'menu' : undefined}
        aria-expanded={row.children ? expanded : undefined}
        aria-checked={row.checked}
        onPointerEnter={() => {
          // One highlight, not two: keyboard focus follows the pointer.
          if (!row.disabled) ref.current?.focus({ preventScroll: true })
          onHover()
        }}
        onFocus={() => !row.children && onHover()}
        onClick={activate}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' && row.children) {
            e.preventDefault()
            e.stopPropagation()
            activate()
          }
        }}
      >
        <span className="ctx-check" aria-hidden>
          {row.checked ? '✓' : ''}
        </span>
        <span className="min-w-0 flex-1 truncate text-left">{row.label}</span>
        {row.keys && <span className="ctx-keys">{row.keys}</span>}
        {row.children && <Chevron />}
      </button>

      {expanded && row.children && (
        <div
          ref={subRef}
          className="island island-solid ctx-menu ctx-sub"
          role="menu"
          aria-label={row.label}
          // Reaching the submenu cancels any close queued by rows crossed on the way.
          onPointerEnter={onOpen}
          style={{
            width: SUB_W,
            top: (ref.current?.offsetTop ?? 0) - 6 + side.dy,
            ...(side.left ? { right: 'calc(100% + 6px)' } : { left: 'calc(100% + 6px)' }),
          }}
        >
          <Panel
            entries={row.children}
            onDone={onDone}
            onBack={() => {
              onClose()
              ref.current?.focus()
            }}
          />
        </div>
      )}
    </>
  )
}

function Chevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 opacity-60">
      <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
    </svg>
  )
}
