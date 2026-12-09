/* ------------------------------------------------------------------ *
 * The chart system.
 *
 * Charts come in two hands, chosen per block. The ruled hand keeps the
 * fixed marks it always had: bars cap at 24px with a 4px rounded data-end
 * squared off at the baseline, lines are 2px with round joins, markers
 * carry a 2px surface ring, area fills are a 10% wash, and grid/axes are
 * recessive hairlines. The drawn hand routes the same geometry through
 * `charts/marks`, which is the pen the rectangle and ellipse tools use —
 * so a doodled chart and a scrawled rectangle beside it match.
 *
 * Text always wears ink tokens — the coloured mark beside it carries
 * series identity, never the label itself.
 *
 * Charts are pointer-reactive but NOT marked `data-interactive`, so hover
 * tooltips work while pointer-down still falls through to the canvas and
 * drags the block.
 * ------------------------------------------------------------------ */

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { withAlpha } from '../lib/colors'
import { compactNumber } from '../lib/format'
import { CHART_TOKENS, themed, type Resolved } from '../lib/theme'
import { useStore } from '../state/store'
import type { ChartKind, Series } from '../types'
import { Bar, Curve, handText, Marker, Poly, Ruled, Slice, Wash, type Pen } from './marks'
import { arcPath, niceTicks, smoothLinePath, tickLabel } from './scale'

const MAX_BAR = 24
const GAP = 2

/* ------------------------------ which palette --------------------------- */

/**
 * A chart normally paints in the theme its reader is sitting in. The one
 * exception is a tree that has to show the theme the reader is *not* in —
 * the landing's light/dark comparison — so the palette can be forced from
 * above without the board itself knowing anything about it.
 */
const Forced = createContext<Resolved | null>(null)

export function ChartTheme({ value, children }: { value: Resolved; children: ReactNode }) {
  return <Forced.Provider value={value}>{children}</Forced.Provider>
}

/** The palette this chart paints in: forced from above, else the reader's. */
const useChartTheme = (): Resolved => {
  const forced = useContext(Forced)
  const own = useStore((s) => s.resolvedTheme)
  return forced ?? own
}

/** Ink, surface, grid and the categorical ramp for the active theme. */
const useTokens = () => CHART_TOKENS[useChartTheme()]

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
  /** Axis names, drawn along the plot edges when present. */
  xTitle?: string
  yTitle?: string
  /** Hand-drawn marks and lettering. Default on — a board is a board. */
  sketchy?: boolean
  /** Stable wobble seed, so the drawing does not change under the reader. */
  seed?: number
  /** 0 clean, 1 hand, 2 loose — the same scale as the shape tools. */
  roughness?: number
  /** Lay the ink down on mount. Off for thumbnails and print. */
  animate?: boolean
}

/** Everything a mark needs to know about which hand is drawing it. */
interface Handed extends ChartProps {
  pen: Pen
}

