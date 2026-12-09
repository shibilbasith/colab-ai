/* ------------------------------------------------------------------ *
 * Hand-drawn geometry, emitted as SVG path data.
 *
 * The board paints its ink into a canvas (`src/canvas/rough.ts`). The
 * landing page needs the same hand on paths it can animate, colour with
 * CSS and scale to any display — so the wobble maths here is the maths
 * there: a cubic that leaves the ruler line in the middle of a segment
 * and comes back to it, jittered by the same seeded LCG. Only the output
 * differs. Same seed, same sketch, every load.
 * ------------------------------------------------------------------ */

import { makeRng } from './rng'

export type Pt = [number, number]

export interface SketchOptions {
  /** 0 is a ruler; 1 is a relaxed hand; above 2 it starts to look drunk. */
  roughness?: number
  seed?: number
  /** Pen passes. Two is what reads as ink; one reads as a mistake. */
  passes?: number
  closed?: boolean
}

/** Peak wander of one pass, before roughness scales it. Matches rough.ts. */
const MAX_OFFSET = 2
/** How far a stroke bows away from the ruler line on its way across. */
const BOWING = 2

const round = (n: number) => Math.round(n * 100) / 100

/**
 * One pen pass over a straight segment, appended to `d`.
 *
 * `overlay` halves the end offsets so the second pass tracks the first
 * instead of drawing a shape of its own.
 */
function pass(
  d: string[],
  [x1, y1]: Pt,
  [x2, y2]: Pt,
  roughness: number,
  rand: () => number,
  overlay: boolean,
  move: boolean,
) {
  const lenSq = (x1 - x2) ** 2 + (y1 - y2) ** 2
  const len = Math.sqrt(lenSq)
  // A long stroke is steadier than a short one; the wander saturates.
  const gain = len < 200 ? 1 : len > 500 ? 0.4 : -0.0016668 * len + 1.233334
  let offset = MAX_OFFSET
  if (offset * offset * 100 > lenSq) offset = len / 10
  const jitter = (m: number) => roughness * gain * (rand() * 2 - 1) * m
  const half = offset / 2
  const ends = overlay ? half : offset
  const diverge = 0.2 + rand() * 0.2
  const bowX = jitter((BOWING * MAX_OFFSET * (y2 - y1)) / 200)
  const bowY = jitter((BOWING * MAX_OFFSET * (x1 - x2)) / 200)

  if (move) d.push(`M${round(x1 + jitter(ends))} ${round(y1 + jitter(ends))}`)
  d.push(
    `C${round(bowX + x1 + (x2 - x1) * diverge + jitter(half))} ${round(bowY + y1 + (y2 - y1) * diverge + jitter(half))}` +
      ` ${round(bowX + x1 + (x2 - x1) * diverge * 2 + jitter(half))} ${round(bowY + y1 + (y2 - y1) * diverge * 2 + jitter(half))}` +
      ` ${round(x2 + jitter(ends))} ${round(y2 + jitter(ends))}`,
  )
}

/** Trace a polyline in `passes` sketchy overlays — one `d` string each. */
export function sketch(pts: Pt[], o: SketchOptions = {}): string[] {
  const { roughness = 1, seed = 7, passes = 2, closed = false } = o
  if (pts.length < 2) return []

  const out: string[] = []
  for (let p = 0; p < passes; p++) {
    const rand = makeRng(seed + p * 977)
    const d: string[] = []
    const n = closed ? pts.length : pts.length - 1
    for (let i = 0; i < n; i++) {
      pass(d, pts[i], pts[(i + 1) % pts.length], roughness, rand, p > 0, i === 0)
    }
    out.push(d.join(''))
  }
  return out
}

/* ------------------------------ primitives ----------------------------- */

export const line = (x1: number, y1: number, x2: number, y2: number, o?: SketchOptions) =>
  sketch([[x1, y1], [x2, y2]], o)

export const rect = (x: number, y: number, w: number, h: number, o?: SketchOptions) =>
  sketch([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { closed: true, ...o })

/**
 * An arc of an ellipse, sampled into a polyline.
 *
 * Angles are turns, not radians, because everything that calls this thinks
 * in turns: a ring is 0→1, and the loop someone scrawls around a word
 * overshoots to about 1.1 and starts a little before the top.
 */
export function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from = 0,
  to = 1,
  o: SketchOptions = {},
): string[] {
  const steps = Math.max(12, Math.round(Math.abs(to - from) * 44))
  const rand = makeRng((o.seed ?? 7) + 131)
  const pts: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const t = (from + ((to - from) * i) / steps) * Math.PI * 2
    // Breathe the radius a little so the loop is not a machine's ellipse.
    const wob = 1 + (rand() - 0.5) * 0.05 * (o.roughness ?? 1)
    pts.push([cx + Math.cos(t) * rx * wob, cy + Math.sin(t) * ry * wob])
  }
  return sketch(pts, { passes: 1, ...o })
}

