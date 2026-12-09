/* A scratch page for the two new paths: reading a spreadsheet, and drawing
   the board into a PNG. Not part of the app — open /dev-export.html. */

import { createRoot } from 'react-dom/client'
import './styles.css'
import { looksTabular, parseNumber, tableFromText } from './lib/csv'
import { renderPng } from './lib/export'
import { chartFromTable, tableFromChart } from './lib/tablechart'
import { DEFAULT_STYLE, makeChart, makeFrame, makeShape, makeSticky, makeTable } from './state/factories'
import { useStore } from './state/store'
import type { CanvasElement, ChartElement, TableElement } from './types'

const checks: { name: string; ok: boolean; detail: string }[] = []
const check = (name: string, ok: boolean, detail = '') => checks.push({ name, ok, detail })

/* ------------------------------ reading ------------------------------- */

const CSV = `Month,Revenue,New customers
Jan,"$12,400",18
Feb,"$14,900",22
Mar,"$18,250",31
Apr,"$17,010",27
May,"$21,880",44
Jun,"$24,120",51`

const TSV = 'Region\tQ1\tQ2\nEMEA\t120\t180\nAMER\t340\t410'

check('prose is not a table', !looksTabular('Hello there, this is a sentence with commas, obviously.'))
check('csv is a table', looksTabular(CSV))
check('tsv is a table', looksTabular(TSV))
check('money parses', parseNumber('$12,400') === 12400, String(parseNumber('$12,400')))
check('parens are negative', parseNumber('(1,250)') === -1250, String(parseNumber('(1,250)')))
check('percent parses', parseNumber('45%') === 45)
check('words do not parse', parseNumber('n/a') === null)

const data = tableFromText(CSV)!
check('header became columns', data.columns.join('|') === 'Month|Revenue|New customers', data.columns.join('|'))
check('six rows kept', data.rows.length === 6, String(data.rows.length))
check('numeric columns found', data.numeric.join(',') === '1,2', data.numeric.join(','))
check('currency became a number', data.rows[0][1] === 12400, String(data.rows[0][1]))

const tsv = tableFromText(TSV)!
check('tabs win over commas', tsv.columns.length === 3, tsv.columns.join('|'))

/* --------------------------- table <-> chart --------------------------- */

const source = makeTable(80, 640, 'me', {
  title: 'Revenue by month',
  columns: data.columns,
  rows: data.rows,
  numeric: data.numeric,
}) as TableElement

const derived = chartFromTable(source)!
check('chart labels come from the text column', derived.labels.join(',') === 'Jan,Feb,Mar,Apr,May,Jun', derived.labels.join(','))
check('a series per numeric column', derived.series.length === 2, String(derived.series.length))
check('months read as a run of time', derived.chart === 'line' || derived.chart === 'area', derived.chart)
check('readings survived', derived.series[0].data[5] === 24120, String(derived.series[0].data[5]))
check('empty table charts nothing', chartFromTable({ ...source, numeric: [] } as TableElement) === null)

const chart = makeChart(660, 640, 'me', derived) as ChartElement
const back = tableFromChart(chart)
check('round trip keeps the readings', String(back.rows[5][1]) === '24120', String(back.rows[5][1]))
check('round trip marks the numbers', back.numeric.join(',') === '1,2', back.numeric.join(','))

/* ------------------------------ the board ------------------------------ */

const frame = makeFrame(40, 40, 1180, 560, 'me', 'Quarterly review')

const elements: CanvasElement[] = [
  frame,
  makeShape('rect', { x: 90, y: 120, w: 220, h: 140 }, { ...DEFAULT_STYLE, fill: '#ffec99', fillStyle: 'hachure' }, 'me'),
  makeShape(
    'arrow',
    { x: 320, y: 190, w: 120, h: 0 },
    DEFAULT_STYLE,
    'me',
    { points: [[0, 0], [120, 0]] },
  ),
  makeSticky(90, 300, 'me', 'Pasted from the finance sheet →', '#ffd8a8'),
  makeChart(460, 100, 'me', { ...derived, w: 480, h: 330 }),
  makeTable(80, 640, 'me', { title: 'Revenue by month', columns: data.columns, rows: data.rows, numeric: data.numeric }),
  makeShape(
    'draw',
    { x: 980, y: 120, w: 160, h: 120 },
    { ...DEFAULT_STYLE, stroke: '#e03131', strokeWidth: 3 },
    'me',
    { points: [[0, 0], [40, 60], [90, 20], [160, 120]] },
  ),
]

useStore.setState({ elements, selection: [], boardName: 'Harness' })

/* ------------------------------- render -------------------------------- */

const root = document.getElementById('root')!
createRoot(root).render(
  <div style={{ padding: 24, fontFamily: 'var(--font-sans)' }}>
    <h1 style={{ fontSize: 15, fontWeight: 700 }}>export harness</h1>
    <ul id="checks" style={{ fontSize: 12.5, lineHeight: 1.8, listStyle: 'none', padding: 0 }}>
      {checks.map((c) => (
        <li key={c.name} style={{ color: c.ok ? '#2f9e44' : '#e03131' }}>
          {c.ok ? '✓' : '✗'} {c.name} {c.detail && <em style={{ opacity: 0.6 }}>({c.detail})</em>}
        </li>
      ))}
    </ul>
    <div id="shots" style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }} />
  </div>,
)

declare global {
  interface Window {
    harness?: { failed: string[]; exports: { name: string; size: string }[]; error?: string }
  }
}

window.harness = { failed: checks.filter((c) => !c.ok).map((c) => `${c.name} ${c.detail}`), exports: [] }

async function shoot(name: string, request: Parameters<typeof renderPng>[0]) {
  const result = await renderPng(request)
  const url = URL.createObjectURL(result.blob)
  const shots = document.getElementById('shots')!
  const box = document.createElement('figure')
  box.style.cssText = 'margin:0;border:1px solid #ddd;padding:8px;background:#fff'
  box.innerHTML = `<figcaption style="font:600 11px sans-serif">${name} — ${result.width}×${result.height} — ${Math.round(
    result.blob.size / 1024,
  )}kB</figcaption>`
  const img = document.createElement('img')
  img.src = url
  img.style.cssText = 'max-width:560px;height:auto;display:block'
  img.setAttribute('data-shot', name)
  box.appendChild(img)
  shots.appendChild(box)
  window.harness!.exports.push({ name, size: `${result.width}x${result.height}` })
}

async function run() {
  try {
    await shoot('board', { ids: null, scale: 2, background: true })
    await shoot('transparent', { ids: null, scale: 1, background: false })
    document.documentElement.setAttribute('data-theme', 'dark')
    useStore.setState({ theme: 'dark', resolvedTheme: 'dark' })
    await shoot('dark', { ids: null, scale: 1, background: true })
    document.documentElement.setAttribute('data-theme', 'light')
    useStore.setState({ theme: 'light', resolvedTheme: 'light' })

    await shoot('frame', {
      ids: elements.filter((el) => el.id !== frame.id).map((el) => el.id),
      bounds: { x: frame.x, y: frame.y, w: frame.w, h: frame.h },
      scale: 1,
      background: true,
    })
  } catch (error) {
    window.harness!.error = error instanceof Error ? error.message : String(error)
  }
  document.body.setAttribute('data-done', 'true')
}

void run()
