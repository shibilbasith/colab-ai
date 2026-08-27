/* ------------------------------------------------------------------ *
 * A small hand-drawn geometry engine.
 *
 * Every shape is reduced to a polygon, then either outlined with wobbly
 * double-stroked curves or filled with scanline hachure. Randomness comes
 * from a seeded LCG keyed on the element id, so a shape looks identical on
 * every repaint, on every peer's screen, and after undo.
 * ------------------------------------------------------------------ */

import { makeRng } from '../lib/rng'
import type { Vec2 } from '../types'

export interface RoughOptions {
  roughness: number
  seed: number
  strokeWidth: number
}

/** Sample an ellipse into a polygon so one code path handles every shape. */
export function ellipsePoly(x: number, y: number, w: number, h: number, steps = 64): Vec2[] {
  const cx = x + w / 2
  const cy = y + h / 2
  const rx = w / 2
  const ry = h / 2
  const pts: Vec2[] = []
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2
    pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry])
  }
  return pts
}

export function rectPoly(x: number, y: number, w: number, h: number): Vec2[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]
}

export function diamondPolyPts(x: number, y: number, w: number, h: number): Vec2[] {
  return [
    [x + w / 2, y],
    [x + w, y + h / 2],
    [x + w / 2, y + h],
    [x, y + h / 2],
  ]
}

/* --------------------------- pen strokes ---------------------------- */

/** Peak wander of one pass, in world units, before roughness scales it. */
const MAX_OFFSET = 2
/** How far a stroke bows away from the ruler line on its way across. */
const BOWING = 2

/**
 * One pen pass over a straight segment.
 *
 * The pass is a cubic whose control points sit at a randomised divergence
 * along the segment and are pushed sideways by a bowing term, so the stroke
 * leaves the straight path in the middle and returns to it — that arc, not
 * the noise, is what reads as a hand. `overlay` halves the end offsets so the
 * second pass tracks the first instead of drawing a shape of its own.
 *
 * Appends to the current path; the caller strokes.
 */
export function penStroke(
  ctx: CanvasRenderingContext2D,
  [x1, y1]: Vec2,
  [x2, y2]: Vec2,
  o: RoughOptions,
  rand: () => number,
  overlay: boolean,
) {
  const lenSq = (x1 - x2) ** 2 + (y1 - y2) ** 2
  const len = Math.sqrt(lenSq)
  // A long stroke is steadier than a short one; the wander saturates.
  const gain = len < 200 ? 1 : len > 500 ? 0.4 : -0.0016668 * len + 1.233334
  let offset = MAX_OFFSET
  // Never wander further than the segment is long.
  if (offset * offset * 100 > lenSq) offset = len / 10
  const jitter = (m: number) => o.roughness * gain * (rand() * 2 - 1) * m
  const half = offset / 2
  const ends = overlay ? half : offset
  const diverge = 0.2 + rand() * 0.2
  const bowX = jitter((BOWING * MAX_OFFSET * (y2 - y1)) / 200)
  const bowY = jitter((BOWING * MAX_OFFSET * (x1 - x2)) / 200)
  ctx.moveTo(x1 + jitter(ends), y1 + jitter(ends))
  ctx.bezierCurveTo(
    bowX + x1 + (x2 - x1) * diverge + jitter(half),
    bowY + y1 + (y2 - y1) * diverge + jitter(half),
    bowX + x1 + (x2 - x1) * diverge * 2 + jitter(half),
    bowY + y1 + (y2 - y1) * diverge * 2 + jitter(half),
    x2 + jitter(ends),
    y2 + jitter(ends),
  )
}

/** Trace a polyline with `passes` sketchy overlays. Caller sets stroke style. */
export function roughPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Vec2[],
  closed: boolean,
  o: RoughOptions,
) {
  if (pts.length < 2) return
  if (o.roughness === 0) {
    ctx.beginPath()
    ctx.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
    if (closed) ctx.closePath()
    ctx.stroke()
    return
  }
  for (let pass = 0; pass < 2; pass++) {
    const rand = makeRng(o.seed + pass * 977)
    ctx.beginPath()
    const n = closed ? pts.length : pts.length - 1
    for (let i = 0; i < n; i++) {
      penStroke(ctx, pts[i], pts[(i + 1) % pts.length], o, rand, pass === 1)
    }
    ctx.stroke()
  }
}

/* ------------------------- rounded corners -------------------------- */

/**
 * Corner radius for a box: proportional while the box is small so tiny shapes
 * don't turn into pills, then a constant once it is big enough.
 */
export function cornerRadius(w: number, h: number): number {
  const min = Math.min(Math.abs(w), Math.abs(h))
  return min <= 128 ? min * 0.25 : 32
}

/** A vertex trimmed back along both edges, with the vertex kept as the bend. */
type Corner = { enter: Vec2; ctrl: Vec2; exit: Vec2 }

/**
 * Trim every vertex back along its two edges. The cap keeps neighbouring
 * corners from eating the same edge, which is what a naive radius does to a
 * narrow box or the sharp tips of a diamond.
 */
