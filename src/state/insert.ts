/* ------------------------------------------------------------------ *
 * Putting things on the board.
 *
 * The placement rules for everything that arrives from outside the tools —
 * a dropped file, a paste, a chart asked for from a table. They live
 * together because they answer the same questions: is this board writable,
 * how big should the block be, and where does it go when nobody said.
 *
 * Every function here is a plain call, not a hook: drops, key handlers and
 * panel buttons all reach for the same one.
 * ------------------------------------------------------------------ */

import { findFreeSpot } from '../ai/ops'
import type { TableData } from '../lib/csv'
import { chartFromTable, tableFromChart } from '../lib/tablechart'
import { tableHeight } from '../lib/table'
import type { CanvasElement, ChartElement, TableElement } from '../types'
import { makeChart, makeImage, makeSticky, makeTable, makeText } from './factories'
import { useStore } from './store'

/** Where a block lands when the caller had no pointer to go on. */
type At = { x: number; y: number } | null

/** Text past this stops being a note and starts being a document. */
const NOTE_LIMIT = 180

/* -------------------------------- images -------------------------------- */

/** Read a dropped, pasted or picked image, size it to its aspect, place it. */
export function placeImageFile(file: File, at: At): void {
  if (!useStore.getState().canEdit()) return
  const reader = new FileReader()
  reader.onload = () => {
    const src = String(reader.result)
    const probe = new Image()
    probe.onload = () => {
      const scale = Math.min(1, 420 / Math.max(probe.width, probe.height))
      const w = Math.round(probe.width * scale)
      const h = Math.round(probe.height * scale)
      const spot = at ?? findFreeSpot(w, h)
      const el = makeImage(spot.x - w / 2, spot.y - h / 2, useStore.getState().me.id, src, w, h)
      useStore.getState().addElements([el], { label: 'Add image' })
    }
    probe.src = src
  }
  reader.readAsDataURL(file)
}

/* -------------------------------- tables -------------------------------- */

/**
 * Width follows the column count so a two-column table is not stretched to
 * the width of a ten-column one, and height follows the rows because tables
 * do not scroll.
 */
function tableSize(data: { columns: string[]; rows: unknown[] }) {
  return {
    w: Math.round(Math.min(1000, Math.max(360, data.columns.length * 150))),
    h: tableHeight(data.rows.length),
  }
}

/** Place a parsed spreadsheet as a table block, centred on `at`. */
export function placeTableData(data: TableData, at: At, title?: string): TableElement | null {
  const s = useStore.getState()
  if (!s.canEdit()) return null

  const { w, h } = tableSize(data)
  const spot = at ?? findFreeSpot(w, h)
  const el = makeTable(spot.x - w / 2, spot.y - h / 2, s.me.id, {
    title: title?.trim() || 'Pasted data',
    columns: data.columns,
    rows: data.rows,
    numeric: data.numeric,
    w,
    h,
  })

  s.addElements([el], { label: 'Paste data' })
  return el
}

/* --------------------------------- text --------------------------------- */

/**
 * Loose text becomes a note while it reads like one; past that it is a
 * passage, and a text block sets it properly instead of cramming it into a
 * square of paper.
 */
export function placeTextContent(text: string, at: At): CanvasElement | null {
  const s = useStore.getState()
  if (!s.canEdit()) return null
  const body = text.replace(/\r\n/g, '\n').trim()
  if (!body) return null

  if (body.length <= NOTE_LIMIT && body.split('\n').length <= 6) {
    const spot = at ?? findFreeSpot(200, 200)
    const el = makeSticky(spot.x - 100, spot.y - 100, s.me.id, body)
    s.addElements([el], { label: 'Paste note' })
    return el
  }

  const w = 460
  // Roughly 52 characters to the line at the default size, plus the newlines
  // the writer put in themselves.
  const lines = body.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 52)), 0)
  const h = Math.min(1200, Math.max(60, lines * 30 + 18))
  const spot = at ?? findFreeSpot(w, h)
  const el = { ...makeText(spot.x - w / 2, spot.y - h / 2, s.me.id, body), w, h }
  s.addElements([el], { label: 'Paste text' })
  return el
}

/* ---------------------------- one from the other ------------------------ */

/** Room to the right of a block, at the same top edge. */
const beside = (el: CanvasElement) => ({ x: el.x + el.w + 40, y: el.y })

/**
 * The chart a table is asking to be. Null when the table holds no numbers —
 * the caller offers the action greyed out rather than making an empty chart.
 */
export function placeChartFromTable(el: TableElement): ChartElement | null {
  const s = useStore.getState()
  if (!s.canEdit()) return null
  const data = chartFromTable(el)
  if (!data) return null

  const w = 480
  const h = 330
  const spot = beside(el)
  const chart = makeChart(spot.x, spot.y, s.me.id, {
    ...data,
    w,
    h,
    // A chart made from a hand-drawn table is drawn in the same hand.
    sketch: el.sketch !== false,
    roughness: el.roughness ?? 1,
  })

  s.addElements([chart], { label: 'Chart the table' })
  return chart
}

/** The readings behind a chart, as a table beside it. */
export function placeTableFromChart(el: ChartElement): TableElement | null {
  const s = useStore.getState()
  if (!s.canEdit()) return null
  const data = tableFromChart(el)

  const { w, h } = tableSize(data)
  const spot = beside(el)
  const table = makeTable(spot.x, spot.y, s.me.id, {
    ...data,
    w,
    h,
    sketch: el.sketch !== false,
    roughness: el.roughness ?? 1,
  })

  s.addElements([table], { label: 'Table the chart' })
  return table
}
