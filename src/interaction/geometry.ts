/* ------------------------------------------------------------------ *
 * Picking and transforms.
 *
 * Hit testing is entirely geometric — the DOM block layer is pointer-inert,
 * so a sticky note and a pencil line are picked by exactly the same code.
 * That keeps z-order honest and makes marquee selection trivial.
 * ------------------------------------------------------------------ */

import { absolutePoints, shapeHit } from '../canvas/render'
import {
  boxCenter,
  boxesIntersect,
  boxOf,
  pointInEllipse,
  pointInPolygon,
  diamondPoly,
  rotate,
  rotatedBounds,
  toLocal,
  unionBox,
  type Box,
} from '../lib/math'
import { minSize } from '../state/factories'
import type { CanvasElement, Point, ShapeElement, Vec2 } from '../types'

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'rotate'

export const CORNER_HANDLES: Handle[] = ['nw', 'ne', 'se', 'sw']
export const EDGE_HANDLES: Handle[] = ['n', 'e', 's', 'w']

/** Does the point land on this element? */
export function elementHit(el: CanvasElement, p: Point, zoom: number): boolean {
  const slop = 6 / zoom

  if (el.family === 'shape') return shapeHit(el, p, slop)

  const local = toLocal(p, el)
  const b = boxOf(el)

  if (el.kind === 'frame') {
    // Frames are only grabbable by their border and title bar, so you can
    // still select the content sitting inside them.
    const onEdge =
      local.x >= b.x - slop &&
      local.x <= b.x + b.w + slop &&
      local.y >= b.y - 32 &&
      local.y <= b.y + b.h + slop &&
      (local.x <= b.x + slop * 2 ||
        local.x >= b.x + b.w - slop * 2 ||
        local.y <= b.y + slop * 2 ||
        local.y >= b.y + b.h - slop * 2 ||
        local.y < b.y)
    return onEdge
  }

  return (
    local.x >= b.x - slop &&
    local.x <= b.x + b.w + slop &&
    local.y >= b.y - slop &&
    local.y <= b.y + b.h + slop
  )
}

/** Topmost element under the point, honouring z-order and locks. */
export function pickElement(
  elements: CanvasElement[],
  p: Point,
  zoom: number,
  opts: { includeLocked?: boolean } = {},
): CanvasElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i]
    if (el.locked && !opts.includeLocked) continue
    if (elementHit(el, p, zoom)) return el
  }
  return null
}

/** Everything intersecting the marquee. Frames only catch by their own bounds. */
export function pickInBox(elements: CanvasElement[], box: Box): CanvasElement[] {
  return elements.filter((el) => !el.locked && boxesIntersect(rotatedBounds(el), box))
}

/** Selection bounding box in world space (rotation-aware). */
export function selectionBox(elements: CanvasElement[], ids: string[]): Box | null {
  const picked = elements.filter((e) => ids.includes(e.id))
  if (!picked.length) return null
  if (picked.length === 1 && !picked[0].angle) return boxOf(picked[0])
  if (picked.length === 1) return boxOf(picked[0])
  return unionBox(picked.map(rotatedBounds))
}

export const HANDLE_HIT_RADIUS = 10
export const ROTATE_OFFSET = 26

/** Handle centres in *screen* space for the selection frame. */
export function handlePositions(
  box: Box,
  angle: number,
  toScreen: (p: Point) => Point,
): Record<Handle, Point> {
  const c = boxCenter(box)
  const at = (x: number, y: number) => toScreen(rotate({ x, y }, c, angle))
  const nw = at(box.x, box.y)
  const ne = at(box.x + box.w, box.y)
  const se = at(box.x + box.w, box.y + box.h)
  const sw = at(box.x, box.y + box.h)
  const n = at(box.x + box.w / 2, box.y)

  // The rotate grip floats above the top edge, along the box's own "up".
  const up = { x: n.x - (nw.x + ne.x) / 2, y: n.y - (nw.y + ne.y) / 2 }
  const edgeDx = ne.x - nw.x
  const edgeDy = ne.y - nw.y
  const len = Math.hypot(edgeDx, edgeDy) || 1
  const normal = { x: edgeDy / len, y: -edgeDx / len }
  void up

  return {
    nw,
    n,
    ne,
    e: at(box.x + box.w, box.y + box.h / 2),
    se,
    s: at(box.x + box.w / 2, box.y + box.h),
    sw,
    w: at(box.x, box.y + box.h / 2),
    rotate: { x: n.x + normal.x * ROTATE_OFFSET, y: n.y + normal.y * ROTATE_OFFSET },
  }
}

export function pickHandle(handles: Record<Handle, Point>, screen: Point): Handle | null {
  let best: Handle | null = null
  let bestDist = HANDLE_HIT_RADIUS
  for (const [name, pos] of Object.entries(handles) as [Handle, Point][]) {
    const d = Math.hypot(pos.x - screen.x, pos.y - screen.y)
    if (d <= bestDist) {
      bestDist = d
      best = name
    }
  }
  return best
}

