/* ------------------------------------------------------------------ *
 * Arrow glue.
 *
 * A bound arrow stores only *which* element each end is attached to. The
 * actual endpoints are recomputed from live geometry, so dragging a chart
 * drags its connectors with it and nothing ever drifts out of sync.
 *
 * Elbow arrows go one step further: their whole route is derived, so the
 * orthogonal path re-forms around whatever the two shapes are doing now.
 * ------------------------------------------------------------------ */

import { boxCenter, boxOf, elementEdgePoint, pointsBounds, type Box } from '../lib/math'
import type { CanvasElement, Point, ShapeElement, Side, Vec2 } from '../types'
import { anchorOn, chooseSide, routeElbow, sideOfDelta, type Anchor } from './elbow'
import { shapeHit } from './render'

const DEFAULT_GAP = 8

export const isConnector = (el: CanvasElement): el is ShapeElement =>
  el.family === 'shape' && (el.kind === 'arrow' || el.kind === 'line')

/** Push a point outward from a box centre so the arrow does not touch the edge. */
function withGap(edge: Point, away: Point, gap: number): Point {
  const dx = away.x - edge.x
  const dy = away.y - edge.y
  const len = Math.hypot(dx, dy)
  if (len < 0.001) return edge
  return { x: edge.x + (dx / len) * gap, y: edge.y + (dy / len) * gap }
}

/** Element-local points lifted into world space. */
function worldPoints(el: ShapeElement): Point[] {
  return (el.points ?? []).map((p) => ({ x: el.x + p[0], y: el.y + p[1] }))
}

/* ------------------------------- routing ------------------------------- */

/** Endpoints pulled back to the shapes they are glued to; interior kept as-is. */
function straightRoute(
  el: ShapeElement,
  world: Point[],
  startEl: CanvasElement | undefined,
  endEl: CanvasElement | undefined,
): Point[] {
  const pts = world.map((p) => ({ ...p }))
  const last = pts.length - 1
  // With a bend in the middle, each end aims at its neighbour rather than at
  // the far end — otherwise the trim ignores the shape of the arrow.
  const aimStart = pts.length > 2 ? pts[1] : endEl ? boxCenter(boxOf(endEl)) : pts[last]
  const aimEnd = pts.length > 2 ? pts[last - 1] : startEl ? boxCenter(boxOf(startEl)) : pts[0]

  if (startEl) {
    pts[0] = withGap(elementEdgePoint(startEl, aimStart), aimStart, el.startBinding?.gap ?? DEFAULT_GAP)
  }
  if (endEl) {
    pts[last] = withGap(elementEdgePoint(endEl, aimEnd), aimEnd, el.endBinding?.gap ?? DEFAULT_GAP)
  }
  return pts
}

/** A fresh orthogonal run between whatever each end is attached to. */
function elbowRoute(
  el: ShapeElement,
  world: Point[],
  startEl: CanvasElement | undefined,
  endEl: CanvasElement | undefined,
): Point[] {
  const p0 = world[0]
  const pn = world[world.length - 1]
  const boxS = startEl ? boxOf(startEl) : null
  const boxE = endEl ? boxOf(endEl) : null
  const gapS = el.startBinding?.gap ?? DEFAULT_GAP
  const gapE = el.endBinding?.gap ?? DEFAULT_GAP

  // Each end aims at the other end's anchor region, which is what lets two
  // shapes that line up connect with a single straight run.
  const refS = boxE ? boxCenter(boxE) : pn
  const refE = boxS ? boxCenter(boxS) : p0

  const sideS: Side = boxS ? chooseSide(boxS, refS) : sideOfDelta(refS.x - p0.x, refS.y - p0.y)
  const sideE: Side = boxE ? chooseSide(boxE, refE) : sideOfDelta(refE.x - pn.x, refE.y - pn.y)

  const start: Anchor = {
    point: boxS ? anchorOn(boxS, sideS, refS, gapS) : p0,
    side: sideS,
    box: boxS,
  }
  const end: Anchor = {
    point: boxE ? anchorOn(boxE, sideE, refE, gapE) : pn,
    side: sideE,
    box: boxE,
  }

  const obstacles: Box[] = []
  for (const [box, gap] of [
    [boxS, gapS],
    [boxE, gapE],
  ] as [Box | null, number][]) {
    if (box) obstacles.push({ x: box.x - gap, y: box.y - gap, w: box.w + gap * 2, h: box.h + gap * 2 })
  }

  return routeElbow(start, end, obstacles)
}

/**
 * A route the user has already shaped by hand: only the two ends move, and the
 * segment next to each end follows so the path stays square.
 */