export function Chart(props: ChartProps) {
  const pen: Pen = {
    sketchy: props.sketchy !== false,
    seed: props.seed ?? 7,
    roughness: props.roughness ?? 1,
    animate: props.sketchy !== false && props.animate !== false,
  }
  const handed: Handed = { ...props, pen }
  switch (props.kind) {
    case 'gauge':
      return <Gauge {...handed} />
    case 'donut':
      return <Donut {...handed} />
    case 'pie':
      return <Donut {...handed} solid />
    case 'line':
    case 'area':
    case 'scatter':
      return <LineChart {...handed} />
    case 'stacked':
      return <BarChart {...handed} stacked />
    case 'hbar':
      return <HBarChart {...handed} />
    case 'radar':
      return <RadarChart {...handed} />
    case 'funnel':
      return <FunnelChart {...handed} />
    default:
      return <BarChart {...handed} />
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

function Legend({ series, pen }: { series: Series[]; pen: Pen }) {
  const tokens = useTokens()
  const theme = useChartTheme()
  // One series needs no legend — the block title already names what is plotted.
  if (series.length < 2) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-1 pt-1">
      {series.map((s, i) => (
        <span key={s.name} className="flex items-center gap-1.5">
          <span
            className="h-[3px] w-3.5 rounded-full"
            style={{
              background: colorAt(s, i, tokens, theme),
              // A drawn legend rule sits at the angle a pen leaves it at.
              transform: pen.sketchy ? 'rotate(-2.5deg)' : undefined,
            }}
          />
          <span
            className={`text-[11px] font-medium text-[var(--color-ink-500)] ${pen.sketchy ? 'hand' : ''}`}
            style={pen.sketchy ? { fontSize: 13 } : undefined}
          >
            {s.name}
          </span>
        </span>
      ))}
    </div>
  )
}

/* ------------------------------- axis names ----------------------------- */

/**
 * The x and y names, drawn in the same hand as the marks. The y name is
 * rotated up the left edge — the one place a chart may set text sideways.
 */
function AxisNames({
  pen,
  tokens,
  xTitle,
  yTitle,
  x,
  y,
  plotW,
  plotH,
}: {
  pen: Pen
  tokens: { secondary: string }
  xTitle?: string
  yTitle?: string
  /** Baseline positions: the x name's y, and the y name's x. */
  x: number
  y: number
  plotW: number
  plotH: number
}) {
  const font = handText(pen, 10.5)
  return (
    <>
      {xTitle && (
        <text
          x={x + plotW / 2}
          y={y}
          textAnchor="middle"
          fill={tokens.secondary}
          fontWeight={600}
          {...font}
        >
          {xTitle}
        </text>
      )}
      {yTitle && (
        <text
          transform={`translate(${11},${y - plotH / 2 - 12}) rotate(-90)`}
          textAnchor="middle"
          fill={tokens.secondary}
          fontWeight={600}
          {...font}
        >
          {yTitle}
        </text>
      )}
    </>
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
  xTitle,
  yTitle,
  pen,
}: Handed & { stacked?: boolean }) {
  const [hover, setHover] = useState<Hover | null>(null)
  const tokens = useTokens()
  const theme = useChartTheme()
  const legendH = series.length > 1 ? 22 : 0
  const pad = {
    top: 16,
    right: 12,
    bottom: 26 + (xTitle ? 16 : 0),
    left: 40 + (yTitle ? 14 : 0),
  }
  const plotW = Math.max(10, width - pad.left - pad.right)
  const plotH = Math.max(10, height - pad.top - pad.bottom - legendH)
  const baseline = pad.top + plotH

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
  const tickFont = handText(pen, 10)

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
        {ticks.map((t, ti) => (
          <g key={t}>
            <Ruled
              pen={pen}
              x1={pad.left}
              x2={pad.left + plotW}
              y1={yOf(t)}
              y2={yOf(t)}
              color={tokens.grid}
              index={ti}
            />
            <text x={pad.left - 8} y={yOf(t) + 3.5} textAnchor="end" fill={tokens.muted} className="tnum" {...tickFont}>
              {tickLabel(t)}
            </text>
          </g>
        ))}

        {/* A drawn chart wants its axes visible; a ruled one leans on the grid. */}
        {pen.sketchy && (
          <>
            <Ruled pen={pen} x1={pad.left} x2={pad.left + plotW} y1={baseline} y2={baseline} color={tokens.muted} width={1.6} index={91} />
            <Ruled pen={pen} x1={pad.left} x2={pad.left} y1={pad.top} y2={baseline} color={tokens.muted} width={1.6} index={92} />
          </>
        )}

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
                return (
                  <Bar
                    key={s.name + si}
                    pen={pen}
                    x={x}
                    y={y}
                    w={barW}
                    h={h}
                    color={color}
                    radius={4}
                    index={i * 7 + si}
                    onPointerMove={(e) => {
                      const box = (e.currentTarget as SVGGraphicsElement).ownerSVGElement!.getBoundingClientRect()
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
              <text
                x={cx}
                y={baseline + 16}
                textAnchor="middle"
                fill={tokens.muted}
                {...tickFont}
              >
                {label}
              </text>
              {i === peak.idx && Number.isFinite(peak.value) && (
                <text
                  x={cx}
                  y={yOf(peak.value) - 7}
                  textAnchor="middle"
                  fontWeight={600}
                  fill={tokens.primary}
                  className="tnum"
                  {...handText(pen, 11)}
                >
                  {compactNumber(peak.value)}
                </text>
              )}
            </g>
          )
        })}

        <AxisNames
          pen={pen}
          tokens={tokens}
          xTitle={xTitle}
          yTitle={yTitle}
          x={pad.left}
          y={baseline + 31}
          plotW={plotW}
          plotH={plotH}
        />
      </svg>
      <Legend series={series} pen={pen} />
      {hover && <Tooltip hover={hover} width={width} />}
    </div>
  )
}