export const HANDLE_CURSORS: Record<Handle, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
  rotate: 'grab',
}

/* ------------------------------ transforms ----------------------------- */

/** Scale one element inside a box transform, points included. */
export function scaleElement(
  el: CanvasElement,
  oldBox: Box,
  newBox: Box,
): Partial<CanvasElement> {
  const sx = oldBox.w === 0 ? 1 : newBox.w / oldBox.w
  const sy = oldBox.h === 0 ? 1 : newBox.h / oldBox.h
  const patch: Record<string, unknown> = {
    x: newBox.x + (el.x - oldBox.x) * sx,
    y: newBox.y + (el.y - oldBox.y) * sy,
    w: Math.max(1, el.w * sx),
    h: Math.max(1, el.h * sy),
  }
  if (el.family === 'shape' && el.points) {
    patch.points = el.points.map<Vec2>(([px, py]) => [px * sx, py * sy])
  }
  if (el.family === 'block' && (el.kind === 'sticky' || el.kind === 'text')) {
    // Type scales with the note so a resized sticky keeps its proportions.
    const factor = Math.sqrt(Math.abs(sx * sy)) || 1
    patch.fontSize = Math.max(9, Math.min(96, el.fontSize * factor))
  }
  return patch as Partial<CanvasElement>
}

/** Apply a drag on `handle` to a box, respecting min size and aspect lock. */
export function resizeBox(
  box: Box,
  handle: Handle,
  pointer: Point,
  opts: { min: { w: number; h: number }; aspect?: number | null; fromCenter?: boolean },
): Box {
  let { x, y, w, h } = box
  let x1 = x + w
  let y1 = y + h

  if (handle.includes('w')) x = pointer.x
  if (handle.includes('e')) x1 = pointer.x
  if (handle.includes('n')) y = pointer.y
  if (handle.includes('s')) y1 = pointer.y

  if (opts.fromCenter) {
    const cx = box.x + box.w / 2
    const cy = box.y + box.h / 2
    if (handle.includes('w')) x1 = cx + (cx - x)
    if (handle.includes('e')) x = cx - (x1 - cx)
    if (handle.includes('n')) y1 = cy + (cy - y)
    if (handle.includes('s')) y = cy - (y1 - cy)
  }

  let nw = x1 - x
  let nh = y1 - y

  if (opts.aspect) {
    // Grow along the dominant axis so diagonal drags feel predictable.
    if (Math.abs(nw / opts.aspect) > Math.abs(nh)) nh = Math.sign(nh || 1) * Math.abs(nw / opts.aspect)
    else nw = Math.sign(nw || 1) * Math.abs(nh * opts.aspect)
    if (handle.includes('w')) x = x1 - nw
    if (handle.includes('n')) y = y1 - nh
  }

  // Flipping is not supported: clamp instead of letting the box invert.
  if (nw < opts.min.w) {
    if (handle.includes('w')) x = x1 - opts.min.w
    nw = opts.min.w
  }
  if (nh < opts.min.h) {
    if (handle.includes('n')) y = y1 - opts.min.h
    nh = opts.min.h
  }

  return { x, y, w: nw, h: nh }
}

/** Resize a single rotated element by working in its own local frame. */
export function resizeRotated(
  el: CanvasElement,
  handle: Handle,
  pointerWorld: Point,
  aspect: number | null,
  fromCenter: boolean,
): Partial<CanvasElement> {
  const c = boxCenter(boxOf(el))
  const local = rotate(pointerWorld, c, -el.angle)
  const nextLocal = resizeBox(boxOf(el), handle, local, {
    min: minSize(el),
    aspect,
    fromCenter,
  })
  // The local box moved, so its centre moved: rotate that back into world space.
  const newCenterLocal = { x: nextLocal.x + nextLocal.w / 2, y: nextLocal.y + nextLocal.h / 2 }
  const newCenter = rotate(newCenterLocal, c, el.angle)
  const box: Box = {
    x: newCenter.x - nextLocal.w / 2,
    y: newCenter.y - nextLocal.h / 2,
    w: nextLocal.w,
    h: nextLocal.h,
  }
  return scaleElement(el, boxOf(el), box)
}

/** Marquee test for shapes uses the real geometry, not just the bounds. */
export function marqueeMatches(el: CanvasElement, box: Box): boolean {
  if (el.family !== 'shape') return boxesIntersect(rotatedBounds(el), box)
  const b = rotatedBounds(el)
  if (!boxesIntersect(b, box)) return false
  if (el.kind === 'ellipse') {
    return pointInEllipse(boxCenter(box), boxOf(el)) || boxesIntersect(b, box)
  }
  if (el.kind === 'diamond') {
    return pointInPolygon(boxCenter(box), diamondPoly(boxOf(el))) || boxesIntersect(b, box)
  }
  return true
}