function cornersOf(pts: Vec2[], radius: number): Corner[] {
  const n = pts.length
  return pts.map((cur, i) => {
    const prev = pts[(i - 1 + n) % n]
    const next = pts[(i + 1) % n]
    const dp = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) || 1
    const dn = Math.hypot(cur[0] - next[0], cur[1] - next[1]) || 1
    const r = Math.min(radius, dp * 0.4, dn * 0.4)
    return {
      enter: [cur[0] + ((prev[0] - cur[0]) / dp) * r, cur[1] + ((prev[1] - cur[1]) / dp) * r],
      ctrl: cur,
      exit: [cur[0] + ((next[0] - cur[0]) / dn) * r, cur[1] + ((next[1] - cur[1]) / dn) * r],
    }
  })
}

/** Dense polygon following a rounded outline — for fills and hit testing. */
export function roundedPoly(pts: Vec2[], radius: number, steps = 8): Vec2[] {
  if (radius <= 0.01 || pts.length < 3) return pts
  const corners = cornersOf(pts, radius)
  const out: Vec2[] = []
  for (const c of corners) {
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const u = 1 - t
      out.push([
        u * u * c.enter[0] + 2 * u * t * c.ctrl[0] + t * t * c.exit[0],
        u * u * c.enter[1] + 2 * u * t * c.ctrl[1] + t * t * c.exit[1],
      ])
    }
  }
  return out
}

/**
 * Trace a closed shape whose corners are rounded: a quadratic through each
 * bend, a pen stroke along each side. The two are jittered independently, so
 * the passes meet the corner slightly apart — the overshoot a pen leaves.
 */
export function roughRoundedPolygon(
  ctx: CanvasRenderingContext2D,
  pts: Vec2[],
  radius: number,
  o: RoughOptions,
) {
  if (radius <= 0.01 || pts.length < 3) {
    roughPolyline(ctx, pts, true, o)
    return
  }
  if (o.roughness === 0) {
    const poly = roundedPoly(pts, radius, 12)
    ctx.beginPath()
    ctx.moveTo(poly[0][0], poly[0][1])
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1])
    ctx.closePath()
    ctx.stroke()
    return
  }
  const corners = cornersOf(pts, radius)
  for (let pass = 0; pass < 2; pass++) {
    const rand = makeRng(o.seed + pass * 977)
    const nudge = () => (rand() * 2 - 1) * o.roughness * (pass === 0 ? 1 : 0.6)
    ctx.beginPath()
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i]
      const next = corners[(i + 1) % corners.length]
      ctx.moveTo(c.enter[0] + nudge(), c.enter[1] + nudge())
      ctx.quadraticCurveTo(
        c.ctrl[0] + nudge(),
        c.ctrl[1] + nudge(),
        c.exit[0] + nudge(),
        c.exit[1] + nudge(),
      )
      penStroke(ctx, c.exit, next.enter, o, rand, pass === 1)
    }
    ctx.stroke()
  }
}

/** Smooth an open polyline (freehand, curved arrows) without the wobble pass. */
export function smoothPath(ctx: CanvasRenderingContext2D, pts: Vec2[]) {
  if (pts.length < 2) return
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  if (pts.length === 2) {
    ctx.lineTo(pts[1][0], pts[1][1])
    return
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2
    const my = (pts[i][1] + pts[i + 1][1]) / 2
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my)
  }
  const last = pts[pts.length - 1]
  ctx.lineTo(last[0], last[1])
}

/* ------------------------------ hachure ----------------------------- */

/**
 * Scanline fill: sweep parallel lines across the polygon at `angle` and keep
 * the spans that fall inside it. Works for any convex or concave polygon,
 * which is why every shape is polygonised first.
 */
export function hachureLines(poly: Vec2[], gap: number, angle: number, seed: number): [Vec2, Vec2][] {
  if (poly.length < 3) return []
  const rand = makeRng(seed + 313)
  const cos = Math.cos(-angle)
  const sin = Math.sin(-angle)
  // Rotate into a frame where the hachure runs horizontally.
  const rot = poly.map<Vec2>(([x, y]) => [x * cos - y * sin, x * sin + y * cos])
  let minY = Infinity
  let maxY = -Infinity
  for (const [, y] of rot) {
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const out: [Vec2, Vec2][] = []
  const icos = Math.cos(angle)
  const isin = Math.sin(angle)
  const unrotate = (x: number, y: number): Vec2 => [x * icos - y * isin, x * isin + y * icos]

  for (let y = minY + gap * 0.5; y < maxY; y += gap) {
    const xs: number[] = []
    for (let i = 0, j = rot.length - 1; i < rot.length; j = i++) {
      const [x1, y1] = rot[i]
      const [x2, y2] = rot[j]
      if (y1 > y !== y2 > y) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))
    }
    xs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i += 2) {
      // Jitter each span's ends so the fill reads as drawn, not printed.
      const jitterA = (rand() - 0.5) * gap * 0.5
      const jitterB = (rand() - 0.5) * gap * 0.5
      const yj = y + (rand() - 0.5) * gap * 0.25
      if (xs[i + 1] - xs[i] < 1) continue
      out.push([unrotate(xs[i] + jitterA, yj), unrotate(xs[i + 1] + jitterB, yj)])
    }
  }
  return out
}

