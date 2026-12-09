/* ------------------------------------------------------------------ *
 * The table block.
 *
 * A table is the one analytics block whose ruling *is* its content, so it
 * gets the same treatment the charts got: the grid is drawn with the pen
 * from `lib/sketch` rather than ruled with CSS borders. The ink cannot be
 * guessed from the data — a cell reflows, a column is dragged — so the
 * component measures the real cells after layout and hands those offsets
 * to `HandGrid`. The ink therefore lands on the cell edges by definition,
 * at any width, any zoom, in either hand.
 *
 * Editing is inline and starts on double click: every cell becomes a
 * field, the column names become fields, row and column handles appear at
 * the edges, and the column edges become drag targets. Tab and Enter walk
 * the grid the way a spreadsheet does, and tabbing off the last cell adds
 * a row rather than dropping the caret on the floor.
 * ------------------------------------------------------------------ */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HandFrame, HandGrid } from '../charts/marks'
import { hashSeed } from '../lib/id'
import {
  addColumn,
  addRow,
  fractions,
  removeColumn,
  removeRow,
  renameColumn,
  resizeColumn,
  setCell,
  squareRows,
} from '../lib/table'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import type { CanvasElement, TableElement } from '../types'
import { IconClose, IconPlus } from '../ui/Icons'
import { LiveBadge } from '../ui/Sources'

/** Where the caret is, in grid coordinates. Row -1 is the column-name row. */
interface Focus {
  r: number
  c: number
}

interface Geometry {
  w: number
  h: number
  /** Where the grid starts inside the card — under the title band. */
  bodyTop: number
  /** Interior column edges. */
  xs: number[]
  /** Interior row edges, header rule excluded. */
  ys: number[]
  headerY: number | null
  /** Top and height of each body row, for the row handles. */
  rows: { top: number; height: number }[]
}

const EMPTY: Geometry = { w: 0, h: 0, bodyTop: 0, xs: [], ys: [], headerY: null, rows: [] }

/** The grow rails that hang off the right and bottom edges, in world pixels. */
const RAIL = 14
const RAIL_GAP = 6

/** The insert badge that sits on a boundary between two rows or columns. */
const BADGE = 14
const BADGE_GAP = 4
/** How close the pointer has to come to a boundary to open its badge. */
const BADGE_REACH = 11

