/* ------------------------------------------------------------------ *
 * Live data: a table or chart that reads from a link.
 *
 * Three kinds of link are understood — a Google Sheet, a CSV file, and a
 * JSON API — and all three end up as the same grid the paste pipeline
 * reads, so a column is judged numeric by one rule whether it came from the
 * clipboard, a file or a URL (see csv.ts).
 *
 * Pure: the server imports this to refresh boards, and the browser to show
 * what a link will turn into before it is connected.
 * ------------------------------------------------------------------ */

import { parseDelimited, sniffDelimiter, tableFromGrid, type TableData } from './csv'
import { chartFromTable } from './tablechart'
import { tableHeight, type Cell } from './table'
import type { ChartElement, TableElement } from '../types'

export type SourceKind = 'sheet' | 'csv' | 'json'

/** Stored on the block. `url` is what the person pasted; the rest is derived or kept by the refresher. */
export interface DataSource {
  url: string
  kind: SourceKind
  /** JSON only: where the rows are, as a dotted path ("data.items"). Empty means find them. */
  path?: string
  /** How often to re-read, in ms. Null is "only when asked". */
  every: number | null
  /** Server clock, ms, of the last attempt — successful or not. */
  fetchedAt?: number
  /** Why the last attempt failed. Cleared by the next one that works. */
  error?: string | null
}

export const MINUTE = 60_000
/** The refresh choices offered. The floor is the server's too — see MIN_EVERY. */
export const REFRESH_CHOICES: { every: number | null; label: string }[] = [
  { every: null, label: 'Manually' },
  { every: 5 * MINUTE, label: 'Every 5 minutes' },
  { every: 15 * MINUTE, label: 'Every 15 minutes' },
  { every: 60 * MINUTE, label: 'Every hour' },
  { every: 24 * 60 * MINUTE, label: 'Every day' },
]
/** Nothing refreshes faster than this, whatever a block says. */
export const MIN_EVERY = 5 * MINUTE

/* --------------------------------- links -------------------------------- */

export interface ResolvedLink {
  kind: SourceKind
  /** What actually gets fetched. For a Sheet, the CSV export of the right tab. */
  fetchUrl: string
}

/**
 * Work out what a pasted link is and where its data lives. A Google Sheet's
 * address is its editor, not its data, so it is rewritten to the CSV export
 * of the tab that was open (`gid`). Anything else is fetched as given, and
 * whether it is CSV or JSON is settled by what comes back.
 */
export function resolveLink(input: string): ResolvedLink | { error: string } {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return { error: 'That does not look like a link. It should start with https://' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { error: 'Only http and https links can be read.' }
  }

  if (url.hostname === 'docs.google.com' && url.pathname.startsWith('/spreadsheets/')) {
    const gid = url.hash.match(/gid=(\d+)/)?.[1] ?? url.searchParams.get('gid') ?? '0'
    // Published to the web: /spreadsheets/d/e/<id>/pubhtml
    const published = url.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)/)
    if (published) {
      return {
        kind: 'sheet',
        fetchUrl: `https://docs.google.com/spreadsheets/d/e/${published[1]}/pub?output=csv&gid=${gid}`,
      }
    }
    const id = url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1]
    if (!id) return { error: 'That Google Sheets link has no sheet id in it.' }
    return { kind: 'sheet', fetchUrl: `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}` }
  }

  const json = /\.json$/i.test(url.pathname)
  return { kind: json ? 'json' : 'csv', fetchUrl: url.toString() }
}

/* -------------------------------- reading ------------------------------- */

export type ReadResult = { data: TableData; kind: SourceKind } | { error: string }

/**
 * Turn what a link returned into table data. The declared kind is a hint:
 * a URL without an extension that answers in JSON is read as JSON.
 */
