/* ------------------------------------------------------------------ *
 * Chart marks, in two hands.
 *
 * Every chart body draws through these, never through raw <path>, so a
 * chart has exactly one switch between the ruled hand and the drawn one.
 * The drawn hand is the same maths the rectangle and ellipse tools use —
 * `lib/sketch` — so a bar on a chart and a rectangle someone scrawled
 * beside it come off the same pen: two overlaid passes, seeded wobble,
 * hachure fill.
 *
 * Seeds are derived from the element id and the mark's own index, so the
 * wobble is stable across re-renders, themes and reloads.
 * ------------------------------------------------------------------ */

import { useId, useMemo } from 'react'
import { hatch, sketch, type Pt } from '../lib/sketch'
import { arcPath } from './scale'

export interface Pen {
  /** False falls back to the ruled marks the clean charts always had. */
  sketchy: boolean
  /** Base seed for the whole chart — usually derived from the element id. */
  seed: number
  /** 0 is a ruler, 1 a relaxed hand, 2 loose. Matches the shape tools. */
  roughness: number
  /** Lay the ink down on mount instead of switching it on. */
  animate: boolean
}

export const CLEAN_PEN: Pen = { sketchy: false, seed: 7, roughness: 0, animate: false }

/** Hand lettering, so the labels belong to the same drawing as the marks. */
export const handText = (pen: Pen, size: number) =>
  pen.sketchy
    ? { fontFamily: "var(--font-hand)", fontSize: Math.round(size * 1.28) }
    : { fontSize: size }

/**
 * Paint a list of `d` strings as one stroked gesture.
 *
 * `draw` lays the ink down rather than switching it on: `pathLength=1`
 * normalises every stroke so one dash pattern animates them all, and the
 * per-mark delay makes a chart arrive the way it would be drawn — axes,
 * then marks, left to right. It plays once, on mount; editing the data
 * after that updates the drawing in place rather than redrawing it.
 */
function Ink({
  d,
  color,
  width,
  opacity,
  draw,
  delay = 0,
}: {
  d: string[]
  color: string
  width: number
  opacity?: number
  draw?: boolean
  delay?: number
}) {
  return (
    <>
      {d.map((path, i) => (
        <path
          key={i}
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={opacity}
          pathLength={draw ? 1 : undefined}
          strokeDasharray={draw ? '1 1' : undefined}
          className={draw ? 'ink-draw' : undefined}
          // Passes of the same mark follow each other, so the second pass
          // reads as going back over the first rather than racing it.
          style={draw ? { animationDelay: `${delay + i * 0.06}s` } : undefined}
        />
      ))}
    </>
  )
}

/** Mark n of a chart starts drawing here — capped so a wide chart still lands. */
export const stagger = (index: number) => Math.min(index * 0.035, 0.5)

/* --------------------------------- rules -------------------------------- */

/** A gridline or an axis. Sketchy rules get one pass — two reads as a scribble. */
export function Ruled({
  pen,
  x1,
  y1,
  x2,
  y2,
  color,
  width = 1,
  index = 0,
  opacity,
}: {
  pen: Pen
  x1: number
  y1: number
  x2: number
  y2: number
  color: string
  width?: number
  index?: number
  opacity?: number
}) {
  const d = useMemo(
    () =>
      pen.sketchy
        ? sketch([[x1, y1], [x2, y2]], {
            passes: 1,
            roughness: pen.roughness * 0.7,
            seed: pen.seed + index * 37,
          })
        : null,
    [pen.sketchy, pen.roughness, pen.seed, index, x1, y1, x2, y2],
  )
  if (!d) {
    return <line x1={x1} x2={x2} y1={y1} y2={y2} stroke={color} strokeWidth={width} opacity={opacity} />
  }
  return <Ink d={d} color={color} width={width} opacity={opacity} draw={pen.animate} delay={stagger(index)} />
}

/* ---------------------------------- bars -------------------------------- */

/**
 * One bar. Ruled: a rounded data-end squared off at the baseline. Drawn: a
 * sketched box with hachure through it, exactly like a filled rectangle on
 * the board.
 */
