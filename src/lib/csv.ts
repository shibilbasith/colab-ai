/* ------------------------------------------------------------------ *
 * Reading a spreadsheet.
 *
 * Everything anyone actually has their numbers in — Sheets, Excel, Numbers,
 * a .csv a report tool spat out — hands over delimited text, either through
 * the clipboard or as a dropped file. This turns that text into the three
 * lists a table block is made of.
 *
 * Two judgements are made here and nowhere else, because both have to hold
 * for the pasted table and the chart derived from it alike:
 *
 *   - which delimiter the text uses, decided by which one squares the grid
 *     rather than by counting characters, so a comma inside a quoted label
 *     cannot outvote the tabs actually separating the columns;
 *   - which columns are numbers, decided per column across the body, so one
 *     "n/a" in a revenue column does not demote it to text.
 *
 * Nothing here touches the store — it returns data, the caller places it.
 * ------------------------------------------------------------------ */

import { columnName, type Cell } from './table'

/** Candidates in preference order; the first to square the grid wins a tie. */
const DELIMITERS = ['\t', ',', ';', '|'] as const

/**
 * A table does not scroll, so an import that runs past the board is an import
 * nobody can read. Anything longer is cut and the caller says so.
 */
export const MAX_ROWS = 80
export const MAX_COLUMNS = 16

/** A column counts as numeric when this much of its filled body parses. */
const NUMERIC_SHARE = 0.6

export interface TableData {
  columns: string[]
  rows: Cell[][]
  numeric: number[]
  /** What was left behind, so the caller can admit to it. */
  dropped: { rows: number; columns: number }
}

/* ------------------------------- parsing ------------------------------- */

/**
 * RFC 4180 with the manners real exports have: CRLF or LF, `""` for a quote
 * inside a quoted field, and a trailing newline that does not invent a row.
 */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]

    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
      continue
    }

    if (ch === '"' && field === '') {
      quoted = true
    } else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }

  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }

  return rows.map((r) => r.map((c) => c.trim()))
}

/**
 * The delimiter that produces the most consistent grid. Score is the number of
 * rows agreeing on the most common column count — a comma inside one quoted
 * label leaves that row out of step and costs the comma the vote.
 */
export function sniffDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 20).join('\n')
  let best: string = DELIMITERS[0]
  let bestScore = 0

  for (const delimiter of DELIMITERS) {
    const rows = parseDelimited(sample, delimiter).filter((r) => r.length > 0)
    if (!rows.length) continue
    const counts = new Map<number, number>()
    for (const r of rows) counts.set(r.length, (counts.get(r.length) ?? 0) + 1)
    let width = 0
    let agreeing = 0
    for (const [w, n] of counts) {
      if (n > agreeing || (n === agreeing && w > width)) {
        width = w
        agreeing = n
      }
    }
    const score = width > 1 ? agreeing * width : 0
    if (score > bestScore) {
      bestScore = score
      best = delimiter
    }
  }

  return best
}

/**
 * Is this text worth reading as a table at all? Two columns and two rows is
 * the bar: below it, a paste is prose or a list, and a sticky note serves it
 * better than a grid with one cell in it.
 */
export function looksTabular(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 400_000) return false
  const rows = parseDelimited(trimmed, sniffDelimiter(trimmed)).filter((r) =>
    r.some((c) => c !== ''),
  )
  if (rows.length < 2) return false
  const widths = rows.map((r) => r.length)
  const width = Math.max(...widths)
  if (width < 2) return false
  // Most rows have to agree, or this is prose that happens to contain commas.
  const agreeing = widths.filter((w) => w === width).length
  return agreeing / rows.length >= 0.6
}

/* ------------------------------- numbers ------------------------------- */

/**
 * A number as a spreadsheet writes one: thousands separators, a currency
 * symbol, a trailing percent, parentheses for negatives. Returns null for
 * anything else, including the empty string.
 */
export function parseNumber(raw: string): number | null {
  const text = raw.trim()
  if (!text) return null

  const negative = /^\(.*\)$/.test(text)
  const bare = text
    .replace(/^\((.*)\)$/, '$1')
    .replace(/[\s  ]/g, '')
    // Currency and percent ride along with the figure rather than replacing it.
    .replace(/[$€£¥₹%]/g, '')
    .replace(/,(?=\d{3}\b)/g, '')

  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(bare)) return null
  const value = Number(bare)
  if (!Number.isFinite(value)) return null
  return negative ? -value : value
}

/* ------------------------------- shaping ------------------------------- */

/**
 * Turn a raw grid into a table block's data. The first row becomes the column
 * names when it reads like names — every cell filled and none of them a
 * number — because that is what a header looks like and what it never is.
 */
export function tableFromGrid(grid: string[][]): TableData | null {
  const cleaned = grid.filter((row) => row.some((cell) => cell !== ''))
  if (!cleaned.length) return null

  const fullWidth = Math.max(...cleaned.map((r) => r.length))
  if (fullWidth < 1) return null

  const width = Math.min(fullWidth, MAX_COLUMNS)
  const square = cleaned.map((row) => {
    const out = row.slice(0, width)
    while (out.length < width) out.push('')
    return out
  })

  const header = looksLikeHeader(square)
  const columns = header
    ? square[0].map((name, i) => name || columnName(i))
    : Array.from({ length: width }, (_, i) => columnName(i))

  const body = header ? square.slice(1) : square
  const kept = body.slice(0, MAX_ROWS)

  const numeric: number[] = []
  for (let c = 0; c < width; c++) {
    const filled = kept.map((row) => row[c]).filter((cell) => cell !== '')
    if (!filled.length) continue
    const parsed = filled.filter((cell) => parseNumber(cell) !== null).length
    if (parsed / filled.length >= NUMERIC_SHARE) numeric.push(c)
  }

  const numericSet = new Set(numeric)
  const rows: Cell[][] = kept.map((row) =>
    row.map((cell, c) => {
      if (!numericSet.has(c)) return cell
      const value = parseNumber(cell)
      // A stray "n/a" in a number column stays as it was typed rather than
      // becoming a zero that would quietly drag a chart down.
      return value === null ? cell : value
    }),
  )

  return {
    columns,
    rows,
    numeric,
    dropped: { rows: body.length - kept.length, columns: fullWidth - width },
  }
}

/** Text straight from a clipboard or a file, all the way to table data. */
export function tableFromText(text: string): TableData | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  return tableFromGrid(parseDelimited(trimmed, sniffDelimiter(trimmed)))
}

function looksLikeHeader(grid: string[][]): boolean {
  if (grid.length < 2) return false
  const first = grid[0]
  if (first.every((cell) => cell === '')) return false
  if (first.some((cell) => parseNumber(cell) !== null)) return false
  // Names are names; a row of prose that happens to sit on top is not a header.
  return first.every((cell) => cell.length <= 60)
}