function reanchorElbow(
  el: ShapeElement,
  world: Point[],
  startEl: CanvasElement | undefined,
  endEl: CanvasElement | undefined,
): Point[] {
  const pts = world.map((p) => ({ ...p }))
  const last = pts.length - 1
  if (last < 1) return pts

  if (startEl) {
    const box = boxOf(startEl)
    const gap = el.startBinding?.gap ?? DEFAULT_GAP
    const side = sideOfDelta(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
    pts[0] = anchorOn(box, side, pts[1], gap)
    if (side === 'left' || side === 'right') pts[1] = { ...pts[1], y: pts[0].y }
    else pts[1] = { ...pts[1], x: pts[0].x }
  }
  if (endEl) {
    const box = boxOf(endEl)
    const gap = el.endBinding?.gap ?? DEFAULT_GAP
    const side = sideOfDelta(pts[last - 1].x - pts[last].x, pts[last - 1].y - pts[last].y)
    pts[last] = anchorOn(box, side, pts[last - 1], gap)
    if (side === 'left' || side === 'right') pts[last - 1] = { ...pts[last - 1], y: pts[last].y }
    else pts[last - 1] = { ...pts[last - 1], x: pts[last].x }
  }
  return pts
}

/** World-space points for a connector after routing, or null if nothing moved. */
function routeConnector(
  el: ShapeElement,
  byId: Map<string, CanvasElement>,
  force: boolean,
): Point[] | null {
  const world = worldPoints(el)
  if (world.length < 2) return null

  const startEl = el.startBinding ? byId.get(el.startBinding.elementId) : undefined
  const endEl = el.endBinding ? byId.get(el.endBinding.elementId) : undefined
  const elbow = el.arrowType === 'elbow'

  if (!startEl && !endEl && !(elbow && force)) return null

  const next = elbow
    ? el.elbowManual && !force
      ? reanchorElbow(el, world, startEl, endEl)
      : elbowRoute(el, world, startEl, endEl)
    : straightRoute(el, world, startEl, endEl)

  if (next.length === world.length) {
    let same = true
    for (let i = 0; i < next.length; i++) {
      if (Math.abs(next[i].x - world[i].x) > 0.01 || Math.abs(next[i].y - world[i].y) > 0.01) {
        same = false
        break
      }
    }
    if (same) return null
  }
  return next
}

/** Turn world-space points back into an element patch anchored at its own box. */
export function geometryFromPoints(pts: Point[]): Partial<ShapeElement> {
  const raw = pts.map<Vec2>((p) => [p.x, p.y])
  const b = pointsBounds(raw)
  return {
    x: b.x,
    y: b.y,
    w: b.w,
    h: b.h,
    points: raw.map<Vec2>(([px, py]) => [px - b.x, py - b.y]),
  }
}

/** Rewrite the geometry of every bound arrow to match its targets. */
export function refreshBindings(elements: CanvasElement[]): CanvasElement[] {
  const byId = new Map(elements.map((e) => [e.id, e]))
  let mutated = false

  const next = elements.map((el) => {
    if (!isConnector(el)) return el
    if (!el.startBinding && !el.endBinding) return el
    const routed = routeConnector(el, byId, false)
    if (!routed) return el
    mutated = true
    return { ...el, ...geometryFromPoints(routed) } as ShapeElement
  })

  return mutated ? next : elements
}

/**
 * Re-derive the named connectors from scratch — used when an arrow is drawn,
 * when its endpoints are dragged, and when its routing style changes. Any
 * hand-shaped elbow route is discarded, which is the point.
 */
export function rerouteArrows(elements: CanvasElement[], ids: string[]): CanvasElement[] {
  const wanted = new Set(ids)
  if (!wanted.size) return elements
  const byId = new Map(elements.map((e) => [e.id, e]))
  let mutated = false

  const next = elements.map((el) => {
    if (!wanted.has(el.id) || !isConnector(el)) return el
    const cleared = el.elbowManual ? ({ ...el, elbowManual: false } as ShapeElement) : el
    const routed = routeConnector(cleared, byId, true)
    if (!routed) {
      if (cleared === el) return el
      mutated = true
      return cleared
    }
    mutated = true
    return { ...cleared, ...geometryFromPoints(routed) } as ShapeElement
  })

  return mutated ? next : elements
}

/**
 * Topmost element an arrow endpoint should snap to. Blocks are preferred
 * targets — you connect ideas to cards, rarely to a stray pencil line.
 */
export function findBindable(
  elements: CanvasElement[],
  p: Point,
  excludeId: string | null,
  zoom: number,
): CanvasElement | null {
  const slop = 14 / zoom
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i]
    if (el.id === excludeId || el.locked) continue
    if (el.family === 'shape' && (el.kind === 'draw' || el.kind === 'line' || el.kind === 'arrow')) continue

    if (el.family === 'block') {
      if (el.kind === 'frame') continue
      const b = boxOf(el)
      if (
        p.x >= b.x - slop &&
        p.x <= b.x + b.w + slop &&
        p.y >= b.y - slop &&
        p.y <= b.y + b.h + slop
      ) {
        return el
      }
      continue
    }

    if (shapeHit(el, p, slop)) return el
  }
  return null
}

export const makeBinding = (elementId: string) => ({ elementId, gap: DEFAULT_GAP })
