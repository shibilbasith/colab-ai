/* ------------------------------------------------------------------ *
 * Things a person can ask of the board by name.
 *
 * The context menu and the keyboard reach for the same operations, so they
 * live here as plain calls rather than inside either one. Each reads the
 * store fresh, checks permission itself, and says something when the
 * result would otherwise be invisible.
 * ------------------------------------------------------------------ */

import { rerouteArrows } from '../canvas/bindings'
import { copyElements } from '../lib/clipboard'
import { copyBlobToClipboard, copySvgToClipboard, renderPng, renderSvg } from '../lib/export'
import { rotatedBounds, unionBox } from '../lib/math'
import type { CanvasElement, ShapeElement } from '../types'
import { newThreadId } from './collab'
import { makeFrame, type ShapeStyle } from './factories'
import { useStore } from './store'
import { useTransient } from './transient'

const notice = (text: string) => useTransient.getState().setNotice(text)

/* ------------------------------ clipboard ------------------------------ */

export function copySelection(): void {
  copyElements(useStore.getState().selectedElements())
}

export function cutSelection(): void {
  const s = useStore.getState()
  if (!s.canEdit() || !s.selection.length) return
  copyElements(s.selectedElements())
  s.deleteElements(s.selection)
}

/** The selection as a picture, or the whole board when nothing is selected. */
export async function copyAsPng(): Promise<void> {
  const { selection } = useStore.getState()
  try {
    const result = await renderPng({ ids: selection.length ? selection : null, scale: 2, background: true })
    if (await copyBlobToClipboard(result.blob)) notice(`Copied ${result.width} × ${result.height} PNG.`)
    else notice('This browser would not take an image on the clipboard. Try Export instead.')
  } catch (error) {
    notice(error instanceof Error ? error.message : 'The copy did not finish.')
  }
}

export async function copyAsSvg(): Promise<void> {
  const { selection } = useStore.getState()
  try {
    const result = await renderSvg({ ids: selection.length ? selection : null, background: false })
    if (await copySvgToClipboard(result.markup)) notice(`Copied ${result.width} × ${result.height} SVG.`)
    else notice('This browser would not write to the clipboard. Try Export instead.')
  } catch (error) {
    notice(error instanceof Error ? error.message : 'The copy did not finish.')
  }
}

/* -------------------------------- style -------------------------------- */

let copiedStyle: ShapeStyle | null = null

const STYLE_KEYS = [
  'stroke',
  'fill',
  'fillStyle',
  'strokeWidth',
  'strokeStyle',
  'roughness',
  'edges',
  'opacity',
  'arrowType',
  'startArrow',
  'endArrow',
] as const satisfies readonly (keyof ShapeStyle)[]

export const hasCopiedStyle = () => copiedStyle !== null

export function copyStyle(): void {
  const shape = useStore.getState().selectedElements().find((el): el is ShapeElement => el.family === 'shape')
  if (!shape) return
  copiedStyle = Object.fromEntries(STYLE_KEYS.map((k) => [k, shape[k]])) as unknown as ShapeStyle
  notice('Style copied.')
}

export function pasteStyle(): void {
  const s = useStore.getState()
  if (!copiedStyle || !s.canEdit()) return
  // Connector-only settings would otherwise turn up as stray fields on boxes.
  const { arrowType, startArrow, endArrow, ...common } = copiedStyle
  const connectors = s.selectedElements().some((el) => el.family === 'shape' && (el.kind === 'arrow' || el.kind === 'line'))
  s.applyStyleToSelection(connectors ? { ...common, arrowType, startArrow, endArrow } : common)
}

/* ------------------------------ comments ------------------------------- */

/** A thread pinned to the top-right corner of what is selected. */
export function commentOnSelection(): void {
  const s = useStore.getState()
  if (!s.canComment()) return
  const picked = s.selectedElements()
  const box = unionBox(picked.map(rotatedBounds))
  if (!box) return
  s.addThread({
    id: newThreadId(),
    elementId: picked.length === 1 ? picked[0].id : null,
    x: box.x + box.w,
    y: box.y,
    resolved: false,
    replies: [],
    createdAt: Date.now(),
  })
  s.setRightPanel('comments')
}

/* -------------------------------- frames ------------------------------- */

const FRAME_PADDING = 32

/**
 * A frame drawn around the selection, slotted in just below its lowest
 * member so it sits behind what it holds without jumping over anything else.
 */
export function frameSelection(): void {
  const s = useStore.getState()
  if (!s.canEdit() || !s.selection.length) return
  const box = unionBox(s.selectedElements().map(rotatedBounds))
  if (!box) return

  const frame = makeFrame(
    box.x - FRAME_PADDING,
    box.y - FRAME_PADDING,
    box.w + FRAME_PADDING * 2,
    box.h + FRAME_PADDING * 2,
    s.me.id,
  )
  const lowest = s.elements.findIndex((el) => s.selection.includes(el.id))
  s.pushHistory('Add frame')
  const elements = [...s.elements]
  elements.splice(Math.max(0, lowest), 0, frame)
  useStore.setState({ elements, selection: [frame.id] })
}

/* -------------------------------- shapes ------------------------------- */

export type SwappableShape = 'rect' | 'ellipse' | 'diamond'
const SWAPPABLE: ReadonlySet<string> = new Set<SwappableShape>(['rect', 'ellipse', 'diamond'])

export const isSwappable = (el: CanvasElement): el is ShapeElement =>
  el.family === 'shape' && SWAPPABLE.has(el.kind)

/** Swap boxes, ellipses and diamonds for one another, keeping everything else. */
export function changeShape(kind: SwappableShape): void {
  const s = useStore.getState()
  if (!s.canEdit()) return
  const ids = s.selectedElements().filter((el) => isSwappable(el) && el.kind !== kind).map((el) => el.id)
  if (!ids.length) return

  s.pushHistory('Change shape')
  const swapped = s.elements.map((el) =>
    ids.includes(el.id) ? ({ ...el, kind, updatedAt: Date.now(), author: s.me.id } as CanvasElement) : el,
  )
  // Arrows glued to a changed outline have to find its new edge.
  const glued = swapped
    .filter(
      (el) =>
        el.family === 'shape' &&
        ((el.startBinding && ids.includes(el.startBinding.elementId)) ||
          (el.endBinding && ids.includes(el.endBinding.elementId))),
    )
    .map((el) => el.id)
  useStore.setState({ elements: rerouteArrows(swapped, glued) })
}