export const ellipse = (cx: number, cy: number, rx: number, ry: number, o?: SketchOptions) =>
  arc(cx, cy, rx, ry, 0, 1, o)

/** The loop drawn round a word: starts left of top, closes past where it began. */
export const lasso = (cx: number, cy: number, rx: number, ry: number, o?: SketchOptions) =>
  arc(cx, cy, rx, ry, -0.62, 0.5, { roughness: 1.1, passes: 1, ...o })

/**
 * An underline that swoops: two passes that diverge slightly, the way a pen
 * does when someone goes back over a word to press the point home.
 */
export function underline(x: number, y: number, w: number, o: SketchOptions = {}): string[] {
  const seed = o.seed ?? 7
  const dip = Math.min(6, w * 0.03)
  // Both passes bow the same way, a hair apart, the way a pen does when
  // someone goes back over a word rather than ruling a second line under it.
  const bow = (k: number): Pt[] => [
    [x, y + k],
    [x + w * 0.3, y + k + dip],
    [x + w * 0.68, y + k + dip * 0.72],
    [x + w, y + k + dip * 0.16],
  ]
  return [
    ...sketch(bow(0), { roughness: 0.85, passes: 1, seed }),
    ...sketch(bow(3.4), { roughness: 1, passes: 1, seed: seed + 41 }),
  ]
}

/**
 * An arrow: the run, then two barbs off the last heading. Returned as one
 * list so a caller can animate the whole thing as a single gesture.
 */
export function arrow(pts: Pt[], o: SketchOptions = {}): string[] {
  const shaft = sketch(pts, o)
  const [tx, ty] = pts[pts.length - 1]
  const [px, py] = pts[pts.length - 2]
  const heading = Math.atan2(ty - py, tx - px)
  const size = Math.min(15, Math.hypot(tx - px, ty - py) * 0.45)
  const barb = (spread: number): Pt => [
    tx - Math.cos(heading + spread) * size,
    ty - Math.sin(heading + spread) * size,
  ]
  return [
    ...shaft,
    ...sketch([barb(0.42), [tx, ty], barb(-0.42)], { passes: 1, roughness: 0.8, ...o, seed: (o.seed ?? 7) + 313 }),
  ]
}

/** A curve through three points — the hand-drawn pointer that links a note to a thing. */
export const curve = (from: Pt, via: Pt, to: Pt, o?: SketchOptions) => sketch([from, via, to], o)

/** A tick, for the places a list wants one that is not a font glyph. */
export const check = (x: number, y: number, s = 12, o?: SketchOptions) =>
  sketch([[x, y + s * 0.5], [x + s * 0.36, y + s * 0.88], [x + s, y]], { passes: 1, roughness: 0.7, ...o })

/** A little burst — four crossing strokes, for marking something new. */
export function sparkle(cx: number, cy: number, r = 10, o: SketchOptions = {}): string[] {
  const seed = o.seed ?? 7
  return [0, 1, 2, 3].flatMap((i) => {
    const t = (i / 4) * Math.PI + Math.PI / 8
    const k = i % 2 ? r * 0.62 : r
    return sketch([[cx - Math.cos(t) * k, cy - Math.sin(t) * k], [cx + Math.cos(t) * k, cy + Math.sin(t) * k]], {
      passes: 1,
      roughness: 0.8,
      seed: seed + i * 57,
    })
  })
}

/** Hatching inside a box — the shorthand for "this bit is shaded in". */
export function hatch(x: number, y: number, w: number, h: number, gap = 9, o: SketchOptions = {}): string[] {
  const out: string[] = []
  const seed = o.seed ?? 7
  for (let i = 0, k = -h; k < w; k += gap, i++) {
    out.push(...sketch([[x + Math.max(0, k), y + Math.max(0, -k)], [x + Math.min(w, k + h), y + Math.min(h, w - k)]], {
      passes: 1,
      roughness: 0.6,
      seed: seed + i * 19,
    }))
  }
  return out
}