export function readBody(body: string, contentType: string, hint: SourceKind, path?: string): ReadResult {
  const type = contentType.toLowerCase()
  const trimmed = body.trim()

  if (type.includes('text/html') || /^<!doctype html|^<html/i.test(trimmed)) {
    return {
      error:
        hint === 'sheet'
          ? 'Google returned a sign-in page, so this sheet is not public. Set sharing to "Anyone with the link can view", or use File → Share → Publish to web.'
          : 'That link returned a web page, not data. Link to the .csv file or the API endpoint itself.',
    }
  }

  const looksJson = type.includes('json') || /^[[{]/.test(trimmed)
  if (hint === 'json' || (hint !== 'sheet' && looksJson)) {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      if (hint === 'json') return { error: 'The response is not valid JSON.' }
      return readCsv(trimmed, hint)
    }
    const grid = gridFromJson(parsed, path)
    if ('error' in grid) return grid
    const data = tableFromGrid(grid.grid)
    return data ? { data, kind: 'json' } : { error: 'The JSON had no rows in it.' }
  }

  return readCsv(trimmed, hint)
}

function readCsv(text: string, hint: SourceKind): ReadResult {
  // Links hand over commas, not the tabs a clipboard does, but sniffing costs
  // nothing and a semicolon-separated European export deserves to work too.
  const data = tableFromGrid(parseAny(text))
  if (!data || !data.columns.length) return { error: 'The file was empty.' }
  if (data.columns.length < 2 && !data.rows.length) return { error: 'That does not read as a table.' }
  return { data, kind: hint === 'sheet' ? 'sheet' : 'csv' }
}

const parseAny = (text: string) => parseDelimited(text, sniffDelimiter(text))

/* --------------------------------- JSON --------------------------------- */

/**
 * Find the rows in a JSON document. An explicit path wins; otherwise the
 * document itself if it is a list, else the first list found breadth-first —
 * which is where every paginated API keeps them (`data`, `results`, `items`).
 */
function gridFromJson(doc: unknown, path?: string): { grid: string[][] } | { error: string } {
  let rows: unknown = doc
  if (path?.trim()) {
    for (const key of path.trim().split('.').filter(Boolean)) {
      if (rows === null || typeof rows !== 'object') return { error: `Nothing at "${path}" in the response.` }
      rows = (rows as Record<string, unknown>)[key]
    }
    if (!Array.isArray(rows)) return { error: `"${path}" is not a list in the response.` }
  } else if (!Array.isArray(rows)) {
    rows = firstList(doc)
    if (!rows) return { error: 'No list of rows found in the response. Name where they are with a JSON path.' }
  }

  const list = rows as unknown[]
  if (!list.length) return { grid: [] }

  // A list of lists is already a grid.
  if (list.every(Array.isArray)) return { grid: (list as unknown[][]).map((r) => r.map(cellText)) }

  // A list of records: the columns are every key seen, in first-seen order.
  const keys: string[] = []
  const seen = new Set<string>()
  const records = list.map((item) => flatten(item))
  for (const record of records) {
    for (const key of Object.keys(record)) {
      if (!seen.has(key)) {
        seen.add(key)
        keys.push(key)
      }
    }
  }
  return { grid: [keys, ...records.map((r) => keys.map((k) => r[k] ?? ''))] }
}

function firstList(doc: unknown): unknown[] | null {
  const queue: unknown[] = [doc]
  for (let i = 0; i < queue.length && i < 500; i++) {
    const node = queue[i]
    if (Array.isArray(node) && node.length && node.some((n) => n !== null && typeof n === 'object')) return node
    if (node && typeof node === 'object' && !Array.isArray(node)) queue.push(...Object.values(node))
  }
  return null
}

/** One level of nesting becomes "parent.child" columns; deeper is written out as JSON. */
function flatten(item: unknown): Record<string, string> {
  if (item === null || typeof item !== 'object') return { value: cellText(item) }
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(item as Record<string, unknown>)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [inner, v] of Object.entries(value as Record<string, unknown>)) out[`${key}.${inner}`] = cellText(v)
    } else out[key] = cellText(value)
  }
  return out
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') return JSON.stringify(value).slice(0, 200)
  return String(value)
}

/* ------------------------------ onto a block ----------------------------- */

/**
 * The patch that puts fresh data on a block. A table takes the grid as it
 * is; a chart is re-derived from it the way "Chart this table" does, but
 * keeps what the person chose — its kind, once set, and each series'
 * colour — so a refresh changes the numbers and nothing else.
 */
export function patchFor(
  el: TableElement | ChartElement,
  data: TableData,
  { first = false }: { first?: boolean } = {},
): Partial<TableElement> | Partial<ChartElement> {
  if (el.kind === 'table') {
    const sameShape = el.columns.length === data.columns.length
    return {
      columns: data.columns,
      rows: data.rows as Cell[][],
      numeric: data.numeric,
      // Widths are per column; a different number of columns starts even.
      widths: sameShape ? el.widths : undefined,
      h: Math.max(el.h, tableHeight(data.rows.length)),
    }
  }

  const derived = chartFromTable({ ...(el as unknown as TableElement), title: '', ...data } as TableElement)
  if (!derived) return {}
  const colours = new Map(el.series.map((s) => [s.name, s.color]))
  return {
    labels: derived.labels,
    series: derived.series.map((s, i) => ({ ...s, color: colours.get(s.name) ?? el.series[i]?.color })),
    xTitle: derived.xTitle,
    yTitle: derived.yTitle,
    ...(first ? { chart: derived.chart } : {}),
  }
}

/** A short name for where the data comes from, for the panel and the badge. */
export function describeSource(source: DataSource): string {
  if (source.kind === 'sheet') return 'Google Sheet'
  try {
    return new URL(source.url).hostname.replace(/^www\./, '')
  } catch {
    return source.kind === 'json' ? 'API' : 'CSV'
  }
}
