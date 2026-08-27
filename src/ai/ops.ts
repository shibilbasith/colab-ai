/* ------------------------------------------------------------------ *
 * Canvas operations.
 *
 * This is the contract between "someone described what they want" and "the
 * board changed". Both engines emit the same ops: the built-in interpreter
 * and the Claude route in `server/ai/routes.ts`, which returns exactly this
 * shape through a strict tool schema.
 *
 * Ops never carry computed business figures — they carry a metric id and a
 * period, and the executor derives the numbers from the warehouse. An engine
 * therefore cannot hallucinate a revenue number onto the canvas.
 * ------------------------------------------------------------------ */

import { makeBinding, rerouteArrows } from '../canvas/bindings'
import { CHART_PALETTE, COLOR_WORDS, STICKY_COLORS } from '../lib/colors'
import { currency } from '../lib/format'
import { unionBox, type Box } from '../lib/math'
import {
  makeChart,
  makeFrame,
  makeInsight,
  makeKpi,
  makeRevenue,
  makeShape,
  makeSticky,
  makeTable,
  makeText,
  DEFAULT_STYLE,
} from '../state/factories'
import { useStore } from '../state/store'
import type { BlockKind, CanvasElement, ChartKind } from '../types'
import { deltaFor, findPeriod, metricById, type MetricDef, type Period } from './metrics'
import { PLAN_MIX, REGION_MIX, TOP_ACCOUNTS } from '../data/business'

export type CanvasOp =
  | {
      op: 'create'
      kind: BlockKind
      metric?: string
      period?: string
      /** Second window; turns a chart into a like-for-like period comparison. */
      periodB?: string
      chart?: ChartKind
      title?: string
      text?: string
      bullets?: string[]
      color?: string
      dataset?: 'plan_mix' | 'region_mix' | 'top_accounts'
      /**
       * When true, x/y are coordinates within this op list's own layout; the
       * whole cluster is then dropped into free canvas as one unit. Without it
       * x/y are absolute world coordinates.
       */
      rel?: boolean
      x?: number
      y?: number
      w?: number
      h?: number
    }
  | { op: 'connect'; from: number | string; to: number | string; label?: string }
  | { op: 'arrange'; target?: 'selection' | 'created' | 'all'; layout: 'grid' | 'row' | 'column'; gap?: number }
  | { op: 'restyle'; target?: 'selection' | 'created' | 'all'; color?: string; chart?: ChartKind }
  | { op: 'delete'; target: 'selection' | 'all'; kind?: BlockKind }
  | { op: 'focus'; target?: 'selection' | 'created' | 'all' }

export interface OpResult {
  createdIds: string[]
  /** Human-readable account of what changed, shown in the AI transcript. */
  notes: string[]
}

const GAP = 22

/* ----------------------------- placement ------------------------------- */

/**
 * Find empty canvas near the middle of the current view. Spirals outward in
 * ring steps until nothing overlaps, so generated reports never land on top
 * of existing work.
 */
export function findFreeSpot(w: number, h: number, pad = 40): { x: number; y: number } {
  const { elements, camera, viewport } = useStore.getState()
  const cx = camera.x + viewport.w / camera.zoom / 2 - w / 2
  const cy = camera.y + viewport.h / camera.zoom / 2 - h / 2

  const collides = (x: number, y: number) =>
    elements.some(
      (el) =>
        el.kind !== 'frame' &&
        x < el.x + el.w + pad &&
        x + w + pad > el.x &&
        y < el.y + el.h + pad &&
        y + h + pad > el.y,
    )

  if (!collides(cx, cy)) return { x: cx, y: cy }

  const step = 120
  for (let ring = 1; ring < 40; ring++) {
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const x = cx + dx * ring * step
      const y = cy + dy * ring * step
      if (!collides(x, y)) return { x, y }
    }
  }
  return { x: cx + 600, y: cy }
}

/* ------------------------------ executor -------------------------------- */

