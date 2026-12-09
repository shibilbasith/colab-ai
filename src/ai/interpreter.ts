/* ------------------------------------------------------------------ *
 * The built-in command interpreter.
 *
 * This is what runs when no ANTHROPIC_API_KEY is configured. It is a real
 * intent parser, not a stub: it resolves metrics and periods against the
 * warehouse and emits the same `CanvasOp[]` the Claude route returns, so
 * both engines drive the canvas through one code path.
 * ------------------------------------------------------------------ */

import { COLOR_WORDS } from '../lib/colors'
import { currency, signedPercent } from '../lib/format'
import { useStore } from '../state/store'
import type { CanvasElement, ChartKind } from '../types'
import { findComparison, findMetric, findPeriod, METRICS, metricById, deltaFor } from './metrics'
import type { CanvasOp } from './ops'

export interface Interpretation {
  ops: CanvasOp[]
  reply: string
}

const CHART_WORDS: [RegExp, ChartKind][] = [
  [/\b(radar|spider|web chart)\b/, 'radar'],
  [/\b(funnel|conversion|stages)\b/, 'funnel'],
  [/\b(scatter|dot plot|points only)\b/, 'scatter'],
  [/\b(horizontal|sideways|ranked|leaderboard)\b/, 'hbar'],
  [/\b(pie)\b/, 'pie'],
  [/\b(donut|doughnut|breakdown|split|mix|share)\b/, 'donut'],
  [/\b(gauge|dial|ring|progress|percentage of)\b/, 'gauge'],
  [/\b(area)\b/, 'area'],
  [/\b(line|trend|over time|trajectory)\b/, 'line'],
  [/\b(stacked)\b/, 'stacked'],
  [/\b(bar|column|compare|comparison|versus|vs\.?)\b/, 'bar'],
]