export function TableBlock({ el, editing }: { el: TableElement; editing: boolean }) {
  const drawn = el.sketch !== false
  const seed = hashSeed(el.id)
  const ink = 'var(--color-line-strong)'

  const gridRef = useRef<HTMLDivElement>(null)
  const [geom, setGeom] = useState<Geometry>(EMPTY)
  const [focus, setFocus] = useState<Focus | null>(null)

  const cols = el.columns.length
  const rows = squareRows(el.rows, cols)
  const width = fractions(el)

  // The rails belong to the selection, not to the editor: one click on the
  // table and it can be grown, without a trip through a panel or a caret.
  const rails = useStore(
    (s) => s.canEdit() && (editing || (s.selection.length === 1 && s.selection[0] === el.id)),
  )
  // …and only the one being reached for is shown. The pointer comes from the
  // canvas rather than from a hover, because the block is inert to the mouse
  // until it is opened — and because the rails sit outside it either way.
  const pointer = useTransient((s) => s.pointer)

  /* ------------------------------ mutation ------------------------------ */

  // Every patch is built from the element as the store holds it now, not from
  // the copy this render closed over: a click and the keystroke behind it can
  // land in one frame, and the second must not undo the first.
  const live = useCallback(() => {
    const found = useStore.getState().elements.find((e) => e.id === el.id)
    return found && found.family === 'block' && found.kind === 'table' ? found : el
  }, [el])

  const openField = useRef<string | null>(null)

  /** Typing: history opens once per cell, then stays shut until the caret moves. */
  const type = useCallback(
    (field: string, label: string, patch: (t: TableElement) => Partial<TableElement>) => {
      const s = useStore.getState()
      if (openField.current !== field) {
        openField.current = field
        s.pushHistory(label)
      }
      s.updateElement(el.id, patch(live()) as Partial<CanvasElement>)
    },
    [el.id, live],
  )

  /** A discrete change — a button, a handle. Always its own undo step. */
  const act = useCallback(
    (label: string, patch: (t: TableElement) => Partial<TableElement>) => {
      openField.current = null
      const s = useStore.getState()
      s.pushHistory(label)
      s.updateElement(el.id, patch(live()) as Partial<CanvasElement>)
    },
    [el.id, live],
  )

  /**
   * Add a row, and give the block the height to show it. Nothing scrolls
   * inside a table, so a table that is full has to grow or the new row would
   * be added where nobody can see it.
   */
  const addRowAt = useCallback(
    (at?: number) => {
      const last = geom.rows[geom.rows.length - 1]
      const rowH = last?.height ?? 32
      const bottom = geom.bodyTop + (last ? last.top + last.height : (geom.headerY ?? 0))
      act(at === undefined ? 'Add row' : 'Insert row', (t) => ({
        ...addRow(t, at),
        ...(bottom + rowH > t.h ? { h: Math.round(t.h + rowH) } : {}),
      }))
    },
    [act, geom],
  )

  const grow = useCallback(() => addRowAt(), [addRowAt])

  /* ------------------------------ measuring ----------------------------- */

  /**
   * Read the laid-out grid back off the DOM. Cheap — it is a handful of
   * offset reads on an element that has just been laid out anyway — and it
   * is the only thing keeping the ink and the cells in agreement.
   */
  const measure = useCallback(() => {
    const node = gridRef.current
    if (!node) return
    const heads = Array.from(node.querySelectorAll<HTMLElement>('[data-head]'))
    const firsts = Array.from(node.querySelectorAll<HTMLElement>('[data-first]'))
    if (!heads.length) return setGeom((g) => (g === EMPTY ? g : EMPTY))

    const rows = firsts.map((c) => ({ top: c.offsetTop, height: c.offsetHeight }))
    const ys = firsts.slice(1).map((c) => c.offsetTop)

    // When the ruling runs past the last row — a table with room left in it —
    // close the rows off, so the empty part reads as ruled rather than as the
    // table having been cut short.
    const last = rows[rows.length - 1]
    if (last && last.top + last.height < node.offsetHeight - 6) ys.push(last.top + last.height)

    const next: Geometry = {
      w: node.offsetWidth,
      h: node.offsetHeight,
      bodyTop: (node.offsetParent as HTMLElement | null)?.offsetTop ?? 0,
      xs: heads.slice(1).map((c) => c.offsetLeft),
      ys,
      headerY: heads[0].offsetTop + heads[0].offsetHeight,
      rows,
    }
    setGeom((g) => (same(g, next) ? g : next))
  }, [])

  useLayoutEffect(measure)

  useEffect(() => {
    const node = gridRef.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(node)
    return () => ro.disconnect()
  }, [measure])

  /* ------------------------- opening on a cell -------------------------- */

  // The double click that started editing happened while the block was still
  // inert, so the caret is placed afterwards: once the fields exist, the
  // original screen point is asked which cell it landed on.
  useEffect(() => {
    if (!editing) return setFocus(null)
    const point = openedAt.get(el.id)
    openedAt.delete(el.id)
    if (!point) return
    const frame = requestAnimationFrame(() => {
      const hit = document
        .elementsFromPoint(point.x, point.y)
        .find((n) => n instanceof HTMLElement && n.closest('[data-cell]')) as HTMLElement | undefined
      const cell = hit?.closest<HTMLElement>('[data-cell]')
      if (cell) setFocus({ r: Number(cell.dataset.r), c: Number(cell.dataset.c) })
    })
    return () => cancelAnimationFrame(frame)
  }, [editing, el.id])

  /* ------------------------------ keyboard ------------------------------ */

  /** Walk the grid, growing it at the end rather than stopping there. */
  const move = (from: Focus, dr: number, dc: number) => {
    let { r, c } = from
    c += dc
    if (c >= cols) {
      c = 0
      r += 1
    } else if (c < 0) {
      c = cols - 1
      r -= 1
    }
    r += dr
    if (r < -1) return
    if (r >= rows.length) {
      grow()
      r = rows.length
      c = Math.max(0, Math.min(c, cols - 1))
    }
    setFocus({ r, c })
  }

  const onCellKey = (e: React.KeyboardEvent, at: Focus) => {
    e.stopPropagation()
    if (e.key === 'Tab') {
      e.preventDefault()
      move(at, 0, e.shiftKey ? -1 : 1)
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (e.metaKey || e.ctrlKey) return useStore.getState().setEditing(null)
      move(at, 1, 0)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      useStore.getState().setEditing(null)
    } else if (e.key === 'ArrowDown' && at.r < rows.length - 1) {
      e.preventDefault()
      move(at, 1, 0)
    } else if (e.key === 'ArrowUp' && at.r > -1) {
      e.preventDefault()
      move(at, -1, 0)
    }
  }

  /* --------------------------- column dragging -------------------------- */

  const drag = useRef<{ x: number; edge: number; width: number } | null>(null)

  const onEdgeDown = (e: React.PointerEvent, edge: number) => {
    e.stopPropagation()
    e.preventDefault()
    const node = gridRef.current
    if (!node) return
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, edge, width: node.offsetWidth }
    useStore.getState().pushHistory('Resize column')
  }

  const onEdgeMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || !d.width) return
    e.stopPropagation()
    // Screen pixels are camera pixels: the whole block layer is scaled.
    const zoom = useStore.getState().camera.zoom || 1
    const delta = (e.clientX - d.x) / zoom / d.width
    if (!delta) return
    drag.current = { ...d, x: e.clientX }
    useStore.getState().updateElement(el.id, resizeColumn(live(), d.edge, delta) as Partial<CanvasElement>)
  }

  const onEdgeUp = (e: React.PointerEvent) => {
    drag.current = null
    ;(e.target as HTMLElement).releasePointerCapture?.(e.pointerId)
  }

  /* -------------------------------- render ------------------------------- */

  const template = width.map((f) => `minmax(0, ${f}fr)`).join(' ')
  const near = reach(pointer, el, geom)
  const between = seam(pointer, el, geom)
  const cellFont = drawn ? 'hand text-[15px]' : 'text-[12px]'

  return (
    <div className="relative h-full w-full">
      {/* --------------------------- the rails ---------------------------- */}
      {/* Outside the table, the way a spreadsheet hangs its grow handles off
          the edge: one down the right for a column, one along the bottom for
          a row. They take pointer events back even though the block itself is
          inert, so a selected table can be grown without opening it first. */}
      {rails && near.column && (
        <button
          data-interactive
          className="table-rail"
          // Down the columns only: the title band above them is not part of
          // any column, and a rail across it reads as belonging to the card.
          style={{ top: geom.bodyTop, bottom: 0, left: '100%', width: RAIL, marginLeft: RAIL_GAP }}
          title="Add a column"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => act('Add column', (t) => addColumn(t))}
        >
          <IconPlus size={12} />
        </button>
      )}
      {rails && near.row && (
        <button
          data-interactive
          className="table-rail"
          style={{ left: 0, right: 0, top: '100%', height: RAIL, marginTop: RAIL_GAP }}
          title="Add a row"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={grow}
        >
          <IconPlus size={12} />
        </button>
      )}

      {/* ------------------------ the seam badges ------------------------ */}
      {/* Reach for the line between two columns — or between two rows — and
          the boundary lights up with a plus on the end of it: the new one
          opens there rather than being appended and dragged into place. */}
      {rails && between.column !== null && (
        <>
          <div
            className="table-seam"
            style={{ left: between.x - 1, top: geom.bodyTop, bottom: 0, width: 2 }}
          />
          <button
            data-interactive
            className="table-insert"
            style={{ left: between.x - BADGE / 2, top: geom.bodyTop - BADGE / 2 }}
            title="Insert a column here"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => act('Insert column', (t) => addColumn(t, between.column ?? 0))}
          >
            <IconPlus size={8} />
          </button>
        </>
      )}
      {rails && between.row !== null && (
        <>
          <div className="table-seam" style={{ left: 0, right: 0, top: between.y - 1, height: 2 }} />
          <button
            data-interactive
            className="table-insert"
            style={{ left: -(BADGE + BADGE_GAP), top: between.y - BADGE / 2 }}
            title="Insert a row here"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => addRowAt(between.row ?? 0)}
          >
            <IconPlus size={8} />
          </button>
        </>
      )}

      <div
        className={`block-card relative flex h-full w-full flex-col overflow-hidden ${
          drawn ? 'block-card-drawn table-card' : ''
        }`}
        {...(editing ? { 'data-interactive': true, 'data-typing': true } : {})}
      >
      {/* The box holds the grid, not the title: a drawn table is a ruled
          area with a caption over it, not a captioned card. */}
      {drawn && (
        <HandFrame
          w={el.w}
          h={el.h}
          top={geom.bodyTop}
          seed={seed}
          roughness={el.roughness ?? 1}
          color={ink}
        />
      )}

      {/* ------------------------------ title ------------------------------ */}
      <div
        className={`flex shrink-0 items-center gap-2 px-4 py-2.5 ${
          drawn ? 'relative' : 'border-b border-[var(--color-line)]'
        }`}
      >
        {editing ? (
          <input
            className={`bare cell-field min-w-0 flex-1 font-semibold text-[var(--color-ink-900)] ${
              drawn ? 'hand text-[18px]' : 'text-[13px]'
            }`}
            value={el.title}
            placeholder="Table title"
            onChange={(e) => type('title', 'Rename table', () => ({ title: e.target.value }))}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') useStore.getState().setEditing(null)
              if (e.key === 'Enter') {
                e.preventDefault()
                setFocus({ r: -1, c: 0 })
              }
            }}
            onPointerDown={(e) => e.stopPropagation()}
          />
        ) : (
          <span
            className={`min-w-0 flex-1 truncate font-semibold text-[var(--color-ink-900)] ${
              drawn ? 'hand text-[18px]' : 'text-[13px]'
            }`}
          >
            {el.title}
          </span>
        )}
        <LiveBadge source={el.source} />
      </div>

      {/* ------------------------------- grid ------------------------------ */}
      {/* The ruled area is a sheet: white under the rows and columns, while
          the title above it stays on the board. */}
      <div className={`relative min-h-0 flex-1 overflow-hidden ${drawn ? 'table-sheet' : ''}`}>
        {/* The ruling fills the block: columns drawn out to the bottom edge,
            the way a hand rules a table before filling it in. */}
        <div ref={gridRef} className="relative min-h-full min-w-full">
          {drawn && geom.w > 0 && (
            <HandGrid
              w={geom.w}
              h={geom.h}
              xs={geom.xs}
              ys={geom.ys}
              headerY={geom.headerY}
              seed={seed}
              roughness={el.roughness ?? 1}
              color={ink}
            />
          )}

          <div
            role="table"
            aria-label={el.title}
            className="relative grid"
            style={{ gridTemplateColumns: template }}
          >
            {/* `contents` rows: the semantics of a table, none of its boxes —
                the cells stay direct children of the grid, and their offsets
                stay measurable against it. */}
            <div role="row" className="contents">
              {el.columns.map((name, c) => (
                <div
                  key={`h${c}`}
                  role="columnheader"
                  data-head
                  data-cell
                  data-r={-1}
                  data-c={c}
                  className={`relative px-3 py-2 font-semibold text-[var(--color-ink-400)] ${
                    drawn ? 'hand text-[14px]' : 'text-[10.5px] tracking-wide uppercase'
                  } ${el.numeric.includes(c) ? 'text-right' : 'text-left'} ${
                    drawn ? '' : 'border-b border-[var(--color-line)]'
                  } ${editing ? 'cell-live' : ''}`}
                >
                  {editing ? (
                    <CellField
                      value={name}
                      align={el.numeric.includes(c) ? 'right' : 'left'}
                      placeholder="Name"
                      focused={focus?.r === -1 && focus.c === c}
                      onFocus={() => setFocus({ r: -1, c })}
                      onChange={(v) => type(`h${c}`, 'Rename column', (t) => renameColumn(t, c, v))}
                      onKeyDown={(e) => onCellKey(e, { r: -1, c })}
                    />
                  ) : (
                    <span className="block truncate">{name}</span>
                  )}
                </div>
              ))}
            </div>

            {rows.map((row, r) => (
              <div key={`r${r}`} role="row" className="contents">
                {row.map((cell, c) => (
                  <div
                    key={`${r}-${c}`}
                    role="cell"
                    {...(c === 0 ? { 'data-first': true } : {})}
                    data-cell
                    data-r={r}
                    data-c={c}
                    // A minimum height, or an empty row would collapse to its
                    // padding and the ruling would close up around nothing.
                    className={`min-h-[30px] px-3 ${drawn ? 'py-1.5' : 'py-2'} ${cellFont} ${
                      el.numeric.includes(c)
                        ? `text-right font-semibold text-[var(--color-ink-900)] ${drawn ? '' : 'tnum font-medium'}`
                        : 'text-left text-[var(--color-ink-700)]'
                    } ${drawn ? '' : 'border-b border-[var(--color-line)]'} ${editing ? 'cell-live' : ''}`}
                  >
                    {editing ? (
                      <CellField
                        value={String(cell)}
                        align={el.numeric.includes(c) ? 'right' : 'left'}
                        focused={focus?.r === r && focus.c === c}
                        onFocus={() => setFocus({ r, c })}
                        onChange={(v) => type(`${r}-${c}`, 'Edit cell', (t) => setCell(t, r, c, v))}
                        onKeyDown={(e) => onCellKey(e, { r, c })}
                      />
                    ) : (
                      <span className="block break-words">{cell}</span>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* --------------------------- handles --------------------------- */}
          {editing && geom.w > 0 && (
            <>
              {/* Column edges: drag to give width from one column to the next. */}
              {geom.xs.map((x, i) => (
                <div
                  key={`e${i}`}
                  className="table-edge"
                  style={{ left: x - 4, height: geom.h }}
                  title="Drag to resize"
                  onPointerDown={(e) => onEdgeDown(e, i)}
                  onPointerMove={onEdgeMove}
                  onPointerUp={onEdgeUp}
                  onPointerCancel={onEdgeUp}
                />
              ))}

              {/* Drop a column. Hidden on the last one standing. */}
              {cols > 1 &&
                el.columns.map((_, c) => {
                  const left = c === 0 ? 0 : geom.xs[c - 1]
                  const right = c === cols - 1 ? geom.w : geom.xs[c]
                  return (
                    <button
                      key={`dc${c}`}
                      className="table-handle"
                      style={{ left: (left + right) / 2 - 9, top: Math.max(2, (geom.headerY ?? 30) / 2 - 9) }}
                      title="Remove column"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => act('Remove column', (t) => removeColumn(t, c))}
                    >
                      <IconClose size={10} />
                    </button>
                  )
                })}

              {/* Drop a row. */}
              {geom.rows.map((b, r) => (
                <button
                  key={`dr${r}`}
                  className="table-handle"
                  style={{ left: 2, top: b.top + b.height / 2 - 9 }}
                  title="Remove row"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => act('Remove row', (t) => removeRow(t, r))}
                >
                  <IconClose size={10} />
                </button>
              ))}
            </>
          )}
        </div>

      </div>
    </div>
    </div>
  )
}

/* -------------------------------- pieces -------------------------------- */

/**
 * One editable cell. A textarea rather than an input, so a long value wraps
 * and the row grows to hold it — which the ink then follows, because the
 * grid is measured after every layout.
 */
function CellField({
  value,
  align,
  placeholder,
  focused,
  onFocus,
  onChange,
  onKeyDown,
}: {
  value: string
  align: 'left' | 'right'
  placeholder?: string
  focused: boolean
  onFocus: () => void
  onChange: (next: string) => void
  onKeyDown: (e: React.KeyboardEvent) => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  // Grow to the content: one row by default, more as the text wraps.
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${node.scrollHeight}px`
  }, [value])

  useEffect(() => {
    const node = ref.current
    if (!focused || !node || document.activeElement === node) return
    node.focus()
    node.setSelectionRange(node.value.length, node.value.length)
  }, [focused])

  return (
    <textarea
      ref={ref}
      rows={1}
      data-interactive
      data-typing
      spellCheck={false}
      className="bare cell-field block w-full resize-none overflow-hidden"
      style={{ textAlign: align }}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => e.stopPropagation()}
    />
  )
}

/* -------------------------------- helpers ------------------------------- */

/**
 * Which rail the cursor is reaching for: the last column and everything right
 * of it asks for a column, the last row and everything under it asks for a
 * row. The corner asks for both. Measured in the block's own coordinates, so
 * it is camera- and zoom-independent.
 */
function reach(
  pointer: { x: number; y: number } | null,
  el: TableElement,
  geom: Geometry,
): { row: boolean; column: boolean } {
  if (!pointer || !geom.w) return { row: false, column: false }
  // Far enough past the edge to cover the rail itself, so pointing at one
  // does not make it vanish.
  const out = RAIL + RAIL_GAP + 8
  const x = pointer.x - el.x
  const y = pointer.y - el.y
  if (x < -8 || y < -8 || x > el.w + out || y > el.h + out) return { row: false, column: false }

  const last = geom.rows[geom.rows.length - 1]
  const rowFrom = geom.bodyTop + (last ? last.top : (geom.headerY ?? 0))
  const colFrom = geom.xs.length ? geom.xs[geom.xs.length - 1] : 0

  return { row: y >= rowFrom, column: x >= colFrom }
}

/**
 * The boundary the pointer is reaching for, if any: the line a new column or
 * row would open on. Only one is ever live — the nearer of the two, so the
 * corner where a column edge crosses a row edge does not offer both at once.
 * The trailing edges are left out: the rails already append there.
 *
 * `column` and `row` are insert-before indices; `x` and `y` are the boundary
 * itself, in the block's own coordinates.
 */
function seam(
  pointer: { x: number; y: number } | null,
  el: TableElement,
  geom: Geometry,
): { column: number | null; row: number | null; x: number; y: number } {
  const none = { column: null, row: null, x: 0, y: 0 }
  if (!pointer || !geom.w) return none

  const x = pointer.x - el.x
  const y = pointer.y - el.y
  // The row badge hangs off the left edge, so the reach runs out that far as
  // well — pointing at one must not be what closes it. The column badge sits
  // on the head of its column, inside the card, and needs no slack of its own.
  const out = BADGE + BADGE_GAP + 6
  if (x < -out || y < -8 || x > el.w + 8 || y > el.h + 8) return none

  // Left of the card only rows are in reach: the badge being pointed at is
  // the one that has to stay open.
  const colEdges = [0, ...geom.xs]
  const rowEdges = geom.rows.map((r) => geom.bodyTop + r.top)

  const col = x < 0 ? null : nearest(colEdges, x)
  const row = nearest(rowEdges, y)
  const dx = col === null ? Infinity : Math.abs(colEdges[col] - x)
  const dy = row === null ? Infinity : Math.abs(rowEdges[row] - y)

  if (col !== null && dx <= dy) return { column: col, row: null, x: colEdges[col], y: 0 }
  if (row !== null) return { column: null, row, x: 0, y: rowEdges[row] }
  return none
}

/** The nearest of a list of boundaries, if one is within reach of `at`. */
function nearest(edges: number[], at: number): number | null {
  let best: number | null = null
  let dist = BADGE_REACH
  edges.forEach((e, i) => {
    const d = Math.abs(e - at)
    if (d <= dist) {
      dist = d
      best = i
    }
  })
  return best
}

/**
 * Where the double click that opened this table landed, in screen space.
 * The pointer machine writes it on its way to `setEditing`; the block reads
 * it once the fields it names actually exist.
 */
const openedAt = new Map<string, { x: number; y: number }>()

export const rememberTableClick = (id: string, x: number, y: number) => {
  openedAt.set(id, { x, y })
}

const sameList = (a: number[], b: number[]) =>
  a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) < 0.5)

function same(a: Geometry, b: Geometry): boolean {
  return (
    Math.abs(a.w - b.w) < 0.5 &&
    Math.abs(a.h - b.h) < 0.5 &&
    a.headerY === b.headerY &&
    sameList(a.xs, b.xs) &&
    sameList(a.ys, b.ys) &&
    a.bodyTop === b.bodyTop &&
    a.rows.length === b.rows.length &&
    a.rows.every((r, i) => Math.abs(r.top - b.rows[i].top) < 0.5)
  )
}
