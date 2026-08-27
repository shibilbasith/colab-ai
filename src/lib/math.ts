import type { Camera, CanvasElement, Point, Vec2 } from '../types'

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/* ------------------------------ camera ------------------------------ */

export const worldToScreen = (p: Point, cam: Camera): Point => ({
  x: (p.x - cam.x) * cam.zoom,
  y: (p.y - cam.y) * cam.zoom,
})

export const screenToWorld = (p: Point, cam: Camera): Point => ({
  x: p.x / cam.zoom + cam.x,
  y: p.y / cam.zoom + cam.y,
})

/* ------------------------------ boxes ------------------------------- */

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const boxCenter = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

export function boxOf(el: CanvasElement): Box {
  return { x: el.x, y: el.y, w: el.w, h: el.h }
}

export function unionBox(boxes: Box[]): Box | null {
  if (!boxes.length) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const b of boxes) {
    x0 = Math.min(x0, b.x)
    y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, b.x + b.w)
    y1 = Math.max(y1, b.y + b.h)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/**
 * Axis-aligned bounds that still contain the element once it is rotated —
 * needed for marquee tests and zoom-to-fit.
 */
export function rotatedBounds(el: CanvasElement): Box {
  if (!el.angle) return boxOf(el)
  const c = boxCenter(el)
  const corners: Point[] = [
    { x: el.x, y: el.y },
    { x: el.x + el.w, y: el.y },
    { x: el.x + el.w, y: el.y + el.h },
    { x: el.x, y: el.y + el.h },
  ].map((p) => rotate(p, c, el.angle))
  return unionBox(corners.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })))!
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y)
}

export function boxContains(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  )
}

/* ---------------------------- transforms ---------------------------- */

export function rotate(p: Point, origin: Point, angle: number): Point {
  if (!angle) return { ...p }
  const s = Math.sin(angle)
  const c = Math.cos(angle)
  const dx = p.x - origin.x
  const dy = p.y - origin.y
  return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c }
}

/** Bring a world point into an element's unrotated local frame. */
export function toLocal(p: Point, el: CanvasElement): Point {
  return rotate(p, boxCenter(el), -el.angle)
}

/* ---------------------------- hit testing --------------------------- */

export function distToSegment(p: Point, a: Vec2, b: Vec2): number {
  const vx = b[0] - a[0]
  const vy = b[1] - a[1]
  const wx = p.x - a[0]
  const wy = p.y - a[1]
  const len = vx * vx + vy * vy
  const t = len === 0 ? 0 : clamp((wx * vx + wy * vy) / len, 0, 1)
  const dx = a[0] + t * vx - p.x
  const dy = a[1] + t * vy - p.y
  return Math.hypot(dx, dy)
}

export function distToPolyline(p: Point, pts: Vec2[]): number {
  if (pts.length === 0) return Infinity
  if (pts.length === 1) return Math.hypot(p.x - pts[0][0], p.y - pts[0][1])
  let best = Infinity
  for (let i = 1; i < pts.length; i++) best = Math.min(best, distToSegment(p, pts[i - 1], pts[i]))
  return best
}

/** Shortest distance from a point to the outline of an axis-aligned box. */
export function distToBoxEdge(p: Point, b: Box): number {
  const pts: Vec2[] = [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x + b.w, b.y + b.h],
    [b.x, b.y + b.h],
    [b.x, b.y],
  ]
  return distToPolyline(p, pts)
}

export function distToEllipseEdge(p: Point, b: Box): number {
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  const rx = Math.max(b.w / 2, 0.001)
  const ry = Math.max(b.h / 2, 0.001)
  const dx = (p.x - cx) / rx
  const dy = (p.y - cy) / ry
  const d = Math.hypot(dx, dy)
  // First-order approximation of the true distance; plenty for picking.
  return Math.abs(d - 1) * Math.min(rx, ry)
}

export function pointInEllipse(p: Point, b: Box): boolean {
  const rx = Math.max(b.w / 2, 0.001)
  const ry = Math.max(b.h / 2, 0.001)
  const dx = (p.x - (b.x + b.w / 2)) / rx
  const dy = (p.y - (b.y + b.h / 2)) / ry
  return dx * dx + dy * dy <= 1
}

export function pointInPolygon(p: Point, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    const hit = yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi
    if (hit) inside = !inside
  }
  return inside
}

export function diamondPoly(b: Box): Vec2[] {
  return [
    [b.x + b.w / 2, b.y],
    [b.x + b.w, b.y + b.h / 2],
    [b.x + b.w / 2, b.y + b.h],
    [b.x, b.y + b.h / 2],
  ]
}

/** Where the segment centre->target leaves `box`; used for arrow bindings. */
export function boxEdgeIntersection(box: Box, from: Point): Point {
  const c = boxCenter(box)
  const dx = from.x - c.x
  const dy = from.y - c.y
  if (dx === 0 && dy === 0) return c
  const hw = box.w / 2
  const hh = box.h / 2
  const scale = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh)
  return { x: c.x + dx * scale, y: c.y + dy * scale }
}

/**
 * Where the segment centre->target leaves an element, following the shape's
 * real outline rather than its bounds. Rotation is handled by doing the work
 * in the element's own frame.
 */
export function elementEdgePoint(el: CanvasElement, from: Point): Point {
  const b = boxOf(el)
  const c = boxCenter(b)
  const local = toLocal(from, el)
  const dx = local.x - c.x
  const dy = local.y - c.y
  if (dx === 0 && dy === 0) return c

  const hw = Math.max(b.w / 2, 0.001)
  const hh = Math.max(b.h / 2, 0.001)
  let scale: number
  if (el.family === 'shape' && el.kind === 'ellipse') {
    scale = 1 / Math.hypot(dx / hw, dy / hh)
  } else if (el.family === 'shape' && el.kind === 'diamond') {
    scale = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh)
  } else {
    scale = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh)
  }
  return rotate({ x: c.x + dx * scale, y: c.y + dy * scale }, c, el.angle)
}

/**
 * Overlap test for an axis-aligned segment against a box. Elbow routes are
 * always axis-aligned, so comparing bounds is exact rather than approximate.
 */
export function segIntersectsBox(a: Point, b: Point, box: Box, inset = 1): boolean {
  const x0 = Math.min(a.x, b.x)
  const x1 = Math.max(a.x, b.x)
  const y0 = Math.min(a.y, b.y)
  const y1 = Math.max(a.y, b.y)
  return (
    x1 > box.x + inset &&
    x0 < box.x + box.w - inset &&
    y1 > box.y + inset &&
    y0 < box.y + box.h - inset
  )
}

/** Bounding box of a point cloud, in the cloud's own coordinate space. */
export function pointsBounds(pts: Vec2[]): Box {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 0, h: 0 }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
