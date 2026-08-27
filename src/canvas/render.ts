/* ------------------------------------------------------------------ *
 * Painting the shape layer.
 *
 * Draw order and camera transform are handled by the caller; every function
 * here works in world coordinates and assumes the context is already scaled.
 * ------------------------------------------------------------------ */

import { boxCenter, distToPolyline } from '../lib/math'
import { CANVAS_TOKENS, themed, type Resolved } from '../lib/theme'
import type { Camera, ShapeElement, Vec2 } from '../types'
import {
  cornerRadius,
  diamondPolyPts,
  ellipsePoly,
  fillRibbon,
  hachureLines,
  penStroke,
  rectPoly,
  roughEllipsePoints,
  roughPolyline,
  roughRoundedPolygon,
  roundedPoly,
  smoothPath,
  strokeRadii,
} from './rough'
import { makeRng } from '../lib/rng'

const DASH: Record<string, number[]> = {
  solid: [],
  dashed: [10, 8],
  dotted: [2, 6],
}

/** The defining vertices of a geometric shape, rotated into world space. */
function cornersFor(el: ShapeElement): Vec2[] {
  const base =
    el.kind === 'ellipse'
      ? ellipsePoly(el.x, el.y, el.w, el.h)
      : el.kind === 'diamond'
        ? diamondPolyPts(el.x, el.y, el.w, el.h)
        : rectPoly(el.x, el.y, el.w, el.h)
  return rotatePoints(base, el)
}

/** How far the corners of this element are trimmed back. 0 for sharp edges. */
function radiusFor(el: ShapeElement): number {
  return el.edges === 'round' && el.kind !== 'ellipse' ? cornerRadius(el.w, el.h) : 0
}

/**
 * The outline used for fills and hit testing. It follows the rounded corners
 * so a solid fill can't poke out past the stroke, and clicking just outside a
 * rounded corner misses the shape the way it looks like it should.
 */
function polyFor(el: ShapeElement): Vec2[] {
  const corners = cornersFor(el)
  const r = radiusFor(el)
  return r > 0 ? roundedPoly(corners, r) : corners
}

/** Absolute points for a polyline element, honouring rotation. */
export function absolutePoints(el: ShapeElement): Vec2[] {
  const pts = el.points ?? []
  if (!el.angle) return pts.map<Vec2>(([px, py]) => [el.x + px, el.y + py])
  const c = boxCenter(el)
  const s = Math.sin(el.angle)
  const co = Math.cos(el.angle)
  return pts.map<Vec2>(([px, py]) => {
    const dx = el.x + px - c.x
    const dy = el.y + py - c.y
    return [c.x + dx * co - dy * s, c.y + dx * s + dy * co]
  })
}

function applyStroke(
  ctx: CanvasRenderingContext2D,
  el: ShapeElement,
  zoom: number,
  theme: Resolved,
) {
  ctx.strokeStyle = themed(el.stroke, theme)
  ctx.lineWidth = el.strokeWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const dash = DASH[el.strokeStyle] ?? []
  ctx.setLineDash(dash.map((d) => d * (el.strokeWidth / 2)))
  // Hairlines vanish when zoomed way out; keep them perceptible.
  if (el.strokeWidth * zoom < 0.75) ctx.lineWidth = 0.75 / zoom
}