/* ---------------------------------- line -------------------------------- */

function LineChart({ kind, labels, series, width, height, interactive = true, xTitle, yTitle, pen }: Handed) {
  const [hover, setHover] = useState<(Hover & { index: number }) | null>(null)
  const tokens = useTokens()
  const theme = useChartTheme()
  const legendH = series.length > 1 ? 22 : 0
  const pad = {
    top: 18,
    right: 40,
    bottom: 26 + (xTitle ? 16 : 0),
    left: 40 + (yTitle ? 14 : 0),
  }
  const plotW = Math.max(10, width - pad.left - pad.right)
  const plotH = Math.max(10, height - pad.top - pad.bottom - legendH)
  const baseline = pad.top + plotH

  const all = series.flatMap((s) => s.data)
  const rawMax = Math.max(...all, 1)
  const rawMin = Math.min(...all, 0)
  const ticks = niceTicks(rawMin, rawMax, 4)
  const top = ticks[ticks.length - 1]
  const bottom = ticks[0]
  const yOf = (v: number) => pad.top + plotH - ((v - bottom) / Math.max(top - bottom, 1)) * plotH
  const xOf = (i: number) => pad.left + (plotW / Math.max(labels.length - 1, 1)) * i
  const tickFont = handText(pen, 10)

  // Thin the x labels so they never collide on a narrow block.
  const labelStep = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(plotW / 46))))

  return (
    <div className="relative h-full w-full">
      <svg
        width={width}
        height={height - legendH}
        style={{ pointerEvents: interactive ? 'auto' : 'none' }}
        onPointerMove={(e) => {
          if (!labels.length) return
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

        {ticks.map((t, ti) => (
          <g key={t}>
            <Ruled
              pen={pen}
              x1={pad.left}
              x2={pad.left + plotW}
              y1={yOf(t)}
              y2={yOf(t)}
              color={tokens.grid}
              index={ti}
            />
            <text x={pad.left - 8} y={yOf(t) + 3.5} textAnchor="end" fill={tokens.muted} className="tnum" {...tickFont}>
              {tickLabel(t)}
            </text>
          </g>
        ))}

        {pen.sketchy && (
          <>
            <Ruled pen={pen} x1={pad.left} x2={pad.left + plotW} y1={baseline} y2={baseline} color={tokens.muted} width={1.6} index={91} />
            <Ruled pen={pen} x1={pad.left} x2={pad.left} y1={pad.top} y2={baseline} color={tokens.muted} width={1.6} index={92} />
          </>
        )}

        {labels.map((label, i) =>
          i % labelStep === 0 || i === labels.length - 1 ? (
            <text key={label + i} x={xOf(i)} y={baseline + 16} textAnchor="middle" fill={tokens.muted} {...tickFont}>
              {label}
            </text>
          ) : null,
        )}

        {series.map((s, si) => {
          const pts = s.data.slice(0, Math.max(labels.length, s.data.length)).map((v, i) => ({ x: xOf(i), y: yOf(v) }))
          const d = smoothLinePath(pts)
          const color = colorAt(s, si, tokens, theme)
          const last = pts[pts.length - 1]
          return (
            <g key={s.name}>
              {kind === 'area' && pts.length > 1 && (
                <Wash
                  pen={pen}
                  d={
                    pen.sketchy
                      ? `M${pts[0].x},${pts[0].y} ${pts.map((p) => `L${p.x},${p.y}`).join(' ')} L${last.x},${baseline} L${pts[0].x},${baseline} Z`
                      : `${d} L${last.x},${baseline} L${pts[0].x},${baseline} Z`
                  }
                  bbox={{ x: pad.left, y: pad.top, w: plotW, h: plotH }}
                  color={color}
                  gradient={`url(#fill-${si}-${s.name.replace(/\W/g, '')})`}
                  index={si}
                />
              )}
              {/* A scatter says nothing about what happens between readings,
                  so it draws none of it — the dots below carry the series. */}
              {kind !== 'scatter' && <Curve pen={pen} points={pts} smooth={d} color={color} index={si} />}
              {kind === 'scatter' &&
                pts.map((p, pi) => (
                  <Marker
                    key={pi}
                    pen={pen}
                    cx={p.x}
                    cy={p.y}
                    r={4}
                    color={color}
                    ring={tokens.surface}
                    index={si * 13 + pi}
                  />
                ))}
              {last && kind !== 'scatter' && (
                <>
                  <Marker pen={pen} cx={last.x} cy={last.y} r={4.5} color={color} ring={tokens.surface} index={si} />
                  {/* Value at the end of the line — the one label worth showing. */}
                  <text
                    x={last.x + 9}
                    y={last.y + 3.5}
                    fontWeight={600}
                    fill={tokens.primary}
                    className="tnum"
                    {...handText(pen, 11)}
                  >
                    {compactNumber(s.data[s.data.length - 1] ?? 0)}
                  </text>
                </>
              )}
            </g>
          )
        })}

        {hover && (
          <g pointerEvents="none">
            <Ruled
              pen={pen}
              x1={hover.x}
              x2={hover.x}
              y1={pad.top}
              y2={baseline}
              color={tokens.muted}
              opacity={0.4}
              index={hover.index + 41}
            />
            {series.map((s, si) => (
              <Marker
                key={s.name}
                pen={pen}
                cx={hover.x}
                cy={yOf(s.data[hover.index] ?? 0)}
                r={4.5}
                color={colorAt(s, si, tokens, theme)}
                ring={tokens.surface}
                index={si + 60}
              />
            ))}
          </g>
        )}

        <AxisNames
          pen={pen}
          tokens={tokens}
          xTitle={xTitle}
          yTitle={yTitle}
          x={pad.left}
          y={baseline + 31}
          plotW={plotW}
          plotH={plotH}
        />
      </svg>
      <Legend series={series} pen={pen} />
      {hover && <Tooltip hover={hover} width={width} />}
    </div>
  )
}

/* ------------------------------ horizontal ------------------------------ */

/**
 * Bars laid on their side. The one chart where a long category name is not a
 * problem, so the name column is generous and the value rides the bar's end.
 */
function HBarChart({ labels, series, width, height, interactive = true, xTitle, yTitle, pen }: Handed) {
  const [hover, setHover] = useState<Hover | null>(null)
  const tokens = useTokens()
  const theme = useChartTheme()
  const legendH = series.length > 1 ? 22 : 0
  // Turned on its side, the measure runs along the bottom and the categories
  // down the left — so the axis names swap with them.
  const pad = {
    top: 10,
    right: 40,
    bottom: 22 + (yTitle ? 15 : 0),
    left: Math.min(110, Math.max(56, width * 0.26)) + (xTitle ? 12 : 0),
  }
  const plotW = Math.max(10, width - pad.left - pad.right)
  const plotH = Math.max(10, height - pad.top - pad.bottom - legendH)

  const max = Math.max(...series.flatMap((s) => s.data), 1)
  const ticks = niceTicks(0, max, 3)
  const top = ticks[ticks.length - 1] || max
  const xOf = (v: number) => pad.left + (v / top) * plotW
  const band = plotH / Math.max(labels.length, 1)
  const barH = Math.min(MAX_BAR, Math.max(4, (band * 0.62) / series.length - (series.length > 1 ? GAP : 0)))
  const groupH = barH * series.length + GAP * (series.length - 1)
  const tickFont = handText(pen, 10)

  return (
    <div className="relative h-full w-full">
      <svg
        width={width}
        height={height - legendH}
        style={{ pointerEvents: interactive ? 'auto' : 'none' }}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t, ti) => (
          <g key={t}>
            <Ruled pen={pen} x1={xOf(t)} x2={xOf(t)} y1={pad.top} y2={pad.top + plotH} color={tokens.grid} index={ti} />
            <text x={xOf(t)} y={pad.top + plotH + 14} textAnchor="middle" fill={tokens.muted} className="tnum" {...tickFont}>
              {tickLabel(t)}
            </text>
          </g>
        ))}

        {pen.sketchy && (
          <Ruled
            pen={pen}
            x1={pad.left}
            x2={pad.left}
            y1={pad.top}
            y2={pad.top + plotH}
            color={tokens.muted}
            width={1.6}
            index={91}
          />
        )}

        {labels.map((label, i) => {
          const cy = pad.top + band * i + band / 2
          return (
            <g key={label + i}>
              <text
                x={pad.left - 8}
                y={cy + 3.5}
                textAnchor="end"
                fill={tokens.secondary}
                {...handText(pen, 10.5)}
              >
                {label}
              </text>
              {series.map((s, si) => {
                const v = s.data[i] ?? 0
                const w = Math.max(0, (v / top) * plotW)
                if (w <= 0.5) return null
                const y = cy - groupH / 2 + si * (barH + GAP)
                return (
                  <g key={s.name + si}>
                    <Bar
                      pen={pen}
                      x={pad.left}
                      y={y}
                      w={w}
                      h={barH}
                      color={colorAt(s, si, tokens, theme)}
                      radius={4}
                      orient="right"
                      index={i * 7 + si}
                      onPointerMove={(e) => {
                        const box = (e.currentTarget as SVGGraphicsElement).ownerSVGElement!.getBoundingClientRect()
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
                    {series.length === 1 && (
                      <text
                        x={pad.left + w + 7}
                        y={cy + 4}
                        fontWeight={600}
                        fill={tokens.primary}
                        className="tnum"
                        {...handText(pen, 10.5)}
                      >
                        {compactNumber(v)}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          )
        })}

        {yTitle && (
          <text
            x={pad.left + plotW / 2}
            y={height - legendH - 4}
            textAnchor="middle"
            fill={tokens.secondary}
            fontWeight={600}
            {...handText(pen, 10.5)}
          >
            {yTitle}
          </text>
        )}
        {xTitle && (
          <text
            transform={`translate(${11},${pad.top + plotH / 2}) rotate(-90)`}
            textAnchor="middle"
            fill={tokens.secondary}
            fontWeight={600}
            {...handText(pen, 10.5)}
          >
            {xTitle}
          </text>
        )}
      </svg>
      <Legend series={series} pen={pen} />
      {hover && <Tooltip hover={hover} width={width} />}
    </div>
  )
}

/* --------------------------------- radar -------------------------------- */

/**
 * One axis per point, spoked out from the middle, with a closed shape per
 * series. Reads shape rather than magnitude — which is the whole reason to
 * reach for it over a bar chart.
 */
function RadarChart({ labels, series, width, height, pen }: Handed) {
  const tokens = useTokens()
  const theme = useChartTheme()
  const legendH = series.length > 1 ? 22 : 0
  const h = height - legendH
  const cx = width / 2
  const cy = h / 2
  const radius = Math.max(20, Math.min(width, h) / 2 - 26)
  const n = Math.max(labels.length, 3)

  const max = Math.max(...series.flatMap((s) => s.data), 1)
  const ticks = niceTicks(0, max, 3)
  const top = ticks[ticks.length - 1] || max

  const angle = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2
  const at = (i: number, v: number): [number, number] => {
    const r = (Math.max(0, v) / top) * radius
    return [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r]
  }

  return (
    <div className="relative h-full w-full">
      <svg width={width} height={h} style={{ pointerEvents: 'none' }}>
        {/* The web: a ring per tick, then a spoke per point. */}
        {ticks.slice(1).map((t, ti) => (
          <Poly
            key={t}
            pen={pen}
            points={Array.from({ length: n }, (_, i) => at(i, t))}
            color={tokens.grid}
            fill={false}
            width={1}
            index={ti}
          />
        ))}
        {labels.slice(0, n).map((label, i) => {
          const rim = at(i, top)
          const out = [cx + Math.cos(angle(i)) * (radius + 13), cy + Math.sin(angle(i)) * (radius + 13)]
          return (
            <g key={label + i}>
              <Ruled pen={pen} x1={cx} y1={cy} x2={rim[0]} y2={rim[1]} color={tokens.grid} index={i + 20} />
              <text
                x={out[0]}
                y={out[1] + 3.5}
                textAnchor={Math.abs(out[0] - cx) < 6 ? 'middle' : out[0] > cx ? 'start' : 'end'}
                fill={tokens.muted}
                {...handText(pen, 10)}
              >
                {label}
              </text>
            </g>
          )
        })}

        {series.map((s, si) => (
          <Poly
            key={s.name + si}
            pen={pen}
            points={Array.from({ length: n }, (_, i) => at(i, s.data[i] ?? 0))}
            color={colorAt(s, si, tokens, theme)}
            opacity={0.9}
            index={si + 40}
          />
        ))}
      </svg>
      <Legend series={series} pen={pen} />
    </div>
  )
}

/* --------------------------------- funnel ------------------------------- */

/**
 * Stages narrowing down the page, each band as wide as its share of the top
 * of the funnel. Only the first series is plotted — a funnel with two of
 * them is two funnels, and that is two blocks.
 */
function FunnelChart({ labels, series, width, height, pen }: Handed) {
  const tokens = useTokens()
  const theme = useChartTheme()
  const data = series[0]?.data ?? []
  const rows = labels.map((label, i) => ({ label, value: data[i] ?? 0 }))
  const first = rows[0]?.value || 1
  const top = Math.max(...rows.map((r) => r.value), 1)

  const padY = 8
  const bandH = Math.max(8, (height - padY * 2) / Math.max(rows.length, 1))
  const gap = Math.min(6, bandH * 0.18)
  const maxW = width * 0.62
  const cx = width * 0.42
  const widthAt = (v: number) => Math.max(6, (v / top) * maxW)

  return (
    <svg width={width} height={height} style={{ pointerEvents: 'none' }}>
      {rows.map((r, i) => {
        const y = padY + bandH * i
        const wTop = widthAt(r.value)
        const wBottom = widthAt(rows[i + 1]?.value ?? r.value * 0.82)
        const y1 = y + bandH - gap
        const points: [number, number][] = [
          [cx - wTop / 2, y],
          [cx + wTop / 2, y],
          [cx + wBottom / 2, y1],
          [cx - wBottom / 2, y1],
        ]
        const color = colorAt(series[0] ?? { name: '', data: [] }, i, tokens, theme)
        return (
          <g key={r.label + i}>
            <Poly pen={pen} points={points} color={color} index={i} />
            <text
              x={cx + maxW / 2 + 10}
              y={y + bandH / 2 - 2}
              fill={tokens.secondary}
              {...handText(pen, 10.5)}
            >
              {r.label}
            </text>
            <text
              x={cx + maxW / 2 + 10}
              y={y + bandH / 2 + 11}
              fontWeight={600}
              fill={tokens.primary}
              className="tnum"
              {...handText(pen, 11)}
            >
              {compactNumber(r.value)}
              {i > 0 && (
                <tspan fill={tokens.muted} fontWeight={400}>
                  {` · ${Math.round((r.value / first) * 100)}%`}
                </tspan>
              )}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/* --------------------------------- donut -------------------------------- */

function Donut({ labels, series, width, height, interactive = true, pen, solid }: Handed & { solid?: boolean }) {
  const [active, setActive] = useState<number | null>(null)
  const tokens = useTokens()
  const data = series[0]?.data ?? []
  const total = data.reduce((a, b) => a + b, 0) || 1
  const size = Math.min(width, height - 8)
  const cx = size / 2
  const cy = size / 2
  const radius = size / 2 - 12
  // A pie is a donut with no hole — same marks, same hover, one number apart.
  const thickness = solid ? radius : Math.max(14, radius * 0.34)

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
          <Slice
            key={a.label + i}
            pen={pen}
            cx={cx}
            cy={cy}
            radius={radius}
            thickness={thickness}
            a0={a.a0}
            a1={a.a1}
            color={a.color}
            opacity={active === null || active === i ? 1 : 0.35}
            index={i}
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
          />
        ))}
        {/* A pie has no middle to write in — its numbers live in the table. */}
        {!solid && (
          <>
            <text x={cx} y={cy - 4} textAnchor="middle" fill={tokens.secondary} {...handText(pen, 11)}>
              {active === null ? 'Total' : arcs[active].label}
            </text>
            <text
              x={cx}
              y={cy + 15}
              textAnchor="middle"
              fontWeight={700}
              fill={tokens.primary}
              className="tnum"
              {...handText(pen, 18)}
            >
              {active === null ? compactNumber(total) : `${Math.round((arcs[active].value / total) * 100)}%`}
            </text>
          </>
        )}
      </svg>

      {/* The legend doubles as the value table — the contrast-relief the
          palette check requires for the lighter hues. */}
      <div className="min-w-0 flex-1 space-y-1.5">
        {arcs.map((a, i) => (
          <div
            key={a.label + i}
            className="flex items-center gap-2"
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
            style={{ pointerEvents: interactive ? 'auto' : 'none' }}
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
              style={{ background: a.color, transform: pen.sketchy ? 'rotate(-6deg)' : undefined }}
            />
            <span
              className={`flex-1 truncate text-[12px] text-[var(--color-ink-500)] ${pen.sketchy ? 'hand' : ''}`}
              style={pen.sketchy ? { fontSize: 14 } : undefined}
            >
              {a.label}
            </span>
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
function Gauge({ series, width, height, accent, centerLabel, centerValue, pen }: Handed) {
  const tokens = useTokens()
  const theme = useChartTheme()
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
        {/* The track stays a flat wash in both hands — hatching it as well
            would leave the reader two shaded rings and no filled arc. */}
        <path
          d={arcPath(cx, cy, radius, thickness, 0, Math.PI * 1.9999)}
          fill={withAlpha(tint, theme === 'dark' ? 0.22 : 0.14)}
        />
        {ratio > 0.001 && (
          <Slice
            pen={pen}
            cx={cx}
            cy={cy}
            radius={radius}
            thickness={thickness}
            a0={start}
            a1={end}
            color={tint}
            index={3}
          />
        )}
        <text x={cx} y={cy - 6} textAnchor="middle" fill={tokens.secondary} {...handText(pen, 12)}>
          {centerLabel ?? 'Active'}
        </text>
        <text
          x={cx}
          y={cy + 20}
          textAnchor="middle"
          fontWeight={700}
          fill={tokens.primary}
          className="tnum"
          {...handText(pen, 26)}
        >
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
  sketchy = true,
  seed = 7,
  roughness = 1,
}: {
  data: number[]
  width: number
  height: number
  color: string
  sketchy?: boolean
  seed?: number
  roughness?: number
}) {
  const tokens = useTokens()
  const theme = useChartTheme()
  const tint = themed(color, theme)
  if (data.length < 2) return null
  const pen: Pen = { sketchy, seed, roughness, animate: sketchy }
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
  const floor = `${sketchy ? `M${pts[0].x},${pts[0].y} ${pts.map((p) => `L${p.x},${p.y}`).join(' ')}` : d} L${last.x},${height} L${pts[0].x},${height} Z`

  return (
    <svg width={width} height={height} className="overflow-visible" style={{ pointerEvents: 'none' }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tint} stopOpacity={0.2} />
          <stop offset="100%" stopColor={tint} stopOpacity={0} />
        </linearGradient>
      </defs>
      <Wash
        pen={pen}
        d={floor}
        bbox={{ x: 0, y: 0, w: width, h: height }}
        color={tint}
        gradient={`url(#${gid})`}
      />
      <Curve pen={pen} points={pts} smooth={d} color={tint} />
      <Marker pen={pen} cx={last.x} cy={last.y} r={3} color={tint} ring={tokens.surface} />
    </svg>
  )
}