export function shapeAspect(el: CanvasElement): number | null {
  // An emoji is a glyph, not a box: it stays square however it is dragged.
  if (el.family === 'block' && (el.kind === 'image' || el.kind === 'emoji')) {
    return el.w / Math.max(el.h, 1)
  }
  return null
}

export const isLinear = (el: CanvasElement): el is ShapeElement =>
  el.family === 'shape' && (el.kind === 'line' || el.kind === 'arrow' || el.kind === 'draw')

/* --------------------------- arrow point editing ------------------------ */

/** A connector — the only geometry whose individual points can be edited. */
export const isConnectorElement = (el: CanvasElement | null | undefined): el is ShapeElement =>
  !!el && el.family === 'shape' && (el.kind === 'line' || el.kind === 'arrow')

export interface LinearHandle {
  /** `vertex` sits on a stored point; `mid` sits halfway along a segment. */
  kind: 'vertex' | 'mid'
  /** Point index for a vertex, segment index for a midpoint. */
  index: number
  world: Point
  /** Elbow bends are derived from the route, so they show but don't grab. */
  fixed: boolean
}

export const LINEAR_HANDLE_HIT = 9
/** Below this on-screen length a segment is too short to hang a grip on. */
const MID_MIN_SCREEN = 34

/**
 * Grips for a selected connector: every point, plus a midpoint per segment.
 * On a sharp or curved arrow a midpoint adds a bend; on an elbow it slides the
 * whole segment, so only the interior ones — the ends have to stay anchored.
 */
export function linearHandles(el: ShapeElement, zoom: number): LinearHandle[] {
  const pts = absolutePoints(el)
  if (pts.length < 2) return []
  const elbow = el.arrowType === 'elbow'
  const last = pts.length - 1
  const out: LinearHandle[] = pts.map((p, i) => ({
    kind: 'vertex',
    index: i,
    world: { x: p[0], y: p[1] },
    fixed: elbow && i !== 0 && i !== last,
  }))

  const minLen = MID_MIN_SCREEN / zoom
  for (let i = 0; i < last; i++) {
    if (elbow && (i === 0 || i === last - 1)) continue
    const a = pts[i]
    const b = pts[i + 1]
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < minLen) continue
    out.push({
      kind: 'mid',
      index: i,
      world: { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 },
      fixed: false,
    })
  }
  return out
}

/** Nearest grabbable grip to a screen point, vertices winning ties. */
export function pickLinearHandle(
  handles: LinearHandle[],
  screen: Point,
  toScreen: (p: Point) => Point,
): LinearHandle | null {
  let best: LinearHandle | null = null
  let bestDist = LINEAR_HANDLE_HIT
  for (const h of handles) {
    if (h.fixed) continue
    const s = toScreen(h.world)
    const d = Math.hypot(s.x - screen.x, s.y - screen.y)
    const wins = h.kind === 'vertex' ? d <= bestDist : d < bestDist
    if (wins) {
      bestDist = d
      best = h
    }
  }
  return best
}

/* ------------------------------- snapping ------------------------------ */

export interface SnapResult {
  dx: number
  dy: number
  /** World-space guide lines to draw while the snap is engaged. */
  vertical: number[]
  horizontal: number[]
}

const SNAP_TOLERANCE = 6

/**
 * Align a moving box to the edges and centres of its neighbours. Returns the
 * correction to apply plus the guides to render, so the feedback and the
 * geometry can never disagree.
 */
export function computeSnap(
  moving: Box,
  others: CanvasElement[],
  zoom: number,
): SnapResult {
  const tol = SNAP_TOLERANCE / zoom
  const movingX = [moving.x, moving.x + moving.w / 2, moving.x + moving.w]
  const movingY = [moving.y, moving.y + moving.h / 2, moving.y + moving.h]

  let bestX: { delta: number; line: number } | null = null
  let bestY: { delta: number; line: number } | null = null

  for (const other of others) {
    const b = rotatedBounds(other)
    const targetsX = [b.x, b.x + b.w / 2, b.x + b.w]
    const targetsY = [b.y, b.y + b.h / 2, b.y + b.h]

    for (const mx of movingX) {
      for (const tx of targetsX) {
        const delta = tx - mx
        if (Math.abs(delta) <= tol && (!bestX || Math.abs(delta) < Math.abs(bestX.delta))) {
          bestX = { delta, line: tx }
        }
      }
    }
    for (const my of movingY) {
      for (const ty of targetsY) {
        const delta = ty - my
        if (Math.abs(delta) <= tol && (!bestY || Math.abs(delta) < Math.abs(bestY.delta))) {
          bestY = { delta, line: ty }
        }
      }
    }
  }

  return {
    dx: bestX?.delta ?? 0,
    dy: bestY?.delta ?? 0,
    vertical: bestX ? [bestX.line] : [],
    horizontal: bestY ? [bestY.line] : [],
  }
}