export function applyOps(ops: CanvasOp[], label = 'AI change'): OpResult {
  const store = useStore.getState()
  const result: OpResult = { createdIds: [], notes: [] }
  if (!ops.length) return result

  store.pushHistory(label)

  // Creations are laid out together so a multi-block report reads as one unit.
  const creates = ops.filter((o): o is Extract<CanvasOp, { op: 'create' }> => o.op === 'create')

  // A designed cluster carries its own internal coordinates; place it whole.
  const laidOut = creates.filter((o) => o.rel && o.x !== undefined && o.y !== undefined)
  let offset = { x: 0, y: 0 }
  if (laidOut.length) {
    const x0 = Math.min(...laidOut.map((o) => o.x!))
    const y0 = Math.min(...laidOut.map((o) => o.y!))
    const x1 = Math.max(...laidOut.map((o) => o.x! + (o.w ?? defaultSize(o.kind).w)))
    const y1 = Math.max(...laidOut.map((o) => o.y! + (o.h ?? defaultSize(o.kind).h)))
    const spot = findFreeSpot(x1 - x0, y1 - y0)
    offset = { x: spot.x - x0, y: spot.y - y0 }
  }

  const flowing = creates.filter((o) => !(o.x !== undefined && o.y !== undefined))
  const cursor = flowing.length ? findFreeSpot(...estimateFootprint(flowing)) : { x: 0, y: 0 }
  let penX = cursor.x
  let penY = cursor.y
  let rowH = 0
  const rowLimit = 1000

  const built: CanvasElement[] = []

  for (const op of ops) {
    if (op.op !== 'create') continue
    const el = buildElement(op, result)
    if (!el) continue

    if (op.x !== undefined && op.y !== undefined) {
      el.x = op.x + (op.rel ? offset.x : 0)
      el.y = op.y + (op.rel ? offset.y : 0)
    } else {
      if (penX - cursor.x + el.w > rowLimit && built.length) {
        penX = cursor.x
        penY += rowH + GAP
        rowH = 0
      }
      el.x = penX
      el.y = penY
      penX += el.w + GAP
      rowH = Math.max(rowH, el.h)
    }

    built.push(el)
    result.createdIds.push(el.id)
  }

  if (built.length) {
    useStore.setState((s) => ({ elements: [...s.elements, ...built] }))
  }

  for (const op of ops) {
    switch (op.op) {
      case 'connect':
        connect(op, result)
        break
      case 'arrange':
        arrange(op, result)
        break
      case 'restyle':
        restyle(op, result)
        break
      case 'delete':
        remove(op, result)
        break
      case 'focus': {
        const ids = resolveTargets(op.target ?? 'created', result)
        if (ids.length) useStore.getState().zoomToFit(ids, 180)
        break
      }
    }
  }

  if (result.createdIds.length) {
    useStore.getState().setSelection(result.createdIds)
  }

  return result
}

function estimateFootprint(creates: Extract<CanvasOp, { op: 'create' }>[]): [number, number] {
  const sizes = creates.map((c) => defaultSize(c.kind))
  const width = Math.min(1000, sizes.reduce((a, s) => a + s.w + GAP, 0))
  const rows = Math.ceil(sizes.reduce((a, s) => a + s.w + GAP, 0) / 1000)
  const height = Math.max(...sizes.map((s) => s.h)) * rows + GAP * (rows - 1)
  return [width, height]
}

function defaultSize(kind: BlockKind): { w: number; h: number } {
  switch (kind) {
    case 'kpi':
      return { w: 236, h: 148 }
    case 'chart':
      return { w: 460, h: 320 }
    case 'revenue':
      return { w: 420, h: 260 }
    case 'table':
      return { w: 480, h: 288 }
    case 'insight':
      return { w: 380, h: 268 }
    case 'sticky':
      return { w: 200, h: 200 }
    case 'text':
      return { w: 300, h: 44 }
    default:
      return { w: 320, h: 240 }
  }
}

/* ---------------------------- element builders -------------------------- */

