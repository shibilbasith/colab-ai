/* ------------------------------------------------------------------ *
 * The chart system.
 *
 * Every form obeys the same fixed marks: bars cap at 24px with a 4px
 * rounded data-end squared off at the baseline, lines are 2px with round
 * joins, markers carry a 2px surface ring, area fills are a 10% wash, and
 * grid/axes are recessive hairlines. Text always wears ink tokens — the
 * coloured mark beside it carries series identity, never the label itself.
 *
 * Charts are pointer-reactive but NOT marked `data-interactive`, so hover
 * tooltips work while pointer-down still falls through to the canvas and
 * drags the block.
 * ------------------------------------------------------------------ */

import { useMemo, useState } from 'react'
import { withAlpha } from '../lib/colors'
import { compactNumber } from '../lib/format'
import { CHART_TOKENS, themed } from '../lib/theme'
import { useStore } from '../state/store'
import type { ChartKind, Series } from '../types'
import { arcPath, niceTicks, smoothLinePath, tickLabel } from './scale'

const MAX_BAR = 24
const GAP = 2

/** Ink, surface, grid and the categorical ramp for the active theme. */
const useTokens = () => CHART_TOKENS[useStore((s) => s.resolvedTheme)]

export interface ChartProps {
  kind: ChartKind
  labels: string[]
  series: Series[]
  width: number
  height: number
  accent: string
  centerLabel?: string
  centerValue?: string
  interactive?: boolean
}

export function Chart(props: ChartProps) {
  switch (props.kind) {
    case 'gauge':
      return <Gauge {...props} />
    case 'donut':
      return <Donut {...props} />
    case 'line':
    case 'area':
      return <LineChart {...props} />
    case 'stacked':
      return <BarChart {...props} stacked />
    default:
      return <BarChart {...props} />
  }
}

/** A series keeps its slot across themes; an explicit colour is remapped. */
const colorAt = (series: Series, i: number, tokens: { series: string[] }, theme: 'light' | 'dark') =>
  series.color ? themed(series.color, theme) : tokens.series[i % tokens.series.length]

/* -------------------------------- tooltip ------------------------------- */

interface Hover {
  x: number
  y: number
  title: string
  rows: { color: string; label: string; value: string }[]
}

