/* ------------------------------------------------------------------ *
 * The starter board.
 *
 * A worked example of what the workspace is for: a structured Q1 report,
 * the messy thinking around it, and hand-drawn marks tying the two together.
 * Every figure is computed from the warehouse, not typed in.
 * ------------------------------------------------------------------ */

import { refreshBindings } from '../canvas/bindings'
import { latest, MONTHS } from '../data/business'
import { ACCENTS, STICKY_COLORS } from '../lib/colors'
import { currency } from '../lib/format'
import { uid } from '../lib/id'
import type { CanvasElement, CommentThread, Vec2 } from '../types'
import { deltaFor, findPeriod, metricById } from '../ai/metrics'
import {
  DEFAULT_STYLE,
  makeChart,
  makeFrame,
  makeInsight,
  makeKpi,
  makeRevenue,
  makeShape,
  makeSticky,
  makeText,
} from './factories'

const AUTHOR = 'seed'

export function buildSeedBoard(): { elements: CanvasElement[]; comments: CommentThread[] } {
  const year = latest().year
  const period = findPeriod(`Q1 ${year}`)
  const rows = period.rows.length ? period.rows : MONTHS.slice(-3)

  const mrr = metricById('mrr')!
  const users = metricById('active_users')!
  const newMrr = metricById('new_mrr')!
  const nrr = metricById('nrr')!
  const churn = metricById('churn_rate')!

  const els: CanvasElement[] = []
  const push = <T extends CanvasElement>(el: T, box: { x: number; y: number; w: number; h: number }): T => {
    Object.assign(el, box)
    els.push(el)
    return el
  }

  /* ------------------------------ heading ----------------------------- */

  const heading = push(makeText(0, 0, AUTHOR), { x: 8, y: -104, w: 620, h: 40 })
  heading.text = `MRR ${period.label} — analyses and branches`
  heading.fontSize = 27
  heading.weight = 700

  /* ------------------------- structured report ------------------------ */

  push(makeFrame(0, 0, 0, 0, AUTHOR, `Q1 ${year} review`), { x: 0, y: 0, w: 900, h: 574 })

  // A gauge needs a limit to be meaningful — here, the quarter's user target.
  const USER_TARGET = 14000
  const activeUsers = users.reduce(rows)
  push(
    makeChart(0, 0, AUTHOR, {
      title: `Active users for ${period.label}`,
      subtitle: `of ${users.format(USER_TARGET)} target`,
      chart: 'gauge',
      labels: ['Active users'],
      series: [{ name: 'Active users', data: [(activeUsers / USER_TARGET) * 100] }],
      centerLabel: 'Active users',
      centerValue: users.format(activeUsers),
      accent: ACCENTS.blue,
    }),
    { x: 24, y: 24, w: 300, h: 250 },
  )

  const kpiSpecs = [
    { def: mrr, accent: ACCENTS.indigo },
    { def: newMrr, accent: ACCENTS.emerald },
    { def: nrr, accent: ACCENTS.sky },
    { def: churn, accent: ACCENTS.rose },
  ]

  const kpiCards = kpiSpecs.map((spec, i) =>
    push(
      makeKpi(0, 0, AUTHOR, {
        label: spec.def.label,
        value: spec.def.format(spec.def.reduce(rows)),
        delta: deltaFor(spec.def, period),
        invertDelta: spec.def.inverted,
        spark: spec.def.points(MONTHS.slice(-8)),
        accent: spec.accent,
      }),
      { x: 348 + (i % 2) * 252, y: 24 + Math.floor(i / 2) * 132, w: 236, h: 118 },
    ),
  )

  const revenue = push(
    makeRevenue(0, 0, AUTHOR, {
      title: `Total revenue for ${period.label}`,
      total: currency(rows.reduce((a, r) => a + r.mrr, 0), { cents: true }),
      breakdown: rows.slice(-3).map((r) => ({ label: `${r.month}, ${r.year}`, value: currency(r.mrr) })),
      accent: ACCENTS.indigo,
    }),
    { x: 24, y: 300, w: 420, h: 250 },
  )

  push(
    makeChart(0, 0, AUTHOR, {
      title: 'MRR trajectory',
      subtitle: 'Last 12 months',
      chart: 'area',
      labels: MONTHS.slice(-12).map((r) => r.month),
      series: [{ name: 'MRR', color: ACCENTS.indigo, data: MONTHS.slice(-12).map((r) => r.mrr) }],
      accent: ACCENTS.indigo,
    }),
    { x: 460, y: 300, w: 416, h: 250 },
  )

  /* --------------------------- freeform side -------------------------- */

  const notesHeading = push(makeText(0, 0, AUTHOR), { x: 980, y: -8, w: 320, h: 32 })
  notesHeading.text = 'Open questions'
  notesHeading.fontSize = 20
  notesHeading.weight = 600
  notesHeading.handwritten = true

  const stickyTexts = [
    'Enterprise expansion is carrying growth — is that repeatable?',
    'Churn spiked in Dec. Seasonal, or a pricing problem?',
    'Ask finance to confirm the Q1 close before we present this.',
  ]

  const stickies = stickyTexts.map((text, i) =>
    push(makeSticky(0, 0, AUTHOR, text, STICKY_COLORS[i]), {
      x: 980 + (i % 2) * 210,
      y: 40 + Math.floor(i / 2) * 210,
      w: 190,
      h: 190,
    }),
  )

  push(
    makeInsight(0, 0, AUTHOR, {
      title: 'Where the growth came from',
      body: `${period.label} closed at ${mrr.format(mrr.reduce(rows))} MRR.`,
      bullets: [
        `New business added ${newMrr.format(newMrr.reduce(rows))} across the quarter`,
        `Net revenue retention held at ${nrr.format(nrr.reduce(rows))}`,
        `Gross churn is ${churn.format(churn.reduce(rows))} — the number to watch`,
      ],
      source: 'ai',
      accent: ACCENTS.violet,
    }),
    { x: 980, y: 460, w: 400, h: 214 },
  )

  /* ------------------------------ ink marks --------------------------- */

  // A hand-drawn underline beneath the title.
  els.push(
    makeShape(
      'draw',
      { x: 10, y: -62, w: 0, h: 0 },
      { ...DEFAULT_STYLE, stroke: ACCENTS.indigo, strokeWidth: 3 },
      AUTHOR,
      squiggle(470, 7, 26),
    ),
  )

  // A loose circle around the churn KPI — the "look at this" mark.
  els.push(
    makeShape(
      'ellipse',
      { x: 588, y: 146, w: 258, h: 138 },
      { ...DEFAULT_STYLE, stroke: ACCENTS.rose, strokeWidth: 2, roughness: 2, fill: 'transparent' },
      AUTHOR,
    ),
  )

  // An arrow gluing the report to the question it raises.
  els.push(
    makeShape(
      'arrow',
      { x: 0, y: 0, w: 0, h: 0 },
      { ...DEFAULT_STYLE, stroke: '#33383f', strokeWidth: 2, roughness: 1 },
      AUTHOR,
      {
        points: [
          [0, 0],
          [120, -60],
        ],
        startBinding: { elementId: kpiCards[1].id, gap: 12 },
        endBinding: { elementId: stickies[0].id, gap: 12 },
        label: 'explain this',
      },
    ),
  )

  els.push(
    makeShape(
      'arrow',
      { x: 0, y: 0, w: 0, h: 0 },
      { ...DEFAULT_STYLE, stroke: ACCENTS.rose, strokeWidth: 2, roughness: 1 },
      AUTHOR,
      {
        points: [
          [0, 0],
          [90, 90],
        ],
        startBinding: { elementId: stickies[1].id, gap: 12 },
        endBinding: { elementId: kpiCards[3].id, gap: 12 },
      },
    ),
  )

  /* ------------------------------ discussion -------------------------- */

  const comments: CommentThread[] = [
    {
      id: uid('thread'),
      elementId: revenue.id,
      x: revenue.x + revenue.w,
      y: revenue.y,
      resolved: false,
      createdAt: Date.now() - 1000 * 60 * 42,
      replies: [
        {
          id: uid('reply'),
          authorId: 'demo_0',
          authorName: 'Maya Chen',
          body: 'Is this gross or net of the refunds we processed in March?',
          at: Date.now() - 1000 * 60 * 42,
        },
        {
          id: uid('reply'),
          authorId: 'demo_1',
          authorName: 'Diego Alvarez',
          body: 'Gross. Net lands about 1.8% lower — I can add a second card if that is the number we present.',
          at: Date.now() - 1000 * 60 * 18,
        },
      ],
    },
  ]

  return { elements: refreshBindings(els), comments }
}

/** A gently wavy pen stroke, used for the hand-drawn underline. */
function squiggle(length: number, amplitude: number, steps: number) {
  const points: Vec2[] = []
  const pressures: number[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    points.push([t * length, Math.sin(t * Math.PI * 2.2) * amplitude * (1 - t * 0.35)])
    // Ease pressure in and out so the stroke tapers like real ink.
    pressures.push(0.45 + Math.sin(t * Math.PI) * 0.45)
  }
  return { points, pressures, w: length, h: amplitude * 2 }
}