function paintFill(
  ctx: CanvasRenderingContext2D,
  el: ShapeElement,
  poly: Vec2[],
  theme: Resolved,
) {
  if (el.fillStyle === 'none' || el.fill === 'transparent' || !el.fill) return
  const fill = themed(el.fill, theme)

  if (el.fillStyle === 'solid') {
    ctx.save()
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.moveTo(poly[0][0], poly[0][1])
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1])
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    return
  }

  const gap = Math.max(5, 9 - el.strokeWidth)
  const angles = el.fillStyle === 'cross' ? [-Math.PI / 4, Math.PI / 4] : [-Math.PI / 4]
  ctx.save()
  ctx.strokeStyle = fill
  ctx.lineWidth = Math.max(0.9, el.strokeWidth * 0.6)
  ctx.lineCap = 'round'
  ctx.setLineDash([])
  // Fill strokes bow like the outline does, just more softly.
  const pen = { roughness: el.roughness * 0.6, seed: el.seed, strokeWidth: el.strokeWidth }
  const rand = makeRng(el.seed + 733)
  ctx.beginPath()
  for (const angle of angles) {
    for (const [a, b] of hachureLines(poly, gap, angle, el.seed)) {
      if (el.roughness === 0) {
        ctx.moveTo(a[0], a[1])
        ctx.lineTo(b[0], b[1])
      } else {
        penStroke(ctx, a, b, pen, rand, false)
      }
    }
  }
  ctx.stroke()
  ctx.restore()
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  tip: Vec2,
  from: Vec2,
  el: ShapeElement,
  kind: string,
  theme: Resolved,
) {
  if (kind === 'none') return
  const angle = Math.atan2(tip[1] - from[1], tip[0] - from[0])
  const size = Math.max(11, el.strokeWidth * 5.5)

  if (kind === 'dot') {
    ctx.save()
    ctx.setLineDash([])
    ctx.fillStyle = themed(el.stroke, theme)
    ctx.beginPath()
    ctx.arc(tip[0], tip[1], size * 0.28, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  const spread = kind === 'triangle' ? 0.38 : 0.48
  const p1: Vec2 = [tip[0] - Math.cos(angle - spread) * size, tip[1] - Math.sin(angle - spread) * size]
  const p2: Vec2 = [tip[0] - Math.cos(angle + spread) * size, tip[1] - Math.sin(angle + spread) * size]

  ctx.save()
  ctx.setLineDash([])
  if (kind === 'triangle') {
    ctx.fillStyle = themed(el.stroke, theme)
    ctx.beginPath()
    ctx.moveTo(tip[0], tip[1])
    ctx.lineTo(p1[0], p1[1])
    ctx.lineTo(p2[0], p2[1])
    ctx.closePath()
    ctx.fill()
  } else {
    ctx.strokeStyle = themed(el.stroke, theme)
    roughPolyline(ctx, [p1, tip, p2], false, {
      roughness: el.roughness * 0.4,
      seed: el.seed + 41,
      strokeWidth: el.strokeWidth,
    })
  }
  ctx.restore()
}

export function drawShape(
  ctx: CanvasRenderingContext2D,
  el: ShapeElement,
  cam: Camera,
  theme: Resolved,
) {
  ctx.save()
  ctx.globalAlpha = el.opacity

  const rough = { roughness: el.roughness, seed: el.seed, strokeWidth: el.strokeWidth }

  if (el.kind === 'draw') {
    const pts = absolutePoints(el)
    ctx.fillStyle = themed(el.stroke, theme)
    if (el.strokeStyle === 'solid') {
      fillRibbon(ctx, pts, strokeRadii(pts, el.pressures ?? [], el.strokeWidth * 2.1))
    } else {
      // Dashed/dotted ink keeps a constant width — a tapered dash reads as noise.
      applyStroke(ctx, el, cam.zoom, theme)
      smoothPath(ctx, pts)
      ctx.stroke()
    }
    ctx.restore()
    return
  }

  if (el.kind === 'line' || el.kind === 'arrow') {
    const pts = absolutePoints(el)
    if (pts.length >= 2) {
      applyStroke(ctx, el, cam.zoom, theme)
      const type = el.arrowType ?? 'sharp'
      if (type === 'elbow') {
        // Elbow routes are machine-made, so they never get the sketchy pass:
        // a wobbly right angle just reads as a mistake.
        elbowPath(ctx, pts, el.strokeWidth)
        ctx.stroke()
      } else if (type === 'curved' && pts.length > 2) {
        smoothPath(ctx, pts)
        ctx.stroke()
      } else {
        roughPolyline(ctx, pts, false, rough)
      }
      if (el.kind === 'arrow') {
        drawArrowhead(ctx, pts[pts.length - 1], pts[pts.length - 2], el, el.endArrow ?? 'arrow', theme)
        drawArrowhead(ctx, pts[0], pts[1], el, el.startArrow ?? 'none', theme)
      }
    }
    if (el.label) drawEdgeLabel(ctx, el, pts, theme)
    ctx.restore()
    return
  }

  const poly = polyFor(el)
  paintFill(ctx, el, poly, theme)
  applyStroke(ctx, el, cam.zoom, theme)

  if (el.kind === 'ellipse') {
    if (el.roughness === 0) {
      ctx.beginPath()
      ctx.ellipse(el.x + el.w / 2, el.y + el.h / 2, el.w / 2, el.h / 2, el.angle, 0, Math.PI * 2)
      ctx.stroke()
    } else {
      // Ellipses get a dedicated wobble; jittering a 64-gon looks like a scribble.
      for (let pass = 0; pass < 2; pass++) {
        const loop = rotatePoints(roughEllipsePoints(el.x, el.y, el.w, el.h, rough, pass), el)
        smoothPath(ctx, loop)
        ctx.stroke()
      }
    }
  } else {
    // Rounded and sharp go through one path; radius 0 falls back to plain sides.
    roughRoundedPolygon(ctx, cornersFor(el), radiusFor(el), rough)
  }

  if (el.label) {
    const c = boxCenter(el)
    ctx.save()
    ctx.setLineDash([])
    ctx.globalAlpha = el.opacity
    ctx.fillStyle = themed(el.stroke, theme)
    ctx.font = '500 16px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(el.label, c.x, c.y)
    ctx.restore()
  }

  ctx.restore()
}

/** Orthogonal run with its corners eased, so bends read as turns not kinks. */
function elbowPath(ctx: CanvasRenderingContext2D, pts: Vec2[], strokeWidth: number) {
  const maxRadius = Math.max(6, Math.min(16, strokeWidth * 4))
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1]
    const cur = pts[i]
    const next = pts[i + 1]
    const back = Math.hypot(cur[0] - prev[0], cur[1] - prev[1])
    const fwd = Math.hypot(next[0] - cur[0], next[1] - cur[1])
    const r = Math.min(maxRadius, back / 2, fwd / 2)
    if (r < 0.5) ctx.lineTo(cur[0], cur[1])
    else ctx.arcTo(cur[0], cur[1], next[0], next[1], r)
  }
  const last = pts[pts.length - 1]
  ctx.lineTo(last[0], last[1])
}

