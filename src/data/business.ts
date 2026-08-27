/* ------------------------------------------------------------------ *
 * The workspace's demo warehouse.
 *
 * Every number the AI quotes, every chart it builds and every summary it
 * writes is derived from this table — nothing in the product invents a
 * figure at render time, so "compare Q1 and Q2" and the KPI cards always
 * agree with each other.
 * ------------------------------------------------------------------ */

export interface MonthRow {
  month: string
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'
  year: number
  mrr: number
  newMrr: number
  expansionMrr: number
  churnedMrr: number
  activeUsers: number
  signups: number
  trials: number
  conversions: number
}

const RAW: [string, 'Q1' | 'Q2' | 'Q3' | 'Q4', number, number, number, number, number, number, number, number, number][] = [
  ['Jan', 'Q1', 2023, 18420, 2140, 610, 940, 4820, 1180, 640, 214],
  ['Feb', 'Q1', 2023, 20310, 2380, 690, 1180, 5140, 1260, 705, 238],
  ['Mar', 'Q1', 2023, 22960, 2810, 760, 920, 5620, 1410, 790, 281],
  ['Apr', 'Q2', 2023, 24880, 2620, 840, 1540, 5910, 1350, 762, 262],
  ['May', 'Q2', 2023, 27340, 3010, 920, 1470, 6380, 1520, 861, 301],
  ['Jun', 'Q2', 2023, 30120, 3340, 1080, 1640, 6940, 1680, 948, 334],
  ['Jul', 'Q3', 2023, 32040, 2980, 1140, 2200, 7280, 1590, 902, 298],
  ['Aug', 'Q3', 2023, 34610, 3220, 1260, 1910, 7710, 1720, 968, 322],
  ['Sep', 'Q3', 2023, 38150, 3910, 1420, 1790, 8340, 1980, 1114, 391],
  ['Oct', 'Q4', 2023, 41720, 4080, 1560, 2070, 8960, 2060, 1160, 408],
  ['Nov', 'Q4', 2023, 45980, 4620, 1740, 2100, 9640, 2310, 1298, 462],
  ['Dec', 'Q4', 2023, 49310, 4180, 1820, 2670, 10180, 2140, 1204, 418],
  ['Jan', 'Q1', 2024, 53640, 4910, 1980, 2560, 10920, 2420, 1362, 491],
  ['Feb', 'Q1', 2024, 58120, 5140, 2140, 2800, 11640, 2560, 1440, 514],
  ['Mar', 'Q1', 2024, 63480, 5820, 2340, 2800, 12480, 2860, 1608, 582],
  ['Apr', 'Q2', 2024, 68740, 5680, 2510, 2930, 13210, 2790, 1570, 568],
  ['May', 'Q2', 2024, 74910, 6340, 2740, 2910, 14080, 3110, 1748, 634],
  ['Jun', 'Q2', 2024, 81260, 6710, 2980, 3340, 14960, 3280, 1846, 671],
]

export const MONTHS: MonthRow[] = RAW.map(
  ([month, quarter, year, mrr, newMrr, expansionMrr, churnedMrr, activeUsers, signups, trials, conversions]) => ({
    month,
    quarter,
    year,
    mrr,
    newMrr,
    expansionMrr,
    churnedMrr,
    activeUsers,
    signups,
    trials,
    conversions,
  }),
)

export const latest = () => MONTHS[MONTHS.length - 1]
export const previous = () => MONTHS[MONTHS.length - 2]

export function byPeriod(quarter: string, year?: number): MonthRow[] {
  const q = quarter.toUpperCase()
  return MONTHS.filter((m) => m.quarter === q && (year === undefined || m.year === year))
}

/** Latest year that actually has data for the given quarter. */
export function latestYearWith(quarter: string): number {
  const rows = MONTHS.filter((m) => m.quarter === quarter.toUpperCase())
  return rows.length ? rows[rows.length - 1].year : latest().year
}

export function sum(rows: MonthRow[], key: keyof MonthRow): number {
  return rows.reduce((acc, r) => acc + (typeof r[key] === 'number' ? (r[key] as number) : 0), 0)
}

export function avg(rows: MonthRow[], key: keyof MonthRow): number {
  if (!rows.length) return 0
  return sum(rows, key) / rows.length
}

export const series = (key: keyof MonthRow, count = 12): number[] =>
  MONTHS.slice(-count).map((m) => m[key] as number)

export const labels = (count = 12): string[] => MONTHS.slice(-count).map((m) => m.month)

/** Net revenue retention for the trailing window. */
export function netRetention(count = 3): number {
  const rows = MONTHS.slice(-count)
  const base = rows[0].mrr
  const expansion = sum(rows, 'expansionMrr')
  const churn = sum(rows, 'churnedMrr')
  return ((base + expansion - churn) / base) * 100
}

export function grossChurnRate(count = 3): number {
  const rows = MONTHS.slice(-count)
  return (sum(rows, 'churnedMrr') / sum(rows, 'mrr')) * 100
}

export function trialConversion(count = 3): number {
  const rows = MONTHS.slice(-count)
  return (sum(rows, 'conversions') / sum(rows, 'trials')) * 100
}

export function arpu(): number {
  const l = latest()
  return l.mrr / l.activeUsers
}

/** Revenue split used by the donut chart. */
export const PLAN_MIX = [
  { name: 'Enterprise', value: 41 },
  { name: 'Business', value: 33 },
  { name: 'Team', value: 18 },
  { name: 'Starter', value: 8 },
]

export const REGION_MIX = [
  { name: 'North America', value: 48 },
  { name: 'Europe', value: 29 },
  { name: 'APAC', value: 16 },
  { name: 'LATAM', value: 7 },
]

export const TOP_ACCOUNTS: { name: string; plan: string; mrr: number; seats: number; delta: number }[] = [
  { name: 'Northwind Labs', plan: 'Enterprise', mrr: 8400, seats: 240, delta: 12.4 },
  { name: 'Vertex Retail', plan: 'Enterprise', mrr: 6900, seats: 186, delta: 8.1 },
  { name: 'Halcyon Health', plan: 'Business', mrr: 4250, seats: 118, delta: -2.6 },
  { name: 'Orbit Studio', plan: 'Business', mrr: 3180, seats: 74, delta: 21.7 },
  { name: 'Lumen Freight', plan: 'Team', mrr: 1940, seats: 46, delta: 4.9 },
]