/** One pass across a line of text, tilted a hair, for a todo that is done. */
export const strike = (x: number, y: number, w: number, o?: SketchOptions) =>
  sketch([[x, y + 1], [x + w * 0.55, y - 0.5], [x + w, y + 1.5]], { passes: 1, roughness: 1.2, ...o })

/* ------------------------------- connectors ----------------------------- */

/**
 * The points of an orthogonal connector that leaves `from` downward, runs
 * along `gutterX` (the gutter) and enters `to` from the left, keeping the
 * board's elbow clearance (22) off each end. Feed the result to `arrow()`.
 */
export function elbow(from: Pt, to: Pt, o: { clearance?: number; gutterX: number }): Pt[] {
  const c = o.clearance ?? 22
  return [from, [from[0], from[1] + c], [o.gutterX, from[1] + c], [o.gutterX, to[1]], [to[0] - c, to[1]], to]
}

/**
 * Round every interior corner of a polyline with three points on a quarter
 * arc of radius `r` — the product's rounded elbows. The radius is clamped to
 * half of the shorter adjacent segment so two corners on one short run never
 * cross, and a point on a straight run is left where it is.
 *
 * Bending before sketching matters for a different reason too: a straight
 * run of 500px or more saturates the wander in `pass()`, which is what keeps
 * a long connector steady instead of drunk.
 */
export function bend(pts: Pt[], r = 14): Pt[] {
  if (pts.length < 3) return pts
  const out: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i]
    const [ax, ay] = pts[i - 1]
    const [bx, by] = pts[i + 1]
    const la = Math.hypot(ax - px, ay - py)
    const lb = Math.hypot(bx - px, by - py)
    const cross = (ax - px) * (by - py) - (ay - py) * (bx - px)
    if (la === 0 || lb === 0 || Math.abs(cross) < 1e-6) {
      out.push(pts[i])
      continue
    }
    const k = Math.min(r, la / 2, lb / 2)
    const ua: Pt = [(ax - px) / la, (ay - py) / la]
    const ub: Pt = [(bx - px) / lb, (by - py) / lb]
    // Tangent points sit `k` back along each segment; the arc's midpoint sits
    // on the bisector, short of the centre by one radius. For the right angles
    // an elbow makes, the radius is exactly `k`.
    const half = Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1]))) / 2
    const radius = k * Math.tan(half)
    const mid = radius / Math.sin(half) - radius
    const bl = Math.hypot(ua[0] + ub[0], ua[1] + ub[1])
    out.push(
      [px + ua[0] * k, py + ua[1] * k],
      [px + ((ua[0] + ub[0]) / bl) * mid, py + ((ua[1] + ub[1]) / bl) * mid],
      [px + ub[0] * k, py + ub[1] * k],
    )
  }
  out.push(pts[pts.length - 1])
  return out
}

/* ------------------------------ pressure ink ---------------------------- */

/**
 * A freehand stroke as a filled outline rather than a stroked line, so it can
 * taper: thin where the pen lands, full through the middle, thin as it lifts.
 * Returns one closed `d` — the caller fills it, it does not stroke it.
 */
export function ribbon(pts: Pt[], size = 9, o: SketchOptions = {}): string {
  const n = pts.length
  if (n < 2) return ''
  const rand = makeRng((o.seed ?? 7) + 991)

  const radii = pts.map((_, i) => {
    const t = i / (n - 1)
    const press = Math.min(1, t / 0.16) * Math.min(1, (1 - t) / 0.28)
    return (size / 2) * (0.22 + 0.78 * press) * (0.9 + rand() * 0.2)
  })

  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[Math.max(0, i - 1)]
    const [bx, by] = pts[Math.min(n - 1, i + 1)]
    const len = Math.hypot(bx - ax, by - ay) || 1
    const nx = -(by - ay) / len
    const ny = (bx - ax) / len
    left.push([pts[i][0] + nx * radii[i], pts[i][1] + ny * radii[i]])
    right.push([pts[i][0] - nx * radii[i], pts[i][1] - ny * radii[i]])
  }

  const d = [`M${round(left[0][0])} ${round(left[0][1])}`]
  for (let i = 1; i < n; i++) d.push(`L${round(left[i][0])} ${round(left[i][1])}`)
  for (let i = n - 1; i >= 0; i--) d.push(`L${round(right[i][0])} ${round(right[i][1])}`)
  d.push('Z')
  return d.join('')
}

/** Sample a function into the dense point list `ribbon` wants. */
export function samples(count: number, at: (t: number) => Pt): Pt[] {
  return Array.from({ length: count }, (_, i) => at(i / (count - 1)))
}
