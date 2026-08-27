/* ------------------------------------------------------------------ *
 * The metric registry.
 *
 * Natural language resolves to one of these definitions, and the definition
 * computes its number from the warehouse in `data/business.ts`. Nothing
 * downstream ever invents a figure — the AI picks *which* metric and *which*
 * period, the registry does the arithmetic.
 * ------------------------------------------------------------------ */

import {
  arpu,
  avg,
  byPeriod,
  latest,
  latestYearWith,
  MONTHS,
  netRetention,
  previous,
  sum,
  type MonthRow,
} from '../data/business'
import { compactNumber, currency, growth } from '../lib/format'

export type MetricId =
  | 'mrr'
  | 'arr'
  | 'revenue'
  | 'new_mrr'
  | 'expansion_mrr'
  | 'churned_mrr'
  | 'active_users'
  | 'signups'
  | 'trials'
  | 'conversions'
  | 'arpu'
  | 'churn_rate'
  | 'nrr'
  | 'trial_conversion'

export interface Period {
  label: string
  rows: MonthRow[]
}

export interface MetricDef {
  id: MetricId
  label: string
  aliases: string[]
  /** How the period's rows collapse to one headline number. */
  reduce: (rows: MonthRow[]) => number
  /** Per-month values, for charts and sparklines. */
  points: (rows: MonthRow[]) => number[]
  format: (v: number) => string
  accent: string
  /** True when a fall in the number is the good outcome. */
  inverted?: boolean
}

const last = (rows: MonthRow[], key: keyof MonthRow) =>
  rows.length ? (rows[rows.length - 1][key] as number) : 0