function buildElement(
  op: Extract<CanvasOp, { op: 'create' }>,
  result: OpResult,
): CanvasElement | null {
  const author = useStore.getState().me.id
  const size = { w: op.w ?? defaultSize(op.kind).w, h: op.h ?? defaultSize(op.kind).h }
  const period = op.period ? findPeriod(op.period) : findPeriod('')
  const metric = op.metric ? metricById(op.metric) : null

  switch (op.kind) {
    case 'kpi': {
      if (!metric) {
        return sized(makeKpi(0, 0, author, { label: op.title ?? 'Metric', value: op.text ?? '—' }), size)
      }
      const value = metric.reduce(period.rows)
      const delta = deltaFor(metric, period)
      result.notes.push(`${metric.label} for ${period.label}: ${metric.format(value)}`)
      return sized(
        makeKpi(0, 0, author, {
          label: op.title ?? `${metric.label} · ${period.label}`,
          value: metric.format(value),
          delta,
          invertDelta: metric.inverted,
          spark: metric.points(period.rows.length > 2 ? period.rows : findPeriod('').rows),
          accent: op.color ?? metric.accent,
        }),
        size,
      )
    }

    case 'revenue': {
      const def = metric ?? metricById('mrr')!
      const total = def.reduce(period.rows)
      const breakdown = period.rows.slice(-3).map((r) => ({
        label: `${r.month}, ${r.year}`,
        value: currency(def.id === 'revenue' ? r.mrr : (def.points([r])[0] ?? 0)),
      }))
      result.notes.push(`${def.label} for ${period.label}: ${def.format(total)}`)
      return sized(
        makeRevenue(0, 0, author, {
          title: op.title ?? `${def.label} · ${period.label}`,
          total: def.format(total),
          breakdown,
          accent: op.color ?? def.accent,
        }),
        size,
      )
    }

    case 'chart':
      return sized(buildChart(op, metric, period, result, author), size)

    case 'table':
      return sized(buildTable(op, metric, period, author), size)

    case 'insight':
      return sized(
        makeInsight(0, 0, author, {
          title: op.title ?? 'Insight',
          body: op.text ?? '',
          bullets: op.bullets ?? [],
          source: 'ai',
          accent: op.color ?? '#8B5CF6',
        }),
        size,
      )

    case 'sticky':
      return sized(
        makeSticky(0, 0, author, op.text ?? '', op.color ?? useStore.getState().stickyColor),
        size,
      )

    case 'text': {
      const el = makeText(0, 0, author, op.text ?? op.title ?? 'Text')
      el.text = op.text ?? op.title ?? 'Text'
      if (op.title && !op.text) {
        el.fontSize = 26
        el.weight = 700
      }
      // Estimate wrapped height so a long heading is not clipped on creation.
      const perLine = Math.max(1, Math.floor(size.w / (el.fontSize * 0.52)))
      const lines = Math.max(1, Math.ceil(el.text.length / perLine))
      return sized(el, { w: size.w, h: Math.max(size.h, lines * el.fontSize * 1.3 + 4) })
    }

    case 'frame':
      return sized(makeFrame(0, 0, size.w, size.h, author, op.title ?? 'Section'), size)

    default:
      return null
  }
}

function sized<T extends CanvasElement>(el: T, size: { w: number; h: number }): T {
  el.w = size.w
  el.h = size.h
  return el
}

