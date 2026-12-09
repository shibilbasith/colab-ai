/* ------------------------------------------------------------------ *
 * Between a table and a chart.
 *
 * The two blocks hold the same readings in different clothes — a table is
 * columns of cells, a chart is labels and series — so each can be built
 * from the other, and both directions live here so they cannot drift.
 *
 * Going to a chart is the direction with judgement in it: which column
 * names the points, which columns are the readings, and what kind of chart
 * that shape of data wants. Coming back is arithmetic.
 *
 * Both return the data half of a block. The caller adds the geometry.
 * ------------------------------------------------------------------ */

import { parseNumber } from './csv'
import { squareRows, type Cell } from './table'
import type { ChartElement, ChartKind, Series, TableElement } from '../types'

/** Labels that read as a run of time, which wants a line rather than bars. */
const MONTHS =
  /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?$|^(q[1-4])$|^(19|20)\d{2}$|^\d{4}-\d{1,2}/i

/** Past this many points bars stop being readable, whatever the labels say. */
const CROWDED = 12

export interface ChartFromTable {
  title: string
  chart: ChartKind
  labels: string[]
  series: Series[]
  xTitle: string
  yTitle: string
}

/**
 * Read a table as a chart, or return null when there is nothing to plot —
 * no numeric column means no readings, and a chart of a text column would
 * be a chart of zeroes.
 */
export function chartFromTable(el: TableElement): ChartFromTable | null {
  const rows = squareRows(el.rows, el.columns.length).filter((row) =>
    row.some((cell) => String(cell).trim() !== ''),
  )
  if (!rows.length) return null

  const numeric = el.numeric.filter((c) => c >= 0 && c < el.columns.length)
  if (!numeric.length) return null

  // The points are named by the first column that is not a reading; a table
  // that is numbers all the way across gets counted rows instead.
  const labelColumn = el.columns.findIndex((_, c) => !numeric.includes(c))
  const labels =
    labelColumn === -1
      ? rows.map((_, i) => String(i + 1))
      : rows.map((row, i) => String(row[labelColumn] ?? '').trim() || String(i + 1))

  const series: Series[] = numeric.map((c) => ({
    name: el.columns[c] || `Series ${c + 1}`,
    data: rows.map((row) => toNumber(row[c])),
  }))

  return {
    title: el.title && el.title !== 'Table' ? el.title : 'Chart',
    chart: pickKind(labels, series),
    labels,
    series,
    xTitle: labelColumn === -1 ? '' : el.columns[labelColumn],
    // One reading per point has a name for the axis; several do not — the
    // legend already says which is which.
    yTitle: series.length === 1 ? series[0].name : '',
  }
}

/**
 * The chart this data asks for. Time along the bottom wants a line, a short
 * list of categories wants bars, and anything crowded wants a line whatever
 * its labels look like — twenty bars is a fence, not a chart.
 */
function pickKind(labels: string[], series: Series[]): ChartKind {
  const timely = labels.filter((l) => MONTHS.test(l.trim())).length >= Math.ceil(labels.length * 0.6)
  if (labels.length > CROWDED) return 'line'
  if (timely && labels.length >= 3) return series.length > 1 ? 'line' : 'area'
  return 'bar'
}

export interface TableFromChart {
  title: string
  columns: string[]
  rows: Cell[][]
  numeric: number[]
}

/** The readings behind a chart, laid out as the grid they came from. */
export function tableFromChart(el: ChartElement): TableFromChart {
  const columns = [el.xTitle?.trim() || 'Point', ...el.series.map((s, i) => s.name || `Series ${i + 1}`)]

  const rows: Cell[][] = el.labels.map((label, i) => [
    label,
    ...el.series.map((s) => s.data[i] ?? 0),
  ])

  return {
    title: el.title && el.title !== 'Chart' ? el.title : 'Table',
    columns,
    rows,
    numeric: el.series.map((_, i) => i + 1),
  }
}

/** Cells arrive as numbers when the column is numeric and as text when it is not. */
function toNumber(cell: Cell): number {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : 0
  return parseNumber(String(cell)) ?? 0
}