/* ------------------------- hand-drawn ellipse ------------------------ */

/**
 * A wobbly ellipse built from a low-frequency radial perturbation rather than
 * per-segment jitter. Two harmonics give the gentle out-of-round of a real
 * hand; per-segment noise on a 64-gon reads as a scribble, not a circle.
 */
export function roughEllipsePoints(
  x: number,
  y: number,
  w: number,
  h: number,
  o: RoughOptions,
  pass: number,
): Vec2[] {
  // Shape rng is pass-independent, so both passes trace the SAME out-of-round
  // loop; only the pen rng differs. Give each pass its own phases and the two
  // loops disagree about where the circle is and it reads as a scribble.
  const shape = makeRng(o.seed)
  const rand = makeRng(o.seed + pass * 613)
  const phase1 = shape() * Math.PI * 2
  const phase2 = shape() * Math.PI * 2
  const amp = o.roughness * Math.min(Math.min(w, h) * 0.035, 6) + o.roughness * 0.5
  const cx = x + w / 2
  const cy = y + h / 2
  const rx = w / 2
  const ry = h / 2
  const start = rand() * Math.PI * 2
  // Real pen loops overshoot where they close; the gap is the giveaway.
  const sweep = Math.PI * 2 + (0.08 + rand() * 0.16) * (pass === 0 ? 1 : -0.7)
  const steps = 44
  // The whole loop sits a touch off centre — a hand never lands it perfectly.
  const leanX = (shape() * 2 - 1) * o.roughness * 0.9 + (rand() * 2 - 1) * o.roughness * 0.5
  const leanY = (shape() * 2 - 1) * o.roughness * 0.9 + (rand() * 2 - 1) * o.roughness * 0.5

  const pts: Vec2[] = []
  for (let i = 0; i <= steps; i++) {
    const t = start + (i / steps) * sweep
    const wob = Math.sin(t * 2 + phase1) * amp + Math.sin(t * 3.4 + phase2) * amp * 0.55
    // Fine noise on top of the harmonics; the smoothing pass turns it into
    // pen texture rather than the scribble raw per-vertex jitter would give.
    const grain = (rand() * 2 - 1) * o.roughness * 0.45
    pts.push([
      cx + leanX + Math.cos(t) * (rx + wob + grain),
      cy + leanY + Math.sin(t) * (ry + wob + grain),
    ])
  }
  return pts
}

/* --------------------------- freehand ink --------------------------- */

/**
 * Per-point stroke radius. Width follows pressure and tapers at both ends,
 * which is what makes a mouse-drawn line still read like ink.
 */
export function strokeRadii(pts: Vec2[], pressures: number[], size: number): number[] {
  const n = pts.length
  const taper = Math.min(n / 4, 8)
  const radii: number[] = []
  for (let i = 0; i < n; i++) {
    const p = pressures[i] ?? 0.6
    const endTaper = taper > 0 ? Math.min(i / taper, (n - 1 - i) / taper, 1) : 1
    radii.push((size / 2) * (0.45 + 0.55 * p) * (0.35 + 0.65 * endTaper))
  }
  return radii
}

/**
 * Fill a stroke as a ribbon of per-segment quads plus joint discs.
 *
 * One self-intersecting outline would cancel itself wherever the stroke
 * doubles back — under the nonzero rule the reversed lobe subtracts and the
 * ink disappears. Every quad here winds the same way, and the joint discs are
 * swept to match, so overlaps always add.
 */
export function fillRibbon(ctx: CanvasRenderingContext2D, pts: Vec2[], radii: number[]) {
  if (!pts.length) return

  ctx.beginPath()

  if (pts.length === 1) {
    const r = Math.max(radii[0] ?? 1, 0.4)
    ctx.moveTo(pts[0][0] + r, pts[0][1])
    ctx.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2, true)
    ctx.fill()
    return
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    let dx = b[0] - a[0]
    let dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) continue
    dx /= len
    dy /= len
    const nx = -dy
    const ny = dx
    const ra = Math.max(radii[i] ?? 1, 0.3)
    const rb = Math.max(radii[i + 1] ?? 1, 0.3)
    ctx.moveTo(a[0] + nx * ra, a[1] + ny * ra)
    ctx.lineTo(b[0] + nx * rb, b[1] + ny * rb)
    ctx.lineTo(b[0] - nx * rb, b[1] - ny * rb)
    ctx.lineTo(a[0] - nx * ra, a[1] - ny * ra)
    ctx.closePath()
  }

  // Discs round the joints and both ends. `true` sweeps them counter-clockwise
  // on screen, matching the quads above.
  for (let i = 0; i < pts.length; i++) {
    const r = Math.max(radii[i] ?? 1, 0.3)
    ctx.moveTo(pts[i][0] + r, pts[i][1])
    ctx.arc(pts[i][0], pts[i][1], r, 0, Math.PI * 2, true)
  }

  ctx.fill()
}