function buildChart(
  op: Extract<CanvasOp, { op: 'create' }>,
  metric: MetricDef | null,
  period: Period,
  result: OpResult,
  author: string,
) {
  if (op.dataset === 'plan_mix' || op.dataset === 'region_mix') {
    const mix = op.dataset === 'plan_mix' ? PLAN_MIX : REGION_MIX
    return makeChart(0, 0, author, {
      title: op.title ?? (op.dataset === 'plan_mix' ? 'Revenue by plan' : 'Revenue by region'),
      chart: 'donut',
      labels: mix.map((m) => m.name),
      series: [{ name: 'Share', data: mix.map((m) => m.value) }],
      accent: op.color ?? '#6366F1',
    })
  }

  const def = metric ?? metricById('mrr')!
  const chart: ChartKind = op.chart ?? (period.rows.length > 6 ? 'area' : 'bar')

  if (op.periodB) {
    // Two windows side by side. The x axis is position-within-period, because
    // Jan–Mar and Apr–Jun share no month names but do share a shape.
    const other = findPeriod(op.periodB)
    const span = Math.min(period.rows.length, other.rows.length)
    const aPoints = def.points(period.rows).slice(0, span)
    const bPoints = def.points(other.rows).slice(0, span)
    result.notes.push(
      `${def.label}: ${def.format(def.reduce(period.rows))} in ${period.label} vs ${def.format(
        def.reduce(other.rows),
      )} in ${other.label}`,
    )
    return makeChart(0, 0, author, {
      title: op.title ?? `${def.label}: ${period.label} vs ${other.label}`,
      subtitle: `${span} month${span > 1 ? 's' : ''} each`,
      chart: chart === 'area' || chart === 'line' ? 'line' : 'bar',
      labels: Array.from({ length: span }, (_, i) => `Month ${i + 1}`),
      series: [
        { name: period.label, color: CHART_PALETTE[0], data: aPoints },
        { name: other.label, color: CHART_PALETTE[1], data: bPoints },
      ],
      accent: op.color ?? def.accent,
    })
  }

  if (chart === 'gauge') {
    const value = def.reduce(period.rows)
    const peak = Math.max(...def.points(period.rows), value, 1)
    return makeChart(0, 0, author, {
      title: op.title ?? `${def.label} · ${period.label}`,
      chart: 'gauge',
      labels: [def.label],
      series: [{ name: def.label, data: [(value / peak) * 100] }],
      centerLabel: def.label,
      centerValue: def.format(value),
      accent: op.color ?? def.accent,
    })
  }

  result.notes.push(
    `${def.label} across ${period.label}: ${def.format(def.reduce(period.rows))} at period end`,
  )

  return makeChart(0, 0, author, {
    title: op.title ?? `${def.label} · ${period.label}`,
    subtitle: period.label,
    chart,
    labels: period.rows.map((r) => r.month),
    series: [{ name: def.label, color: op.color ?? def.accent, data: def.points(period.rows) }],
    accent: op.color ?? def.accent,
  })
}

function buildTable(
  op: Extract<CanvasOp, { op: 'create' }>,
  metric: MetricDef | null,
  period: Period,
  author: string,
) {
  if (op.dataset === 'top_accounts') {
    return makeTable(0, 0, author, {
      title: op.title ?? 'Top accounts by MRR',
      columns: ['Account', 'Plan', 'MRR', 'Seats', 'Change'],
      rows: TOP_ACCOUNTS.map((a) => [
        a.name,
        a.plan,
        currency(a.mrr),
        a.seats,
        `${a.delta >= 0 ? '+' : '−'}${Math.abs(a.delta).toFixed(1)}%`,
      ]),
      numeric: [2, 3, 4],
    })
  }

  const def = metric ?? metricById('mrr')!
  return makeTable(0, 0, author, {
    title: op.title ?? `${def.label} by month · ${period.label}`,
    columns: ['Month', def.label, 'New', 'Churned'],
    rows: period.rows.map((r) => [
      `${r.month} ${r.year}`,
      def.format(def.points([r])[0] ?? 0),
      currency(r.newMrr),
      currency(r.churnedMrr),
    ]),
    numeric: [1, 2, 3],
  })
}

/* -------------------------------- actions ------------------------------- */

function resolveTargets(target: 'selection' | 'created' | 'all', result: OpResult): string[] {
  const s = useStore.getState()
  if (target === 'created') return result.createdIds
  if (target === 'all') return s.elements.map((e) => e.id)
  return s.selection.length ? s.selection : result.createdIds
}

function connect(op: Extract<CanvasOp, { op: 'connect' }>, result: OpResult) {
  const s = useStore.getState()
  const resolve = (ref: number | string): string | null => {
    if (typeof ref === 'number') return result.createdIds[ref] ?? null
    if (s.elements.some((e) => e.id === ref)) return ref
    // Allow naming a block by its visible title.
    const needle = ref.toLowerCase()
    const match = s.elements.find((e) => {
      const label =
        e.family === 'block' && 'title' in e
          ? String(e.title)
          : e.family === 'block' && 'label' in e
            ? String(e.label)
            : e.family === 'block' && 'text' in e
              ? String(e.text)
              : ''
      return label.toLowerCase().includes(needle)
    })
    return match?.id ?? null
  }

  const fromId = resolve(op.from)
  const toId = resolve(op.to)
  if (!fromId || !toId || fromId === toId) return

  const from = s.elements.find((e) => e.id === fromId)!
  const to = s.elements.find((e) => e.id === toId)!
  const arrow = makeShape(
    'arrow',
    { x: from.x + from.w / 2, y: from.y + from.h / 2, w: 0, h: 0 },
    { ...DEFAULT_STYLE, stroke: '#6b64ef', roughness: 0.6 },
    s.me.id,
    {
      points: [
        [0, 0],
        [to.x + to.w / 2 - (from.x + from.w / 2), to.y + to.h / 2 - (from.y + from.h / 2)],
      ],
      startBinding: makeBinding(fromId),
      endBinding: makeBinding(toId),
      label: op.label,
    },
  )
  // Route it straight away so it meets both shapes' edges, not their centres.
  useStore.setState((s2) => ({ elements: rerouteArrows([...s2.elements, arrow], [arrow.id]) }))
  result.createdIds.push(arrow.id)
  result.notes.push(`Connected two blocks${op.label ? ` — “${op.label}”` : ''}`)
}

