/* ------------------------------------------------------------------ *
 * Reading a freehand stroke as the shape it was meant to be.
 *
 * Pure geometry, kept apart from the store so it can be tested alone.
 * ------------------------------------------------------------------ */

import type { ShapeKind, Vec2 } from '../types'
import { pointsBounds } from './math'

export type Guess = Extract<ShapeKind, 'rect' | 'ellipse' | 'diamond' | 'line'>

/** How far, as a share of the stroke's size, a guess may miss by and still count. */
const CLOSED_GAP = 0.22
const LINE_BEND = 0.09
const SHAPE_MISS = 0.075

/**
 * What a freehand stroke was trying to be, or null when it looks like
 * handwriting rather than a shape. Works on the stroke's own points, in
 * its own box, so rotation does not matter.
 */
export function recognise(points: Vec2[]): Guess | null {
  if (points.length < 4) return null
  const b = pointsBounds(points)
  const diag = Math.hypot(b.w, b.h)
  if (diag < 12) return null

  const [x0, y0] = points[0]
  const [x1, y1] = points[points.length - 1]
  const gap = Math.hypot(x1 - x0, y1 - y0)

  if (gap > diag * CLOSED_GAP) {
    // Open: a line if nothing strays far from the chord.
    const len = Math.max(gap, 1)
    let worst = 0
    for (const [x, y] of points) {
      const d = Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / len
      worst = Math.max(worst, d)
    }
    return worst / len < LINE_BEND ? 'line' : null
  }

  // Closed: which outline do the points sit on, in the stroke's unit box?
  if (b.w < 6 || b.h < 6) return null
  let rect = 0
  let ellipse = 0
  let diamond = 0
  for (const [px, py] of points) {
    const x = (px - b.x) / b.w
    const y = (py - b.y) / b.h
    rect += Math.min(x, 1 - x, y, 1 - y)
    ellipse += Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.5)
    diamond += Math.abs(Math.abs(x - 0.5) + Math.abs(y - 0.5) - 0.5) / Math.SQRT2
  }
  const scores: [Guess, number][] = [
    ['rect', rect / points.length],
    ['ellipse', ellipse / points.length],
    ['diamond', diamond / points.length],
  ]
  scores.sort((a, b) => a[1] - b[1])
  return scores[0][1] < SHAPE_MISS ? scores[0][0] : null
}
