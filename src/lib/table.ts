/* ------------------------------------------------------------------ *
 * Table shape maths.
 *
 * A table is three parallel lists — column names, row cells, numeric column
 * indices — plus optional column widths, and every structural edit has to
 * keep all four in step. These are the only place that happens: the block
 * and the panel both patch through here, so adding a column from the grid
 * and adding one from the panel cannot drift apart.
 *
 * Every function returns a patch, never a mutated element.
 * ------------------------------------------------------------------ */

import type { TableElement } from '../types'

export type Cell = string | number

/** Narrowest a column may be dragged, as a fraction of the table. */
const MIN_FRACTION = 0.06

/**
 * The height a table needs to show every row it holds. Nothing scrolls inside
 * a table, so this is what stands between a row and being cut off — used when
 * one is created and when a new row is added to a full one.
 */
export const tableHeight = (rows: number) =>
  // Measured off the drawn hand, which is the taller of the two: a title band
  // of 47, column names of 37, and 35 a row, plus a few pixels of slack to
  // keep the last row off the frame. The canvas is infinite, so a long table
  // is allowed to be long — the cap is only there to stop a runaway, and it
  // sits above a full spreadsheet import (see `MAX_ROWS` in lib/csv) so a
  // paste is never quietly clipped.
  Math.min(3000, 88 + rows * 35)

/** Rows arrive from the AI and from history ragged; the grid needs them square. */
export function squareRows(rows: Cell[][], columns: number): Cell[][] {
  return rows.map((row) => {
    const out = row.slice(0, columns)
    while (out.length < columns) out.push('')
    return out
  })
}

/**
 * Column widths as fractions summing to 1. Anything stale — a width list left
 * over from before a column was added — falls back to an equal share, which is
 * always safe to draw.
 */
export function fractions(el: TableElement): number[] {
  const n = el.columns.length
  if (n === 0) return []
  const w = el.widths
  if (!w || w.length !== n || w.some((f) => !Number.isFinite(f) || f <= 0)) {
    return Array.from({ length: n }, () => 1 / n)
  }
  const total = w.reduce((a, b) => a + b, 0)
  return total > 0 ? w.map((f) => f / total) : Array.from({ length: n }, () => 1 / n)
}

/** A default name for the nth column — A, B, … Z, AA. */
export function columnName(index: number): string {
  let n = index
  let name = ''
  do {
    name = String.fromCharCode(65 + (n % 26)) + name
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return `Column ${name}`
}

export function addColumn(el: TableElement, at = el.columns.length): Partial<TableElement> {
  const i = clamp(at, 0, el.columns.length)
  const columns = el.columns.slice()
  columns.splice(i, 0, columnName(el.columns.length))

  const rows = squareRows(el.rows, el.columns.length).map((row) => {
    const next = row.slice()
    next.splice(i, 0, '')
    return next
  })

  // The new column takes an equal share; the rest keep their proportions.
  const share = 1 / columns.length
  const old = fractions(el).map((f) => f * (1 - share))
  const widths = old.slice()
  widths.splice(i, 0, share)

  return {
    columns,
    rows,
    widths,
    numeric: el.numeric.map((c) => (c >= i ? c + 1 : c)),
  }
}

export function removeColumn(el: TableElement, index: number): Partial<TableElement> {
  if (el.columns.length < 2) return {}
  const columns = el.columns.filter((_, i) => i !== index)
  const rows = squareRows(el.rows, el.columns.length).map((row) =>
    row.filter((_, i) => i !== index),
  )
  const kept = fractions(el).filter((_, i) => i !== index)
  const total = kept.reduce((a, b) => a + b, 0)

  return {
    columns,
    rows,
    widths: kept.map((f) => f / total),
    numeric: el.numeric.filter((c) => c !== index).map((c) => (c > index ? c - 1 : c)),
  }
}

export function addRow(el: TableElement, at = el.rows.length): Partial<TableElement> {
  const rows = squareRows(el.rows, el.columns.length)
  rows.splice(clamp(at, 0, rows.length), 0, el.columns.map(() => '' as Cell))
  return { rows }
}

export function removeRow(el: TableElement, index: number): Partial<TableElement> {
  return { rows: squareRows(el.rows, el.columns.length).filter((_, i) => i !== index) }
}

export function setCell(el: TableElement, r: number, c: number, value: string): Partial<TableElement> {
  const rows = squareRows(el.rows, el.columns.length)
  if (!rows[r]) return {}
  rows[r] = rows[r].slice()
  rows[r][c] = value
  return { rows }
}

export function renameColumn(el: TableElement, index: number, name: string): Partial<TableElement> {
  const columns = el.columns.slice()
  columns[index] = name
  return { columns }
}

export function toggleNumeric(el: TableElement, index: number): Partial<TableElement> {
  return {
    numeric: el.numeric.includes(index)
      ? el.numeric.filter((c) => c !== index)
      : [...el.numeric, index].sort((a, b) => a - b),
  }
}

/**
 * Drag a column edge. `delta` is a fraction of the table width, taken from the
 * column left of the edge and given to the one right of it, so the table never
 * changes width and neither neighbour collapses.
 */
export function resizeColumn(el: TableElement, edge: number, delta: number): Partial<TableElement> {
  const w = fractions(el)
  const left = edge
  const right = edge + 1
  if (w[left] == null || w[right] == null) return {}
  const move = clamp(delta, MIN_FRACTION - w[left], w[right] - MIN_FRACTION)
  if (Math.abs(move) < 0.0005) return {}
  const widths = w.slice()
  widths[left] += move
  widths[right] -= move
  return { widths }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