export function Bar({
  pen,
  x,
  y,
  w,
  h,
  color,
  radius,
  orient = 'up',
  index = 0,
  onPointerMove,
}: {
  pen: Pen
  x: number
  y: number
  w: number
  h: number
  color: string
  radius: number
  /** Which end is the data end — the one the ruled hand rounds off. */
  orient?: 'up' | 'right'
  index?: number
  onPointerMove?: (e: React.PointerEvent) => void
}) {
  const drawn = useMemo(() => {
    if (!pen.sketchy) return null
    const seed = pen.seed + index * 101
    const r = pen.roughness
    return {
      outline: sketch(
        [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
        { closed: true, passes: 2, roughness: r, seed },
      ),
      // A hair inset, so the hachure reads as inside the box, not through it.
      fill: hatch(x + 1.5, y + 1.5, Math.max(1, w - 3), Math.max(1, h - 3), Math.max(6, w / 3.2), {
        seed: seed + 17,
      }),
    }
  }, [pen.sketchy, pen.seed, pen.roughness, index, x, y, w, h])

  if (!drawn) {
    const r =
      orient === 'right' ? Math.min(radius, w, h / 2) : Math.min(radius, h, w / 2)
    const d =
      orient === 'right'
        ? // Rounded at the data end, square where it meets the axis.
          `M${x},${y} h${w - r} a${r},${r} 0 0 1 ${r},${r} v${h - r * 2} a${r},${r} 0 0 1 ${-r},${r} h${-(w - r)} Z`
        : `M${x},${y + r} a${r},${r} 0 0 1 ${r},${-r} h${w - r * 2} a${r},${r} 0 0 1 ${r},${r} v${h - r} h${-w} Z`
    return <path d={d} fill={color} onPointerMove={onPointerMove} />
  }

  return (
    <g onPointerMove={onPointerMove}>
      {/* An invisible hit box: hachure alone leaves gaps a pointer falls through. */}
      <rect x={x} y={y} width={w} height={h} fill="transparent" />
      <Ink d={drawn.outline} color={color} width={1.6} draw={pen.animate} delay={stagger(index)} />
      <Ink d={drawn.fill} color={color} width={1.1} opacity={0.62} draw={pen.animate} delay={stagger(index) + 0.1} />
    </g>
  )
}

/* --------------------------------- lines -------------------------------- */

/**
 * A series line. The ruled hand gets the Catmull-Rom smoothing; the drawn one
 * goes point to point, because that is what a hand does when it joins up
 * readings on a grid.
 */
export function Curve({
  pen,
  points,
  smooth,
  color,
  width = 2,
  index = 0,
}: {
  pen: Pen
  points: { x: number; y: number }[]
  /** Pre-smoothed `d`, used by the ruled hand. */
  smooth: string
  color: string
  width?: number
  index?: number
}) {
  const d = useMemo(
    () =>
      pen.sketchy && points.length > 1
        ? sketch(points.map((p) => [p.x, p.y] as Pt), {
            passes: 2,
            roughness: pen.roughness * 0.9,
            seed: pen.seed + index * 211,
          })
        : null,
    [pen.sketchy, pen.roughness, pen.seed, index, points],
  )
  if (!d) return <path d={smooth} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
  return <Ink d={d} color={color} width={width} draw={pen.animate} delay={stagger(index)} />
}

/**
 * The wash under a line. Ruled: a gradient. Drawn: hachure clipped to the same
 * region, which is how a filled area looks when someone shades it in.
 */
export function Wash({
  pen,
  d,
  bbox,
  color,
  gradient,
  index = 0,
}: {
  pen: Pen
  /** Closed region to fill. */
  d: string
  bbox: { x: number; y: number; w: number; h: number }
  color: string
  /** Gradient url for the ruled hand. */
  gradient: string
  index?: number
}) {
  const clipId = useId().replace(/:/g, '')
  const lines = useMemo(
    () =>
      pen.sketchy
        ? hatch(bbox.x, bbox.y, bbox.w, bbox.h, 14, { seed: pen.seed + index * 313 })
        : null,
    [pen.sketchy, pen.seed, index, bbox.x, bbox.y, bbox.w, bbox.h],
  )
  if (!lines) return <path d={d} fill={gradient} />
  return (
    <>
      <clipPath id={clipId}>
        <path d={d} />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <Ink d={lines} color={color} width={1} opacity={0.3} draw={pen.animate} delay={0.16} />
      </g>
    </>
  )
}

/* -------------------------------- markers ------------------------------- */

/** The dot at the end of a line, or on the hover crosshair. */
export function Marker({
  pen,
  cx,
  cy,
  r,
  color,
  ring,
  index = 0,
}: {
  pen: Pen
  cx: number
  cy: number
  r: number
  color: string
  ring: string
  index?: number
}) {
  const d = useMemo(() => {
    if (!pen.sketchy) return null
    const seed = pen.seed + index * 419
    const pts: Pt[] = Array.from({ length: 13 }, (_, i) => {
      const t = (i / 12) * Math.PI * 2
      return [cx + Math.cos(t) * r, cy + Math.sin(t) * r]
    })
    return sketch(pts, { closed: true, passes: 2, roughness: pen.roughness * 0.5, seed })
  }, [pen.sketchy, pen.roughness, pen.seed, index, cx, cy, r])

  if (!d) return <circle cx={cx} cy={cy} r={r} fill={color} stroke={ring} strokeWidth={2} />
  return (
    <>
      <circle cx={cx} cy={cy} r={r + 1} fill={ring} />
      <path d={d[0]} fill={color} />
      <Ink d={d} color={color} width={1.4} draw={pen.animate} delay={stagger(index)} />
    </>
  )
}

/* --------------------------------- arcs --------------------------------- */

/** A donut slice or a gauge sweep, as a ring segment between two angles. */
export function Slice({
  pen,
  cx,
  cy,
  radius,
  thickness,
  a0,
  a1,
  color,
  opacity = 1,
  index = 0,
  onPointerEnter,
  onPointerLeave,
}: {
  pen: Pen
  cx: number
  cy: number
  radius: number
  thickness: number
  a0: number
  a1: number
  color: string
  opacity?: number
  index?: number
  onPointerEnter?: () => void
  onPointerLeave?: () => void
}) {
  const clipId = useId().replace(/:/g, '')
  const path = arcPath(cx, cy, radius, thickness, a0, a1)

  const drawn = useMemo(() => {
    if (!pen.sketchy) return null
    const seed = pen.seed + index * 523
    const inner = radius - thickness
    const steps = Math.max(6, Math.round(Math.abs(a1 - a0) * 14))
    const pts: Pt[] = []
    for (let i = 0; i <= steps; i++) {
      const t = a0 + ((a1 - a0) * i) / steps
      pts.push([cx + Math.cos(t) * radius, cy + Math.sin(t) * radius])
    }
    for (let i = steps; i >= 0; i--) {
      const t = a0 + ((a1 - a0) * i) / steps
      pts.push([cx + Math.cos(t) * inner, cy + Math.sin(t) * inner])
    }
    return {
      outline: sketch(pts, { closed: true, passes: 1, roughness: pen.roughness * 0.85, seed }),
      fill: hatch(cx - radius, cy - radius, radius * 2, radius * 2, 9, { seed: seed + 29 }),
    }
  }, [pen.sketchy, pen.roughness, pen.seed, index, cx, cy, radius, thickness, a0, a1])

  if (!drawn) {
    return (
      <path
        d={path}
        fill={color}
        opacity={opacity}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
      />
    )
  }

  return (
    <g opacity={opacity} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <path d={path} fill="transparent" />
      <clipPath id={clipId}>
        <path d={path} />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <Ink d={drawn.fill} color={color} width={1.4} opacity={0.6} draw={pen.animate} delay={stagger(index) + 0.1} />
      </g>
      <Ink d={drawn.outline} color={color} width={1.5} draw={pen.animate} delay={stagger(index)} />
    </g>
  )
}

/* --------------------------------- frame -------------------------------- */

/**
 * The card edge, drawn rather than ruled. Sits behind the block's content and
 * takes no pointer events — the picker still owns the rectangle.
 */
export function HandFrame({ w, h, seed, roughness = 1, color, top = 0 }: {
  w: number
  h: number
  seed: number
  roughness?: number
  color: string
  /** Start the box further down, leaving what is above it unboxed. */
  top?: number
}) {
  const d = useMemo(
    () =>
      sketch(
        [[2, top + 2], [w - 2, top + 2], [w - 2, h - 2], [2, h - 2]] as Pt[],
        { closed: true, passes: 2, roughness: roughness * 0.7, seed: seed + 5 },
      ),
    [w, h, top, seed, roughness],
  )
  return (
    <svg
      className="pointer-events-none absolute inset-0"
      width={w}
      height={h}
      style={{ overflow: 'visible' }}
      aria-hidden
    >
      <Ink d={d} color={color} width={1.6} />
    </svg>
  )
}

/* -------------------------------- polygons ------------------------------ */

/**
 * A closed hand-drawn shape with optional hachure through it — the mark
 * behind a funnel's bands and a radar's series. Fills are clipped to the
 * true outline, so the shading stops where the shape does.
 */
export function Poly({
  pen,
  points,
  color,
  fill = true,
  width = 1.6,
  opacity = 1,
  index = 0,
}: {
  pen: Pen
  points: Pt[]
  color: string
  /** False leaves the shape empty — a radar web ring, say. */
  fill?: boolean
  width?: number
  opacity?: number
  index?: number
}) {
  const clipId = useId().replace(/:/g, '')
  const solid = `M${points.map((p) => `${p[0]},${p[1]}`).join(' L')} Z`

  const drawn = useMemo(() => {
    if (!pen.sketchy || points.length < 3) return null
    const seed = pen.seed + index * 617
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    return {
      outline: sketch(points, { closed: true, passes: 2, roughness: pen.roughness * 0.8, seed }),
      fill: fill
        ? hatch(x, y, Math.max(1, Math.max(...xs) - x), Math.max(1, Math.max(...ys) - y), 9, {
            seed: seed + 23,
          })
        : null,
    }
  }, [pen.sketchy, pen.roughness, pen.seed, index, points, fill])

  if (!drawn) {
    return (
      <path
        d={solid}
        fill={fill ? color : 'none'}
        stroke={fill ? 'none' : color}
        strokeWidth={fill ? undefined : width}
        opacity={opacity}
      />
    )
  }

  return (
    <g opacity={opacity}>
      {drawn.fill && (
        <>
          <clipPath id={clipId}>
            <path d={solid} />
          </clipPath>
          <g clipPath={`url(#${clipId})`}>
            <Ink
              d={drawn.fill}
              color={color}
              width={1.2}
              opacity={0.55}
              draw={pen.animate}
              delay={stagger(index) + 0.1}
            />
          </g>
        </>
      )}
      <Ink d={drawn.outline} color={color} width={width} draw={pen.animate} delay={stagger(index)} />
    </g>
  )
}

/**
 * A single drawn rule, for the places a DOM block wants one — under a table
 * header, between two rows. Positioned by the caller, inert to the pointer.
 */
export function HandRule({
  w,
  seed,
  color,
  roughness = 1,
  className,
}: {
  w: number
  seed: number
  color: string
  roughness?: number
  className?: string
}) {
  const d = useMemo(
    () => sketch([[0, 2], [w, 2]] as Pt[], { passes: 1, roughness: roughness * 0.7, seed }),
    [w, seed, roughness],
  )
  return (
    <svg className={`pointer-events-none ${className ?? ''}`} width={w} height={4} style={{ overflow: 'visible' }} aria-hidden>
      <Ink d={d} color={color} width={1.4} />
    </svg>
  )
}

/* --------------------------------- grid --------------------------------- */

/**
 * The ruling of a table, drawn rather than ruled.
 *
 * The caller measures the real DOM — column edges, row tops, the line under
 * the header — and hands the offsets over, so the ink lands exactly where the
 * cells already are and stays put when the text reflows. Interior rules get a
 * single light pass; the header rule gets two, because that is the one line a
 * hand goes back over.
 */
export function HandGrid({
  w,
  h,
  xs,
  ys,
  headerY,
  seed,
  roughness = 1,
  color,
}: {
  w: number
  h: number
  /** Interior column edges, left to right. */
  xs: number[]
  /** Interior row edges, top to bottom — the header rule excluded. */
  ys: number[]
  /** The rule under the column names, or null when there is none. */
  headerY: number | null
  seed: number
  roughness?: number
  color: string
}) {
  const ink = useMemo(() => {
    const r = roughness * 0.7
    return {
      cols: xs.map((x, i) =>
        sketch([[x, 3], [x, h - 3]] as Pt[], { passes: 1, roughness: r, seed: seed + 907 + i * 71 }),
      ),
      rows: ys.map((y, i) =>
        sketch([[3, y], [w - 3, y]] as Pt[], { passes: 1, roughness: r, seed: seed + 401 + i * 53 }),
      ),
      head:
        headerY == null
          ? null
          : sketch([[2, headerY], [w - 2, headerY]] as Pt[], {
              passes: 2,
              roughness: roughness * 0.6,
              seed: seed + 61,
            }),
    }
  }, [w, h, xs, ys, headerY, seed, roughness])

  return (
    <svg
      className="pointer-events-none absolute top-0 left-0"
      width={w}
      height={h}
      style={{ overflow: 'visible' }}
      aria-hidden
    >
      {ink.cols.map((d, i) => (
        <Ink key={`c${i}`} d={d} color={color} width={1.2} opacity={0.72} />
      ))}
      {ink.rows.map((d, i) => (
        <Ink key={`r${i}`} d={d} color={color} width={1.2} opacity={0.72} />
      ))}
      {ink.head && <Ink d={ink.head} color={color} width={1.5} />}
    </svg>
  )
}
