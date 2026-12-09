/* ------------------------------------------------------------------ *
 * Tidying the board: two commands that turn a mess into an order.
 *
 *  - cleanUpShapes: a freehand stroke that was meant to be a box, an oval,
 *    a rhombus or a line becomes that shape, in the same place and ink.
 *  - arrangeStickies: notes sorted into columns by colour or by who wrote
 *    them — the first step of affinity mapping.
 *
 * Both are one history entry, so one undo puts the mess back.
 * ------------------------------------------------------------------ */

import { pointsBounds, rotatedBounds, unionBox } from '../lib/math'
import { recognise } from '../lib/recognise'
import type { CanvasElement, ShapeElement, StickyElement, Vec2 } from '../types'
import { DEFAULT_STYLE, makeShape, makeText, type ShapeStyle } from './factories'
import { shortcut } from '../lib/platform'
import { useStore } from './store'
import { useTransient } from './transient'

/* ------------------------------ shape cleanup ---------------------------- */

/** The cleaned-up replacement for one stroke, or null to leave it be. */
function cleanOne(el: ShapeElement, author: string): ShapeElement | null {
  if (el.kind !== 'draw' || !el.points) return null
  const guess = recognise(el.points)
  if (!guess) return null

  const style: ShapeStyle = {
    ...DEFAULT_STYLE,
    stroke: el.stroke,
    fill: el.fill,
    fillStyle: el.fillStyle,
    strokeWidth: el.strokeWidth,
    strokeStyle: el.strokeStyle,
    roughness: el.roughness,
    edges: el.edges,
    opacity: el.opacity,
  }
  const extra = { angle: el.angle, groupId: el.groupId, locked: el.locked }

  if (guess === 'line') {
    const ends: Vec2[] = [el.points[0], el.points[el.points.length - 1]]
    const b = pointsBounds(ends)
    return makeShape('line', { x: el.x + b.x, y: el.y + b.y, w: b.w, h: b.h }, style, author, {
      ...extra,
      points: ends.map<Vec2>(([x, y]) => [x - b.x, y - b.y]),
    })
  }

  const b = pointsBounds(el.points)
  return makeShape(guess, { x: el.x + b.x, y: el.y + b.y, w: b.w, h: b.h }, style, author, extra)
}

/**
 * Replace every recognisable freehand stroke among `ids` with its shape.
 * Returns how many changed, so the caller can say so.
 */
export function cleanUpShapes(ids: string[]): number {
  const s = useStore.getState()
  if (!s.canEdit()) return 0
  const swaps = new Map<string, ShapeElement>()
  for (const el of s.elements) {
    if (!ids.includes(el.id) || el.family !== 'shape') continue
    const next = cleanOne(el, s.me.id)
    if (next) swaps.set(el.id, next)
  }
  if (!swaps.size) return 0

  s.pushHistory('Clean up shapes')
  useStore.setState((st) => ({
    // In place, so each shape keeps the stroke's slot in the z-order.
    elements: st.elements.map((el) => swaps.get(el.id) ?? el),
    selection: st.selection.map((id) => swaps.get(id)?.id ?? id),
  }))
  return swaps.size
}

/** Freehand strokes in a selection — what the cleanup command offers to work on. */
export const hasStrokes = (els: CanvasElement[]) => els.some((el) => el.family === 'shape' && el.kind === 'draw')

/* ----------------------------- sorting notes ----------------------------- */

export type ArrangeBy = 'color' | 'author'

const GAP = 24
const COLUMN_GAP = 56
const HEADER_H = 48

/** Account id behind an element: peer ids are `<userId>:<connection>`. */
const accountOf = (peerId: string) => peerId.split(':')[0]

/**
 * Sort sticky notes into columns — the selection's notes, or every note on
 * the board when fewer than two are selected. Largest group first; each
 * column keeps the notes' reading order. "Author" is whoever last edited
 * a note, and heads the column with their name when it is known.
 */
export function arrangeStickies(by: ArrangeBy, names: Map<string, string> = new Map()): number {
  const s = useStore.getState()
  if (!s.canEdit()) return 0
  const isNote = (el: CanvasElement): el is StickyElement => el.family === 'block' && el.kind === 'sticky' && !el.locked
  const picked = s.selectedElements().filter(isNote)
  const notes = picked.length >= 2 ? picked : s.elements.filter(isNote)
  if (notes.length < 2) return 0

  const groups = new Map<string, StickyElement[]>()
  for (const note of notes) {
    const key = by === 'color' ? note.color.toLowerCase() : accountOf(note.author)
    groups.set(key, [...(groups.get(key) ?? []), note])
  }
  const columns = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)

  const box = unionBox(notes.map(rotatedBounds))!
  const withHeaders = by === 'author'
  let x = box.x
  const moves = new Map<string, { x: number; y: number }>()
  const headers: CanvasElement[] = []

  for (const [key, group] of columns) {
    group.sort((a, b) => a.y - b.y || a.x - b.x)
    const width = Math.max(...group.map((n) => n.w))
    let y = box.y
    if (withHeaders) {
      const name = names.get(key)
      if (name) {
        const header = makeText(x, y, s.me.id, name)
        headers.push({ ...header, w: width, fontSize: 20, weight: 600 })
      }
      y += HEADER_H
    }
    for (const note of group) {
      moves.set(note.id, { x: x + (width - note.w) / 2, y })
      y += note.h + GAP
    }
    x += width + COLUMN_GAP
  }

  s.pushHistory(by === 'color' ? 'Sort notes by colour' : 'Sort notes by author')
  useStore.setState((st) => ({
    elements: [
      ...st.elements.map((el) => {
        const to = moves.get(el.id)
        // `author` is left alone: it is who last wrote on the note, which is
        // what sorting by person reads — moving a note is not writing on it.
        return to ? ({ ...el, ...to, updatedAt: Date.now() } as CanvasElement) : el
      }),
      ...headers,
    ],
    selection: [...moves.keys(), ...headers.map((h) => h.id)],
  }))
  return notes.length
}

/* ------------------------------- the commands ----------------------------- */

/** Clean up the selected strokes, and say what happened. */
export function cleanUpSelection(): void {
  const s = useStore.getState()
  const changed = cleanUpShapes(s.selection)
  useTransient
    .getState()
    .setNotice(
      changed
        ? `Cleaned up ${changed} shape${changed === 1 ? '' : 's'} — ${shortcut({ mod: true, key: 'Z' })} puts the ink back.`
        : 'Nothing there looks like a box, oval, rhombus or line yet.',
    )
}

/** Sort notes into columns, and say what happened. */
export function sortNotes(by: ArrangeBy, names?: Map<string, string>): void {
  const moved = arrangeStickies(by, names)
  useTransient
    .getState()
    .setNotice(
      moved
        ? `Sorted ${moved} notes by ${by === 'color' ? 'colour' : 'who last edited them'}.`
        : 'Sorting needs at least two sticky notes.',
    )
}