export const METRICS: MetricDef[] = [
  {
    id: 'mrr',
    label: 'Monthly recurring revenue',
    aliases: ['mrr', 'monthly recurring revenue', 'recurring revenue', 'monthly revenue'],
    reduce: (rows) => last(rows, 'mrr'),
    points: (rows) => rows.map((r) => r.mrr),
    format: (v) => currency(v),
    accent: '#6366F1',
  },
  {
    id: 'arr',
    label: 'Annual run rate',
    aliases: ['arr', 'annual run rate', 'annual recurring revenue', 'run rate'],
    reduce: (rows) => last(rows, 'mrr') * 12,
    points: (rows) => rows.map((r) => r.mrr * 12),
    format: (v) => currency(v, { compact: true }),
    accent: '#6366F1',
  },
  {
    id: 'revenue',
    label: 'Total revenue',
    aliases: ['revenue', 'total revenue', 'sales', 'income', 'billings'],
    reduce: (rows) => sum(rows, 'mrr'),
    points: (rows) => rows.map((r) => r.mrr),
    format: (v) => currency(v),
    accent: '#6366F1',
  },
  {
    id: 'new_mrr',
    label: 'New MRR',
    aliases: ['new mrr', 'new revenue', 'new business', 'acquisition'],
    reduce: (rows) => sum(rows, 'newMrr'),
    points: (rows) => rows.map((r) => r.newMrr),
    format: (v) => currency(v),
    accent: '#10B981',
  },
  {
    id: 'expansion_mrr',
    label: 'Expansion MRR',
    aliases: ['expansion', 'expansion mrr', 'upsell', 'upgrades'],
    reduce: (rows) => sum(rows, 'expansionMrr'),
    points: (rows) => rows.map((r) => r.expansionMrr),
    format: (v) => currency(v),
    accent: '#0EA5E9',
  },
  {
    id: 'churned_mrr',
    label: 'Churned MRR',
    aliases: ['churned mrr', 'lost revenue', 'churn mrr', 'contraction'],
    reduce: (rows) => sum(rows, 'churnedMrr'),
    points: (rows) => rows.map((r) => r.churnedMrr),
    format: (v) => currency(v),
    accent: '#F43F5E',
    inverted: true,
  },
  {
    id: 'active_users',
    label: 'Active users',
    aliases: ['active users', 'users', 'actives', 'mau', 'customers', 'accounts'],
    reduce: (rows) => last(rows, 'activeUsers'),
    points: (rows) => rows.map((r) => r.activeUsers),
    format: (v) => compactNumber(v),
    accent: '#8B5CF6',
  },
  {
    id: 'signups',
    label: 'Signups',
    aliases: ['signups', 'sign ups', 'registrations', 'new users'],
    reduce: (rows) => sum(rows, 'signups'),
    points: (rows) => rows.map((r) => r.signups),
    format: (v) => compactNumber(v),
    accent: '#F59E0B',
  },
  {
    id: 'trials',
    label: 'Trials started',
    aliases: ['trials', 'trial starts', 'free trials'],
    reduce: (rows) => sum(rows, 'trials'),
    points: (rows) => rows.map((r) => r.trials),
    format: (v) => compactNumber(v),
    accent: '#F59E0B',
  },
  {
    id: 'conversions',
    label: 'Conversions',
    aliases: ['conversions', 'paid conversions', 'closed won'],
    reduce: (rows) => sum(rows, 'conversions'),
    points: (rows) => rows.map((r) => r.conversions),
    format: (v) => compactNumber(v),
    accent: '#10B981',
  },
  {
    id: 'arpu',
    label: 'ARPU',
    aliases: ['arpu', 'average revenue per user', 'revenue per user'],
    reduce: () => arpu(),
    points: (rows) => rows.map((r) => r.mrr / r.activeUsers),
    format: (v) => currency(v, { cents: true }),
    accent: '#0EA5E9',
  },
  {
    id: 'churn_rate',
    label: 'Gross churn rate',
    aliases: ['churn', 'churn rate', 'gross churn', 'attrition'],
    reduce: (rows) => (sum(rows, 'churnedMrr') / Math.max(sum(rows, 'mrr'), 1)) * 100,
    points: (rows) => rows.map((r) => (r.churnedMrr / r.mrr) * 100),
    format: (v) => `${v.toFixed(1)}%`,
    accent: '#F43F5E',
    inverted: true,
  },
  {
    id: 'nrr',
    label: 'Net revenue retention',
    aliases: ['nrr', 'net revenue retention', 'net retention', 'retention'],
    // Retention is a monthly ratio, so the period value is the mean of the
    // monthly ratios — summing flows against a single month's base inflates it.
    reduce: (rows) =>
      rows.length
        ? rows.reduce((a, r) => a + ((r.mrr + r.expansionMrr - r.churnedMrr) / r.mrr) * 100, 0) / rows.length
        : netRetention(),
    points: (rows) => rows.map((r) => ((r.mrr + r.expansionMrr - r.churnedMrr) / r.mrr) * 100),
    format: (v) => `${v.toFixed(0)}%`,
    accent: '#10B981',
  },
  {
    id: 'trial_conversion',
    label: 'Trial conversion',
    aliases: ['trial conversion', 'conversion rate', 'trial to paid'],
    reduce: (rows) => (sum(rows, 'conversions') / Math.max(sum(rows, 'trials'), 1)) * 100,
    points: (rows) => rows.map((r) => (r.conversions / r.trials) * 100),
    format: (v) => `${v.toFixed(1)}%`,
    accent: '#8B5CF6',
  },
]

export function findMetric(text: string): MetricDef | null {
  const t = text.toLowerCase()
  let best: { def: MetricDef; score: number } | null = null
  for (const def of METRICS) {
    for (const alias of def.aliases) {
      if (!t.includes(alias)) continue
      // Longer aliases win: "monthly recurring revenue" beats "revenue".
      if (!best || alias.length > best.score) best = { def, score: alias.length }
    }
  }
  return best?.def ?? null
}

export const metricById = (id: string): MetricDef | null =>
  METRICS.find((m) => m.id === id) ?? null

/* -------------------------------- periods ------------------------------- */