export function interpret(input: string): Interpretation {
  const text = input.trim()
  const t = text.toLowerCase()
  const s = useStore.getState()

  if (!t) return { ops: [], reply: 'Tell me what to build and I will put it on the canvas.' }

  /* ------------------------------ delete ------------------------------- */

  if (/^(delete|remove|clear|get rid of)\b/.test(t)) {
    if (/\ball\b|\beverything\b|\bcanvas\b|\bboard\b/.test(t)) {
      const kind = /sticky|note/.test(t) ? 'sticky' : /chart/.test(t) ? 'chart' : undefined
      return {
        ops: [{ op: 'delete', target: 'all', ...(kind ? { kind } : {}) }],
        reply: kind ? `Removed every ${kind} block.` : 'Cleared the canvas.',
      }
    }
    if (!s.selection.length) {
      return { ops: [], reply: 'Select what you want removed first, or say “delete all sticky notes”.' }
    }
    return { ops: [{ op: 'delete', target: 'selection' }], reply: 'Deleted the selection.' }
  }

  /* ----------------------------- summarise ----------------------------- */

  if (/\b(summari[sz]\w*|summary|takeaway|recap|what.*(this|the) (canvas|board)|key points)/.test(t)) {
    return summarise(text)
  }

  /* ------------------------------ organise ----------------------------- */

  if (/\b(organi[sz]\w*|arrang\w*|tidy|clean up|line up|group\w*|lay ?out|align)\b/.test(t)) {
    const layout = /\bcolumn|vertical|stack\b/.test(t)
      ? 'column'
      : /\brow|horizontal\b/.test(t)
        ? 'row'
        : 'grid'
    const target = s.selection.length ? 'selection' : 'all'
    if (target === 'all' && s.elements.length > 40) {
      return { ops: [], reply: 'Select the items you want arranged — that is a lot to move at once.' }
    }
    return {
      ops: [{ op: 'arrange', target, layout }, { op: 'focus', target }],
      reply: `Arranged ${target === 'selection' ? 'the selection' : 'the canvas'} into a ${layout}.`,
    }
  }

  /* ------------------------------ connect ------------------------------ */

  const connectMatch = /\bconnect\s+(.+?)\s+(?:to|and|with|→|->)\s+(.+?)(?:\s+with\s+(?:the\s+)?label\s+(.+))?$/i.exec(text)
  if (connectMatch) {
    return {
      ops: [{ op: 'connect', from: connectMatch[1].trim(), to: connectMatch[2].trim(), label: connectMatch[3]?.trim() }],
      reply: `Drew an arrow from “${connectMatch[1].trim()}” to “${connectMatch[2].trim()}”.`,
    }
  }
  if (/\bconnect\b/.test(t) && s.selection.length === 2) {
    return {
      ops: [{ op: 'connect', from: s.selection[0], to: s.selection[1] }],
      reply: 'Connected the two selected blocks.',
    }
  }

  /* ------------------------------ restyle ------------------------------ */

  const colorWord = Object.keys(COLOR_WORDS).find((c) => new RegExp(`\\b${c}\\b`).test(t))
  if (colorWord && /\b(make|colou?r|turn|paint|change|set)\b/.test(t) && !/\bchart|graph|report\b/.test(t)) {
    if (!s.selection.length) return { ops: [], reply: 'Select something first, then tell me what colour to make it.' }
    return { ops: [{ op: 'restyle', target: 'selection', color: colorWord }], reply: `Recoloured the selection ${colorWord}.` }
  }

  const chartSwitch = CHART_WORDS.find(([re]) => re.test(t))
  if (chartSwitch && /\b(change|switch|make|turn|convert)\b.*\b(chart|graph|it|this)\b/.test(t) && s.selection.length) {
    return {
      ops: [{ op: 'restyle', target: 'selection', chart: chartSwitch[1] }],
      reply: `Switched the selected chart to a ${chartSwitch[1]} chart.`,
    }
  }

  /* --------------------------- sticky notes ---------------------------- */

  if (/\b(sticky|stickies|note|notes)\b/.test(t) && /\b(create|add|make|turn|convert|capture|from)\b/.test(t)) {
    const items = extractList(text)
    if (items.length) {
      return {
        ops: [
          ...items.map<CanvasOp>((item) => ({ op: 'create', kind: 'sticky', text: item })),
          { op: 'arrange', target: 'created', layout: 'grid' },
          { op: 'focus', target: 'created' },
        ],
        reply: `Added ${items.length} sticky note${items.length > 1 ? 's' : ''}.`,
      }
    }
    return {
      ops: [{ op: 'create', kind: 'sticky', text: '' }],
      reply: 'Dropped a blank sticky note — double-click it to write.',
    }
  }

  /* ------------------------------- table ------------------------------- */

  if (/\btable\b/.test(t) || /\btop (accounts|customers)\b/.test(t)) {
    const dataset = /\baccount|customer|client\b/.test(t) ? 'top_accounts' : undefined
    const metric = findMetric(t)
    const period = findPeriod(t)
    return {
      ops: [
        { op: 'create', kind: 'table', dataset, metric: metric?.id, period: period.label },
        { op: 'focus', target: 'created' },
      ],
      reply: dataset
        ? 'Added the top accounts table.'
        : `Added a ${metric?.label ?? 'MRR'} table for ${period.label}.`,
    }
  }

  /* ------------------------------ compare ------------------------------ */

  const comparison = findComparison(t)
  if (comparison && /\b(compar\w*|versus|vs\.?|against|difference|between)\b/.test(t)) {
    const [a, b] = comparison
    const metric = findMetric(t) ?? metricById('mrr')!
    const aVal = metric.reduce(a.rows)
    const bVal = metric.reduce(b.rows)
    const change = aVal ? ((bVal - aVal) / Math.abs(aVal)) * 100 : 0

    return {
      ops: [
        {
          op: 'create',
          kind: 'chart',
          chart: 'bar',
          metric: metric.id,
          period: a.label,
          periodB: b.label,
          w: 520,
          h: 330,
        },
        {
          op: 'create',
          kind: 'insight',
          title: `${a.label} → ${b.label}`,
          text: `${metric.label} moved from ${metric.format(aVal)} to ${metric.format(bVal)}, a change of ${signedPercent(change)}.`,
          bullets: [
            `${a.label}: ${metric.format(aVal)} across ${a.rows.length} month${a.rows.length > 1 ? 's' : ''}`,
            `${b.label}: ${metric.format(bVal)} across ${b.rows.length} month${b.rows.length > 1 ? 's' : ''}`,
            change >= 0
              ? `Growth of ${signedPercent(change)} period over period`
              : `Decline of ${signedPercent(change)} period over period`,
          ],
          w: 340,
          h: 330,
        },
        { op: 'focus', target: 'created' },
      ],
      reply: `${metric.label} went from ${metric.format(aVal)} in ${a.label} to ${metric.format(bVal)} in ${b.label} — ${signedPercent(change)}.`,
    }
  }

  /* ----------------------------- breakdown ----------------------------- */

  const dataset = /\bby plan\b|\bplan mix\b|\bper plan\b|\bby tier\b/.test(t)
    ? ('plan_mix' as const)
    : /\bby region\b|\bby geo\w*\b|\bregion mix\b|\bby market\b/.test(t)
      ? ('region_mix' as const)
      : null

  if (dataset) {
    const label = dataset === 'plan_mix' ? 'plan' : 'region'
    return {
      ops: [
        { op: 'create', kind: 'chart', chart: 'donut', dataset, w: 460, h: 300 },
        { op: 'focus', target: 'created' },
      ],
      reply: `Added the revenue-by-${label} breakdown.`,
    }
  }

  /* ------------------------------- report ------------------------------ */

  if (/\b(report|dashboard|overview|summary of|breakdown of|show me)\b/.test(t) || /\bshow a\b/.test(t)) {
    return buildReport(text)
  }

  /* ------------------------------- chart ------------------------------- */

  if (
    /\b(chart|graph|plot|visuali[sz]e|trend|donut|doughnut|pie|gauge|dial|histogram|breakdown|mix)\b/.test(t)
  ) {
    const metric = findMetric(t) ?? metricById('mrr')!
    const period = findPeriod(t)
    const chart = CHART_WORDS.find(([re]) => re.test(t))?.[1] ?? (period.rows.length > 6 ? 'area' : 'bar')
    return {
      ops: [
        { op: 'create', kind: 'chart', chart, metric: metric.id, period: period.label },
        { op: 'focus', target: 'created' },
      ],
      reply: `Charted ${metric.label} for ${period.label} as ${chart === 'area' ? 'an area' : `a ${chart}`} chart.`,
    }
  }

  /* ---------------------------- metric card ---------------------------- */

  const metric = findMetric(t)
  if (metric) {
    const period = findPeriod(t)
    const value = metric.reduce(period.rows)
    const delta = deltaFor(metric, period)
    return {
      ops: [
        { op: 'create', kind: 'kpi', metric: metric.id, period: period.label },
        { op: 'focus', target: 'created' },
      ],
      reply: `${metric.label} for ${period.label} is ${metric.format(value)}${
        delta !== null ? ` (${signedPercent(delta)} vs the prior stretch)` : ''
      }.`,
    }
  }

  /* -------------------------------- text ------------------------------- */

  if (/\b(title|heading|headline|write|add text)\b/.test(t)) {
    const body = text.replace(/^.*?\b(title|heading|headline|write|add text)\b:?\s*/i, '').trim()
    return {
      ops: [{ op: 'create', kind: 'text', title: body || 'Untitled', w: 420, h: 44 }],
      reply: 'Added a heading.',
    }
  }

  return {
    ops: [],
    reply:
      'I did not catch a metric in that. Try “show a report of our monthly recurring revenue”, “chart active users for Q1”, “compare Q1 and Q2”, “create sticky notes from: pricing, onboarding, churn”, or “summarise this canvas”.',
  }
}

