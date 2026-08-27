/** Axis helpers: clean ticks and readable tick labels. */

/**
 * Round tick values spanning [min, max]. The last tick is always at or above
 * `max` — stopping below it would let a bar overshoot the plot and take its
 * value label off the top of the chart.
 */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) return [min, min + 1]
  const span = max - min
  const rawStep = span / Math.max(1, count)
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const norm = rawStep / mag
  const step = (norm >= 7.5 ? 10 : norm >= 3.5 ? 5 : norm >= 1.5 ? 2 : 1) * mag
  const start = Math.floor(min / step) * step
  const out: number[] = []
  for (let v = start, guard = 0; guard < 64; v += step, guard++) {
    out.push(Math.round(v * 1e6) / 1e6)
    if (v >= max - step * 1e-9) break
  }
  return out
}

export function tickLabel(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1_000_000) return `${trim(v / 1_000_000)}M`
  if (abs >= 1000) return `${trim(v / 1000)}K`
  return v.toLocaleString('en-US', { maximumFractionDigits: abs < 10 ? 1 : 0 })
}

const trim = (v: number) => String(Math.round(v * 10) / 10)

/** Catmull-Rom -> cubic Bézier, so line charts curve without overshooting. */
export function smoothLinePath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  if (points.length === 2) return `M${points[0].x},${points[0].y} L${points[1].x},${points[1].y}`
  let d = `M${points[0].x},${points[0].y}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const t = 0.22
    d += ` C${p1.x + (p2.x - p0.x) * t},${p1.y + (p2.y - p0.y) * t} ${p2.x - (p3.x - p1.x) * t},${
      p2.y - (p3.y - p1.y) * t
    } ${p2.x},${p2.y}`
  }
  return d
}

export function arcPath(
  cx: number,
  cy: number,
  radius: number,
  thickness: number,
  startAngle: number,
  endAngle: number,
): string {
  const outer = radius
  const inner = radius - thickness
  const large = endAngle - startAngle > Math.PI ? 1 : 0
  const x0 = cx + Math.cos(startAngle) * outer
  const y0 = cy + Math.sin(startAngle) * outer
  const x1 = cx + Math.cos(endAngle) * outer
  const y1 = cy + Math.sin(endAngle) * outer
  const x2 = cx + Math.cos(endAngle) * inner
  const y2 = cy + Math.sin(endAngle) * inner
  const x3 = cx + Math.cos(startAngle) * inner
  const y3 = cy + Math.sin(startAngle) * inner
  return [
    `M${x0},${y0}`,
    `A${outer},${outer} 0 ${large} 1 ${x1},${y1}`,
    `L${x2},${y2}`,
    `A${inner},${inner} 0 ${large} 0 ${x3},${y3}`,
    'Z',
  ].join(' ')
}