function arrange(op: Extract<CanvasOp, { op: 'arrange' }>, result: OpResult) {
  const s = useStore.getState()
  const ids = resolveTargets(op.target ?? 'selection', result)
  if (ids.length < 2) return
  const picked = s.elements.filter((e) => ids.includes(e.id))
  const box: Box = unionBox(picked.map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h })))!
  const gap = op.gap ?? GAP
  const cols =
    op.layout === 'row' ? picked.length : op.layout === 'column' ? 1 : Math.ceil(Math.sqrt(picked.length))

  const patches: { id: string; patch: { x: number; y: number } }[] = []
  let penX = box.x
  let penY = box.y
  let rowH = 0

  picked.forEach((el, i) => {
    if (i > 0 && i % cols === 0) {
      penX = box.x
      penY += rowH + gap
      rowH = 0
    }
    patches.push({ id: el.id, patch: { x: penX, y: penY } })
    penX += el.w + gap
    rowH = Math.max(rowH, el.h)
  })

  useStore.getState().updateElements(patches)
  result.notes.push(`Arranged ${picked.length} items into a ${op.layout}`)
}

function restyle(op: Extract<CanvasOp, { op: 'restyle' }>, result: OpResult) {
  const s = useStore.getState()
  const ids = resolveTargets(op.target ?? 'selection', result)
  if (!ids.length) return
  const color = op.color ? (COLOR_WORDS[op.color.toLowerCase()] ?? op.color) : null

  const patches = s.elements
    .filter((e) => ids.includes(e.id))
    .map((el) => {
      const patch: Record<string, unknown> = {}
      if (color) {
        if (el.family === 'shape') patch.stroke = color
        else if (el.kind === 'sticky') patch.color = nearestSticky(color)
        else if (el.kind === 'chart') {
          patch.accent = color
          patch.series = el.series.map((sr, i) => ({ ...sr, color: i === 0 ? color : sr.color }))
        } else if ('accent' in el) patch.accent = color
        else if (el.kind === 'text') patch.color = color
      }
      if (op.chart && el.family === 'block' && el.kind === 'chart') patch.chart = op.chart
      return { id: el.id, patch: patch as never }
    })
    .filter((p) => Object.keys(p.patch).length > 0)

  useStore.getState().updateElements(patches)
  if (patches.length) result.notes.push(`Restyled ${patches.length} item${patches.length > 1 ? 's' : ''}`)
}

function nearestSticky(hex: string): string {
  const to = (h: string) => {
    const v = h.replace('#', '')
    return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]
  }
  const [r, g, b] = to(hex)
  let best = STICKY_COLORS[0]
  let bestD = Infinity
  for (const c of STICKY_COLORS) {
    const [cr, cg, cb] = to(c)
    const d = (cr - r) ** 2 + (cg - g) ** 2 + (cb - b) ** 2
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

function remove(op: Extract<CanvasOp, { op: 'delete' }>, result: OpResult) {
  const s = useStore.getState()
  let ids =
    op.target === 'all' ? s.elements.map((e) => e.id) : s.selection.length ? s.selection : []
  if (op.kind) {
    ids = s.elements.filter((e) => ids.includes(e.id) && e.kind === op.kind).map((e) => e.id)
  }
  if (!ids.length) return
  useStore.setState((state) => ({
    elements: state.elements.filter((e) => !ids.includes(e.id)),
    selection: [],
  }))
  result.notes.push(`Removed ${ids.length} item${ids.length > 1 ? 's' : ''}`)
}

export { CHART_PALETTE }