/* ------------------------------ report ---------------------------------- */

function buildReport(text: string): Interpretation {
  const t = text.toLowerCase()
  const primary = findMetric(t) ?? metricById('mrr')!
  const period = findPeriod(t)
  const rows = period.rows

  // Supporting metrics: pick ones that are not the headline and read well together.
  const supportIds = (
    primary.id === 'active_users'
      ? ['signups', 'trial_conversion', 'arpu']
      : primary.id === 'churn_rate' || primary.id === 'nrr'
        ? ['churned_mrr', 'expansion_mrr', 'active_users']
        : ['new_mrr', 'active_users', 'nrr']
  ) as string[]

  const supports = supportIds.map((id) => metricById(id)!).filter(Boolean)
  const headline = primary.reduce(rows)
  const delta = deltaFor(primary, period)

  // A report is a designed layout, not a generic grid: the coordinates below
  // are internal to this cluster and get dropped into free canvas as one unit.
  const ops: CanvasOp[] = [
    { op: 'create', kind: 'text', title: `${primary.label} · ${period.label}`, rel: true, x: 0, y: 0, w: 880, h: 46 },
    {
      op: 'create',
      kind: 'revenue',
      metric: primary.id,
      period: period.label,
      title: primary.label,
      rel: true,
      x: 0,
      y: 66,
      w: 420,
      h: 250,
    },
    ...supports.slice(0, 2).map<CanvasOp>((m, i) => ({
      op: 'create',
      kind: 'kpi',
      metric: m.id,
      period: period.label,
      title: m.label,
      rel: true,
      x: 440 + i * 228,
      y: 66,
      w: 212,
      h: 118,
    })),
    ...supports.slice(2, 3).map<CanvasOp>((m) => ({
      op: 'create',
      kind: 'kpi',
      metric: m.id,
      period: period.label,
      title: m.label,
      rel: true,
      x: 440,
      y: 198,
      w: 440,
      h: 118,
    })),
    {
      op: 'create',
      kind: 'chart',
      chart: rows.length > 6 ? 'area' : 'bar',
      metric: primary.id,
      period: period.label,
      rel: true,
      x: 0,
      y: 336,
      w: 520,
      h: 300,
    },
    {
      op: 'create',
      kind: 'insight',
      title: 'What the numbers say',
      text: `${primary.label} closed ${period.label} at ${primary.format(headline)}${
        delta !== null ? `, ${signedPercent(delta)} against the same length of time before it` : ''
      }.`,
      bullets: supports.map((m) => `${m.label}: ${m.format(m.reduce(rows))}`),
      rel: true,
      x: 540,
      y: 336,
      w: 340,
      h: 300,
    },
    { op: 'focus', target: 'created' },
  ]

  return {
    ops,
    reply: `Built a ${primary.label} report for ${period.label}. Headline: ${primary.format(headline)}${
      delta !== null ? ` (${signedPercent(delta)}).` : '.'
    }`,
  }
}