const QUARTER_RE = /\bq([1-4])\b(?:[\s,]*((?:19|20)\d{2}))?/i
const YEAR_RE = /\b((?:19|20)\d{2})\b/
const LAST_N_RE = /\blast\s+(\d{1,2})\s+(month|months|quarter|quarters)\b/i

/** Resolve a phrase to a window of months, defaulting to the trailing year. */
export function findPeriod(text: string): Period {
  const t = text.toLowerCase()

  const lastN = LAST_N_RE.exec(t)
  if (lastN) {
    const n = Number(lastN[1]) * (lastN[2].startsWith('quarter') ? 3 : 1)
    return { label: `Last ${lastN[1]} ${lastN[2]}`, rows: MONTHS.slice(-Math.max(1, n)) }
  }

  const quarter = QUARTER_RE.exec(t)
  if (quarter) {
    const q = `Q${quarter[1]}`
    const year = quarter[2] ? Number(quarter[2]) : latestYearWith(q)
    const rows = byPeriod(q, year)
    if (rows.length) return { label: `${q} ${year}`, rows }
  }

  const year = YEAR_RE.exec(t)
  if (year) {
    const rows = MONTHS.filter((m) => m.year === Number(year[1]))
    if (rows.length) return { label: year[1], rows }
  }

  if (/\bthis (year|month)\b/.test(t)) {
    const y = latest().year
    return { label: String(y), rows: MONTHS.filter((m) => m.year === y) }
  }
  if (/\b(this|current) quarter\b/.test(t)) {
    const l = latest()
    return { label: `${l.quarter} ${l.year}`, rows: byPeriod(l.quarter, l.year) }
  }

  return { label: 'Last 12 months', rows: MONTHS.slice(-12) }
}

/** Parse "compare Q1 and Q2" style phrases into two comparable windows. */
export function findComparison(text: string): [Period, Period] | null {
  const t = text.toLowerCase()
  const matches = [...t.matchAll(/\bq([1-4])\b(?:[\s,]*((?:19|20)\d{2}))?/gi)]
  if (matches.length >= 2) {
    const build = (m: RegExpMatchArray): Period => {
      const q = `Q${m[1]}`
      const year = m[2] ? Number(m[2]) : latestYearWith(q)
      return { label: `${q} ${year}`, rows: byPeriod(q, year) }
    }
    const a = build(matches[0])
    const b = build(matches[1])
    if (a.rows.length && b.rows.length) return [a, b]
  }

  const years = [...t.matchAll(/\b((?:19|20)\d{2})\b/g)].map((m) => Number(m[1]))
  if (years.length >= 2 && years[0] !== years[1]) {
    const a = MONTHS.filter((m) => m.year === years[0])
    const b = MONTHS.filter((m) => m.year === years[1])
    if (a.length && b.length) {
      return [
        { label: String(years[0]), rows: a },
        { label: String(years[1]), rows: b },
      ]
    }
  }
  return null
}

/**
 * Period-over-period change: this window against the window of the *same
 * length* immediately before it. Splitting a 3-month quarter in half would
 * compare one month to two and report nonsense growth.
 */
export function deltaFor(def: MetricDef, period: Period): number | null {
  const rows = period.rows
  if (!rows.length) return null

  const startIdx = MONTHS.indexOf(rows[0])
  const prevStart = startIdx - rows.length
  if (startIdx < 0 || prevStart < 0) {
    // Not enough history for a like-for-like window — fall back to last month.
    const before = def.reduce([previous()])
    return before ? growth(before, def.reduce([latest()])) : null
  }

  const before = def.reduce(MONTHS.slice(prevStart, startIdx))
  if (!before) return null
  return growth(before, def.reduce(rows))
}

export const periodAverage = (def: MetricDef, period: Period) =>
  def.points(period.rows).reduce((a, b) => a + b, 0) / Math.max(period.rows.length, 1)

export { avg, sum }