function Tooltip({ hover, width }: { hover: Hover; width: number }) {
  const flip = hover.x > width * 0.62
  return (
    <div
      className="pointer-events-none absolute z-20 rounded-lg border border-[var(--color-line)] bg-[color-mix(in_srgb,var(--color-surface)_95%,transparent)] px-2.5 py-2 shadow-[var(--shadow-lift)] backdrop-blur"
      style={{
        left: flip ? undefined : hover.x + 12,
        right: flip ? width - hover.x + 12 : undefined,
        top: Math.max(4, hover.y - 14),
        minWidth: 118,
      }}
    >
      <div className="mb-1 text-[10px] font-semibold tracking-wide text-[var(--color-ink-500)] uppercase">
        {hover.title}
      </div>
      {hover.rows.map((r) => (
        <div key={r.label} className="flex items-center gap-1.5 py-[1px]">
          <span className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: r.color }} />
          <span className="flex-1 truncate text-[11px] text-[var(--color-ink-500)]">{r.label}</span>
          <span className="tnum text-[11px] font-semibold text-[var(--color-ink-900)]">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

/* --------------------------------- legend ------------------------------- */

function Legend({ series }: { series: Series[] }) {
  const tokens = useTokens()
  const theme = useStore((st) => st.resolvedTheme)
  // One series needs no legend — the block title already names what is plotted.
  if (series.length < 2) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-1 pt-1">
      {series.map((s, i) => (
        <span key={s.name} className="flex items-center gap-1.5">
          <span className="h-[3px] w-3.5 rounded-full" style={{ background: colorAt(s, i, tokens, theme) }} />
          <span className="text-[11px] font-medium text-[var(--color-ink-500)]">{s.name}</span>
        </span>
      ))}
    </div>
  )
}

/* ---------------------------------- bars -------------------------------- */

function BarChart({
  labels,
  series,
  width,
  height,
  stacked,
  interactive = true,
}: ChartProps & { stacked?: boolean }) {
  const [hover, setHover] = useState<Hover | null>(null)
  const tokens = useTokens()
  const theme = useStore((st) => st.resolvedTheme)
  const legendH = series.length > 1 ? 22 : 0
  const pad = { top: 16, right: 12, bottom: 26, left: 40 }
  const plotW = Math.max(10, width - pad.left - pad.right)
  const plotH = Math.max(10, height - pad.top - pad.bottom - legendH)

  const max = useMemo(() => {
    if (stacked) return Math.max(...labels.map((_, i) => series.reduce((a, s) => a + (s.data[i] ?? 0), 0)), 1)
    return Math.max(...series.flatMap((s) => s.data), 1)
  }, [labels, series, stacked])

  const ticks = niceTicks(0, max, 4)
  const top = ticks[ticks.length - 1] || max
  const yOf = (v: number) => pad.top + plotH - (v / top) * plotH
  const band = plotW / Math.max(labels.length, 1)
  const groupCount = stacked ? 1 : series.length
  const barW = Math.min(MAX_BAR, Math.max(4, (band * 0.62) / groupCount - (groupCount > 1 ? GAP : 0)))
  const groupW = barW * groupCount + GAP * (groupCount - 1)

  // Only label the tallest column: labels work because they are sparing.
  const peak = useMemo(() => {
    let idx = 0
    let best = -Infinity
    labels.forEach((_, i) => {
      const total = stacked ? series.reduce((a, s) => a + (s.data[i] ?? 0), 0) : Math.max(...series.map((s) => s.data[i] ?? 0))
      if (total > best) {
        best = total
        idx = i
      }
    })
    return { idx, value: best }
  }, [labels, series, stacked])

  return (
    <div className="relative h-full w-full">
      <svg
        width={width}
        height={height - legendH}
        className={interactive ? 'cursor-inherit' : ''}
        style={{ pointerEvents: interactive ? 'auto' : 'none' }}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={pad.left + plotW} y1={yOf(t)} y2={yOf(t)} stroke={tokens.grid} strokeWidth={1} />
            <text x={pad.left - 8} y={yOf(t) + 3.5} textAnchor="end" fontSize={10} fill={tokens.muted} className="tnum">
              {tickLabel(t)}
            </text>
          </g>
        ))}

        {labels.map((label, i) => {
          const cx = pad.left + band * i + band / 2
          let stackTop = pad.top + plotH
          return (
            <g key={label + i}>
              {series.map((s, si) => {
                const v = s.data[i] ?? 0
                const rawH = (v / top) * plotH
                const color = colorAt(s, si, tokens, theme)
                let x: number
                let y: number
                let h: number
                if (stacked) {
                  x = cx - barW / 2
                  h = Math.max(0, rawH - (si > 0 ? GAP : 0))
                  y = stackTop - h
                  stackTop -= rawH
                } else {
                  x = cx - groupW / 2 + si * (barW + GAP)
                  h = Math.max(0, rawH)
                  y = pad.top + plotH - h
                }
                if (h <= 0.5) return null
                const r = Math.min(4, h, barW / 2)
                // Rounded at the data end, square where it meets the baseline.
                const roundedTop = `M${x},${y + r} a${r},${r} 0 0 1 ${r},${-r} h${barW - r * 2} a${r},${r} 0 0 1 ${r},${r} v${h - r} h${-barW} Z`
                return (
                  <path
                    key={s.name + si}
                    d={roundedTop}
                    fill={color}
                    onPointerMove={(e) => {
                      const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                      setHover({
                        x: e.clientX - box.left,
                        y: e.clientY - box.top,
                        title: label,
                        rows: series.map((ss, ii) => ({
                          color: colorAt(ss, ii, tokens, theme),
                          label: ss.name,
                          value: compactNumber(ss.data[i] ?? 0),
                        })),
                      })
                    }}
                  />
                )
              })}
              <text x={cx} y={height - legendH - 8} textAnchor="middle" fontSize={10} fill={tokens.muted}>
                {label}
              </text>
              {i === peak.idx && (
                <text
                  x={cx}
                  y={yOf(peak.value) - 7}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={600}
                  fill={tokens.primary}
                  className="tnum"
                >
                  {compactNumber(peak.value)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <Legend series={series} />
      {hover && <Tooltip hover={hover} width={width} />}
    </div>
  )
}

/* ---------------------------------- line -------------------------------- */

function LineChart({ kind, labels, series, width, height, interactive = true }: ChartProps) {
  const [hover, setHover] = useState<(Hover & { index: number }) | null>(null)
  const tokens = useTokens()
  const theme = useStore((st) => st.resolvedTheme)
  const legendH = series.length > 1 ? 22 : 0
  const pad = { top: 18, right: 40, bottom: 26, left: 40 }
  const plotW = Math.max(10, width - pad.left - pad.right)
  const plotH = Math.max(10, height - pad.top - pad.bottom - legendH)

  const all = series.flatMap((s) => s.data)
  const rawMax = Math.max(...all, 1)
  const rawMin = Math.min(...all, 0)
  const ticks = niceTicks(rawMin, rawMax, 4)
  const top = ticks[ticks.length - 1]
  const bottom = ticks[0]
  const yOf = (v: number) => pad.top + plotH - ((v - bottom) / Math.max(top - bottom, 1)) * plotH
  const xOf = (i: number) => pad.left + (plotW / Math.max(labels.length - 1, 1)) * i

  // Thin the x labels so they never collide on a narrow block.
  const labelStep = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(plotW / 46))))

  return (
    <div className="relative h-full w-full">
      <svg
        width={width}
        height={height - legendH}
        style={{ pointerEvents: interactive ? 'auto' : 'none' }}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = e.clientX - box.left
          const idx = Math.round(((px - pad.left) / Math.max(plotW, 1)) * (labels.length - 1))
          const i = Math.min(labels.length - 1, Math.max(0, idx))
          setHover({
            index: i,
            x: xOf(i),
            y: e.clientY - box.top,
            title: labels[i],
            rows: series.map((s, si) => ({
              color: colorAt(s, si, tokens, theme),
              label: s.name,
              value: compactNumber(s.data[i] ?? 0),
            })),
          })
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.name} id={`fill-${i}-${s.name.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colorAt(s, i, tokens, theme)} stopOpacity={0.16} />
              <stop offset="100%" stopColor={colorAt(s, i, tokens, theme)} stopOpacity={0.01} />
            </linearGradient>
          ))}
        </defs>

        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={pad.left + plotW} y1={yOf(t)} y2={yOf(t)} stroke={tokens.grid} strokeWidth={1} />
            <text x={pad.left - 8} y={yOf(t) + 3.5} textAnchor="end" fontSize={10} fill={tokens.muted} className="tnum">
              {tickLabel(t)}
            </text>
          </g>
        ))}

        {labels.map((label, i) =>
          i % labelStep === 0 || i === labels.length - 1 ? (
            <text key={label + i} x={xOf(i)} y={height - legendH - 8} textAnchor="middle" fontSize={10} fill={tokens.muted}>
              {label}
            </text>
          ) : null,
        )}

        {series.map((s, si) => {
          const pts = s.data.map((v, i) => ({ x: xOf(i), y: yOf(v) }))
          const d = smoothLinePath(pts)
          const color = colorAt(s, si, tokens, theme)
          const last = pts[pts.length - 1]
          return (
            <g key={s.name}>
              {kind === 'area' && (
                <path
                  d={`${d} L${last?.x ?? 0},${pad.top + plotH} L${pts[0]?.x ?? 0},${pad.top + plotH} Z`}
                  fill={`url(#fill-${si}-${s.name.replace(/\W/g, '')})`}
                />
              )}
              <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              {last && (
                <>
                  <circle cx={last.x} cy={last.y} r={4.5} fill={color} stroke={tokens.surface} strokeWidth={2} />
                  {/* Value at the end of the line — the one label worth showing. */}
                  <text x={last.x + 9} y={last.y + 3.5} fontSize={11} fontWeight={600} fill={tokens.primary} className="tnum">
                    {compactNumber(s.data[s.data.length - 1] ?? 0)}
                  </text>
                </>
              )}
            </g>
          )
        })}

        {hover && (
          <g pointerEvents="none">
            <line x1={hover.x} x2={hover.x} y1={pad.top} y2={pad.top + plotH} stroke={tokens.muted} strokeWidth={1} opacity={0.4} />
            {series.map((s, si) => (
              <circle
                key={s.name}
                cx={hover.x}
                cy={yOf(s.data[hover.index] ?? 0)}
                r={4.5}
                fill={colorAt(s, si, tokens, theme)}
                stroke={tokens.surface}
                strokeWidth={2}
              />
            ))}
          </g>
        )}
      </svg>
      <Legend series={series} />
      {hover && <Tooltip hover={hover} width={width} />}
    </div>
  )
}