/* ----------------------------- summarise -------------------------------- */

function summarise(text: string): Interpretation {
  const s = useStore.getState()
  const scope = s.selection.length ? s.elements.filter((e) => s.selection.includes(e.id)) : s.elements

  if (!scope.length) {
    return { ops: [], reply: 'The canvas is empty — add a few blocks and I will summarise them.' }
  }

  const counts = new Map<string, number>()
  for (const el of scope) counts.set(el.kind, (counts.get(el.kind) ?? 0) + 1)

  const notes = scope
    .filter((e): e is Extract<CanvasElement, { kind: 'sticky' }> => e.family === 'block' && e.kind === 'sticky')
    .map((e) => e.text.trim())
    .filter(Boolean)

  const titles = scope
    .filter((e) => e.family === 'block' && ('title' in e || 'label' in e))
    .map((e) => ('title' in e ? String(e.title) : 'label' in e ? String(e.label) : ''))
    .filter(Boolean)

  const period = findPeriod(text)
  const mrr = metricById('mrr')!
  const users = metricById('active_users')!
  const churn = metricById('churn_rate')!

  const bullets: string[] = []
  bullets.push(
    `${scope.length} items on the board: ${[...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([k, n]) => `${n} ${k}${n > 1 ? 's' : ''}`)
      .join(', ')}`,
  )
  if (titles.length) bullets.push(`Reporting on ${[...new Set(titles)].slice(0, 3).join(', ')}`)
  bullets.push(
    `${mrr.label} is ${mrr.format(mrr.reduce(period.rows))} with ${users.format(
      users.reduce(period.rows),
    )} active users`,
  )
  bullets.push(`Gross churn sits at ${churn.format(churn.reduce(period.rows))} for ${period.label}`)
  if (notes.length) {
    bullets.push(`Open threads from notes: ${notes.slice(0, 3).map((n) => `“${truncate(n, 46)}”`).join(', ')}`)
  }

  const body = notes.length
    ? `${notes.length} note${notes.length > 1 ? 's' : ''} and ${scope.length - notes.length} data block${
        scope.length - notes.length === 1 ? '' : 's'
      } in scope. Revenue is tracking at ${currency(mrr.reduce(period.rows))} MRR.`
    : `Everything in scope points at ${period.label}, where MRR reached ${currency(mrr.reduce(period.rows))}.`

  return {
    ops: [
      {
        op: 'create',
        kind: 'insight',
        title: s.selection.length ? 'Summary of the selection' : 'Canvas summary',
        text: body,
        bullets,
        w: 400,
        h: 300,
      },
      { op: 'focus', target: 'created' },
    ],
    reply: `Summarised ${scope.length} item${scope.length > 1 ? 's' : ''} into an insight block.`,
  }
}

/* ------------------------------- helpers -------------------------------- */

/** Pull an itemised list out of free text: after a colon, or comma/and joined. */
function extractList(text: string): string[] {
  const afterColon = text.split(/[:—-]\s*/).slice(1).join(': ')
  const source = afterColon || text.replace(/^.*?\b(?:for|about|from|on)\b\s*/i, '')
  const cleaned = source
    .replace(/\b(create|add|make|sticky notes?|stickies|notes?|these|those|ideas?|please)\b/gi, ' ')
    .trim()

  const parts = cleaned
    .split(/\s*(?:,|;|\n|\band\b|\bthen\b|\/)\s*/i)
    .map((p) => p.replace(/^[\s.·•\-–—]+|[\s.]+$/g, ''))
    .filter((p) => p.length > 1 && p.length < 120)

  return parts.slice(0, 12).map((p) => p.charAt(0).toUpperCase() + p.slice(1))
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

export { METRICS }