/** Rotate a world-space point cloud about an element's centre. */
function rotatePoints(pts: Vec2[], el: ShapeElement): Vec2[] {
  if (!el.angle) return pts
  const c = boxCenter(el)
  const s = Math.sin(el.angle)
  const co = Math.cos(el.angle)
  return pts.map<Vec2>(([x, y]) => {
    const dx = x - c.x
    const dy = y - c.y
    return [c.x + dx * co - dy * s, c.y + dx * s + dy * co]
  })
}

/** Label sitting on the midpoint of an arrow, with the line knocked out behind it. */
function drawEdgeLabel(
  ctx: CanvasRenderingContext2D,
  el: ShapeElement,
  pts: Vec2[],
  theme: Resolved,
) {
  if (pts.length < 2 || !el.label) return
  const mid = pathMidpoint(pts)
  ctx.save()
  ctx.setLineDash([])
  ctx.font = '500 13px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(el.label).width
  ctx.fillStyle = CANVAS_TOKENS[theme].labelKnockout
  ctx.beginPath()
  ctx.roundRect(mid[0] - width / 2 - 7, mid[1] - 11, width + 14, 22, 6)
  ctx.fill()
  ctx.fillStyle = themed(el.stroke, theme)
  ctx.fillText(el.label, mid[0], mid[1])
  ctx.restore()
}

/** Halfway along the path by arc length, so a label never rides a corner. */
function pathMidpoint(pts: Vec2[]): Vec2 {
  let total = 0
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  let left = total / 2
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    if (left <= seg) {
      const t = seg === 0 ? 0 : left / seg
      return [
        pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
        pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
      ]
    }
    left -= seg
  }
  return pts[pts.length - 1]
}

/** Hit test in world space. `slop` widens the target for thin geometry. */
export function shapeHit(el: ShapeElement, p: { x: number; y: number }, slop: number): boolean {
  const threshold = Math.max(el.strokeWidth, 4) + slop

  if (el.kind === 'draw' || el.kind === 'line' || el.kind === 'arrow') {
    return distToPolyline(p, absolutePoints(el)) <= threshold
  }

  const poly = polyFor(el)
  const onEdge = distToPolyline(p, [...poly, poly[0]]) <= threshold
  if (onEdge) return true
  if (el.fillStyle === 'none' || el.fill === 'transparent') return false

  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
