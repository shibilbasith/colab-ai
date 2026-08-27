/* ------------------------------------------------------------------ *
 * Orthogonal routing for elbow arrows.
 *
 * An elbow arrow is never stored as a hand-drawn path: it is derived from
 * two anchors, each with the side it must leave (or arrive) by. The router
 * proposes a family of axis-aligned paths, throws away the ones that head
 * the wrong way or cut through the shapes being connected, and keeps the
 * cheapest survivor — fewest bends first, then shortest.
 * ------------------------------------------------------------------ */

import { clamp, segIntersectsBox, type Box } from '../lib/math'
import type { Point, Side, Vec2 } from '../types'

export const SIDE_NORMALS: Record<Side, Vec2> = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
}

/** How far a route stands off a shape before it is allowed to turn. */
export const ELBOW_CLEARANCE = 22

/** Corner-avoidance margin so an anchor never lands on a shape's corner. */
const SIDE_MARGIN = 14

export interface Anchor {
  /** Where the arrow actually touches. */
  point: Point
  /** Outward direction: the route leaves the start, and enters the end, along it. */
  side: Side
  /** Set when the anchor sits on an element, so the route can steer around it. */
  box: Box | null
}

/** The face of `box` that points at `toward`, judged in normalised box units. */
export function chooseSide(box: Box, toward: Point): Side {
  const dx = toward.x - (box.x + box.w / 2)
  const dy = toward.y - (box.y + box.h / 2)
  const hw = Math.max(box.w / 2, 1)
  const hh = Math.max(box.h / 2, 1)
  if (Math.abs(dx) / hw >= Math.abs(dy) / hh) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

/** Dominant axis of a delta, as the side a free endpoint faces. */
export function sideOfDelta(dx: number, dy: number): Side {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

/**
 * Where on `side` the route attaches. Sliding along the face towards the other
 * end is what makes two aligned shapes connect with one straight run instead of
 * a needless dog-leg.
 */
export function anchorOn(box: Box, side: Side, toward: Point, gap: number): Point {
  if (side === 'left' || side === 'right') {
    const my = Math.min(box.h / 2, SIDE_MARGIN)
    return {
      x: side === 'right' ? box.x + box.w + gap : box.x - gap,
      y: clamp(toward.y, box.y + my, box.y + box.h - my),
    }
  }
  const mx = Math.min(box.w / 2, SIDE_MARGIN)
  return {
    x: clamp(toward.x, box.x + mx, box.x + box.w - mx),
    y: side === 'bottom' ? box.y + box.h + gap : box.y - gap,
  }
}

/* ------------------------------- routing ------------------------------- */

const EPS = 0.5

/** Drop repeats and points that sit mid-way along a straight run. */
export function simplifyOrtho(pts: Point[]): Point[] {
  const out: Point[] = []
  for (const p of pts) {
    const last = out[out.length - 1]
    if (last && Math.abs(last.x - p.x) < EPS && Math.abs(last.y - p.y) < EPS) continue
    out.push(p)
  }
  for (let i = 1; i < out.length - 1; ) {
    const a = out[i - 1]
    const b = out[i]
    const c = out[i + 1]
    const flatX = Math.abs(a.x - b.x) < EPS && Math.abs(b.x - c.x) < EPS
    const flatY = Math.abs(a.y - b.y) < EPS && Math.abs(b.y - c.y) < EPS
    if (flatX || flatY) out.splice(i, 1)
    else i++
  }
  return out
}

/** Unit step from a to b, snapped to the axis it actually travels along. */
function stepOf(a: Point, b: Point): Vec2 | null {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dx) < EPS && Math.abs(dy) < EPS) return null
  if (Math.abs(dx) >= Math.abs(dy)) return [Math.sign(dx), 0]
  return [0, Math.sign(dy)]
}

const sameStep = (a: Vec2 | null, b: Vec2) => !!a && a[0] === b[0] && a[1] === b[1]

/** Every candidate shape the router considers, from two bends up to four. */
function candidates(a: Point, da: Vec2, b: Point, db: Vec2): Point[][] {
  const ext = ELBOW_CLEARANCE
  const xs = [(a.x + b.x) / 2, a.x + da[0] * ext, b.x + db[0] * ext, a.x, b.x]
  const ys = [(a.y + b.y) / 2, a.y + da[1] * ext, b.y + db[1] * ext, a.y, b.y]
  const out: Point[][] = [
    [a, b],
    [a, { x: b.x, y: a.y }, b],
    [a, { x: a.x, y: b.y }, b],
  ]
  for (const mx of xs) out.push([a, { x: mx, y: a.y }, { x: mx, y: b.y }, b])
  for (const my of ys) out.push([a, { x: a.x, y: my }, { x: b.x, y: my }, b])
  for (const mx of xs) {
    for (const my of ys) {
      out.push([a, { x: mx, y: a.y }, { x: mx, y: my }, { x: b.x, y: my }, b])
      out.push([a, { x: a.x, y: my }, { x: mx, y: my }, { x: mx, y: b.y }, b])
    }
  }
  return out
}

/**
 * A path is legal when every run is axis-aligned and it leaves the start, and
 * arrives at the end, along the anchors' own normals.
 */
function legal(path: Point[], da: Vec2, db: Vec2): boolean {
  if (path.length < 2) return false
  for (let i = 1; i < path.length; i++) {
    const dx = Math.abs(path[i].x - path[i - 1].x)
    const dy = Math.abs(path[i].y - path[i - 1].y)
    if (dx > EPS && dy > EPS) return false
  }
  const first = stepOf(path[0], path[1])
  const last = stepOf(path[path.length - 2], path[path.length - 1])
  return sameStep(first, da) && sameStep(last, [-db[0], -db[1]] as Vec2)
}

const manhattan = (a: Point, b: Point) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y)

function cost(path: Point[], obstacles: Box[]): number {
  let length = 0
  let hits = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    length += manhattan(a, b)
    for (const box of obstacles) if (segIntersectsBox(a, b, box)) hits++
  }

  // Every staircase between two points is the same length, so a small
  // symmetry term is what decides to turn half way rather than immediately.
  const n = path.length
  const asym =
    n > 3 ? Math.min(Math.abs(manhattan(path[0], path[1]) - manhattan(path[n - 2], path[n - 1])), 300) : 0

  return hits * 1e6 + (n - 2) * 900 + length + asym * 0.15
}

/**
 * The full point list for an elbow arrow, anchors included. Both anchors get a
 * straight stub first so the arrowhead always meets the shape square-on.
 */
export function routeElbow(start: Anchor, end: Anchor, obstacles: Box[] = []): Point[] {
  const da = SIDE_NORMALS[start.side]
  const db = SIDE_NORMALS[end.side]
  const stubA = {
    x: start.point.x + da[0] * ELBOW_CLEARANCE,
    y: start.point.y + da[1] * ELBOW_CLEARANCE,
  }
  const stubB = {
    x: end.point.x + db[0] * ELBOW_CLEARANCE,
    y: end.point.y + db[1] * ELBOW_CLEARANCE,
  }

  let best: Point[] | null = null
  let bestCost = Infinity
  for (const path of candidates(stubA, da, stubB, db)) {
    const full = simplifyOrtho([start.point, ...path, end.point])
    if (!legal(full, da, db)) continue
    const c = cost(full, obstacles)
    if (c < bestCost) {
      bestCost = c
      best = full
    }
  }

  if (best) return best
  // Nothing legal — a Z through the stubs is still orthogonal and readable.
  return simplifyOrtho([
    start.point,
    stubA,
    { x: stubA.x, y: stubB.y },
    stubB,
    end.point,
  ])
}