/* --------------------------------- donut -------------------------------- */

function Donut({ labels, series, width, height, interactive = true }: ChartProps) {
  const [active, setActive] = useState<number | null>(null)
  const tokens = useTokens()
  const data = series[0]?.data ?? []
  const total = data.reduce((a, b) => a + b, 0) || 1
  const size = Math.min(width, height - 8)
  const cx = size / 2
  const cy = size / 2
  const radius = size / 2 - 12
  const thickness = Math.max(14, radius * 0.34)

  let angle = -Math.PI / 2
  const arcs = data.map((v, i) => {
    const sweep = (v / total) * Math.PI * 2
    // A 2px surface gap keeps neighbouring slices distinct without a stroke.
    const gapAngle = Math.min(sweep * 0.12, GAP / Math.max(radius, 1))
    const a0 = angle + gapAngle / 2
    const a1 = angle + sweep - gapAngle / 2
    angle += sweep
    return { a0, a1, value: v, label: labels[i] ?? `Slice ${i + 1}`, color: tokens.series[i % tokens.series.length] }
  })

  return (
    <div className="flex h-full w-full items-center gap-4">
      <svg width={size} height={size} className="shrink-0" style={{ pointerEvents: interactive ? 'auto' : 'none' }}>
        {arcs.map((a, i) => (
          <path
            key={a.label}
            d={arcPath(cx, cy, radius, thickness, a.a0, a.a1)}
            fill={a.color}
            opacity={active === null || active === i ? 1 : 0.35}
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
          />
        ))}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize={11} fill={tokens.secondary}>
          {active === null ? 'Total' : arcs[active].label}
        </text>
        <text x={cx} y={cy + 15} textAnchor="middle" fontSize={18} fontWeight={700} fill={tokens.primary} className="tnum">
          {active === null ? compactNumber(total) : `${Math.round((arcs[active].value / total) * 100)}%`}
        </text>
      </svg>

      {/* The legend doubles as the value table — the contrast-relief the
          palette check requires for the lighter hues. */}
      <div className="min-w-0 flex-1 space-y-1.5">
        {arcs.map((a, i) => (
          <div
            key={a.label}
            className="flex items-center gap-2"
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
            style={{ pointerEvents: interactive ? 'auto' : 'none' }}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: a.color }} />
            <span className="flex-1 truncate text-[12px] text-[var(--color-ink-500)]">{a.label}</span>
            <span className="tnum text-[12px] font-semibold text-[var(--color-ink-900)]">
              {Math.round((a.value / total) * 100)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* --------------------------------- gauge -------------------------------- */

/**
 * A single ratio against a limit. The unfilled track is a lighter step of the
 * same hue, not a grey — that is what separates a meter from a two-slice pie.
 */
function Gauge({ series, width, height, accent, centerLabel, centerValue }: ChartProps) {
  const tokens = useTokens()
  const theme = useStore((st) => st.resolvedTheme)
  const tint = themed(accent, theme)
  const value = series[0]?.data[0] ?? 0
  const size = Math.min(width, height)
  const cx = size / 2
  const cy = size / 2
  const radius = size / 2 - 10
  const thickness = Math.max(16, radius * 0.3)
  const ratio = Math.max(0, Math.min(1, value / 100))
  const start = -Math.PI / 2
  const end = start + ratio * Math.PI * 2

  return (
    <div className="grid h-full w-full place-items-center">
      <svg width={size} height={size} style={{ pointerEvents: 'none' }}>
        <path
          d={arcPath(cx, cy, radius, thickness, 0, Math.PI * 1.9999)}
          fill={withAlpha(tint, theme === 'dark' ? 0.22 : 0.14)}
        />
        {ratio > 0.001 && <path d={arcPath(cx, cy, radius, thickness, start, end)} fill={tint} />}
        <text x={cx} y={cy - 6} textAnchor="middle" fontSize={12} fill={tokens.secondary}>
          {centerLabel ?? 'Active'}
        </text>
        <text x={cx} y={cy + 20} textAnchor="middle" fontSize={26} fontWeight={700} fill={tokens.primary} className="tnum">
          {centerValue ?? `${Math.round(value)}%`}
        </text>
      </svg>
    </div>
  )
}

/* ------------------------------- sparkline ------------------------------ */

export function Sparkline({
  data,
  width,
  height,
  color,
}: {
  data: number[]
  width: number
  height: number
  color: string
}) {
  const tokens = useTokens()
  const theme = useStore((s) => s.resolvedTheme)
  const tint = themed(color, theme)
  if (data.length < 2) return null
  const min = Math.min(...data)
  const max = Math.max(...data)
  const span = Math.max(max - min, 1)
  const pts = data.map((v, i) => ({
    x: (width / (data.length - 1)) * i,
    y: height - 3 - ((v - min) / span) * (height - 6),
  }))
  const d = smoothLinePath(pts)
  const last = pts[pts.length - 1]
  const gid = `spark-${tint.replace('#', '')}`

  return (
    <svg width={width} height={height} className="overflow-visible" style={{ pointerEvents: 'none' }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tint} stopOpacity={0.2} />
          <stop offset="100%" stopColor={tint} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${d} L${last.x},${height} L${pts[0].x},${height} Z`} fill={`url(#${gid})`} />
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r={3} fill={color} stroke={tokens.surface} strokeWidth={2} />
    </svg>
  )
}
