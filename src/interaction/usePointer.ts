/* ------------------------------------------------------------------ *
 * The pointer state machine.
 *
 * One capture-phase listener on the canvas surface drives every gesture:
 * pan, marquee, move, resize, rotate, freehand, shape creation, arrow
 * binding and erasing. Because picking is geometric rather than DOM-based,
 * a sticky note and a pencil stroke go down exactly the same path.
 * ------------------------------------------------------------------ */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  findBindable,
  geometryFromPoints,
  makeBinding,
  refreshBindings,
  rerouteArrows,
} from '../canvas/bindings'
import { absolutePoints } from '../canvas/render'
import { hashSeed, uid } from '../lib/id'
import {
  boxCenter,
  boxOf,
  pointsBounds,
  rotatedBounds,
  screenToWorld,
  worldToScreen,
  type Box,
} from '../lib/math'
import { newThreadId, publishCursor } from '../state/collab'
import {
  EMOJI_SIZE,
  makeEmoji,
  makeFrame,
  makeShape,
  makeSticky,
  makeText,
  minSize,
  STICKY_SIZE,
} from '../state/factories'
import { rememberTableClick } from '../blocks/TableBlock'
import { expandGroups, useStore } from '../state/store'
import { useTransient } from '../state/transient'
import type { CanvasElement, Point, ShapeElement, ShapeKind, Vec2 } from '../types'
import {
  computeSnap,
  elementHit,
  handlePositions,
  HANDLE_CURSORS,
  isConnectorElement,
  linearHandles,
  marqueeMatches,
  pickElement,
  pickHandle,
  pickLinearHandle,
  resizeBox,
  resizeRotated,
  scaleElement,
  selectionBox,
  shapeAspect,
  type Handle,
} from './geometry'

type Gesture =
  | { type: 'none' }
  | { type: 'pan'; startScreen: Point; startCam: { x: number; y: number } }
  | { type: 'marquee'; origin: Point; base: string[] }
  | { type: 'move'; origin: Point; ids: string[]; start: Map<string, Point>; moved: boolean }
  | {
      type: 'resize'
      handle: Handle
      ids: string[]
      startBox: Box
      start: Map<string, CanvasElement>
      single: CanvasElement | null
    }
  | {
      type: 'rotate'
      center: Point
      startAngle: number
      start: Map<string, { angle: number; center: Point }>
      ids: string[]
    }
  | { type: 'draw'; id: string; origin: Point; points: Vec2[]; pressures: number[]; last: Point }
  | { type: 'linear'; id: string; origin: Point }
  | {
      type: 'point'
      id: string
      /** Vertices drag; midpoints add a bend, or slide an elbow segment. */
      kind: 'vertex' | 'mid'
      index: number
      /** Absolute points as they stood when the drag began. */
      start: Vec2[]
      origin: Point
      moved: boolean
    }
  | { type: 'create'; id: string; origin: Point }
  | { type: 'erase' }

const DRAG_THRESHOLD = 3
const SHAPE_TOOLS: Record<string, ShapeKind> = {
  rect: 'rect',
  ellipse: 'ellipse',
  diamond: 'diamond',
}

/** Raw store writes — history is pushed once per gesture, not per frame. */
const setElements = (fn: (els: CanvasElement[]) => CanvasElement[]) =>
  useStore.setState((s) => ({ elements: fn(s.elements) }))

const patchRaw = (id: string, patch: Partial<CanvasElement>) =>
  setElements((els) => els.map((e) => (e.id === id ? ({ ...e, ...patch } as CanvasElement) : e)))

const toPoints = (pts: Vec2[]): Point[] => pts.map(([x, y]) => ({ x, y }))

/** Store a connector from world-space points, re-anchoring its box as it goes. */
const writeLinear = (id: string, pts: Vec2[], extra: Partial<ShapeElement> = {}) =>
  patchRaw(id, { ...geometryFromPoints(toPoints(pts)), ...extra } as Partial<CanvasElement>)

/** Same, but the connector is re-routed afterwards — for endpoint drags. */
const writeLinearRouted = (id: string, pts: Vec2[], extra: Partial<ShapeElement> = {}) =>
  setElements((els) =>
    rerouteArrows(
      els.map((e) =>
        e.id === id
          ? ({ ...e, ...geometryFromPoints(toPoints(pts)), ...extra } as CanvasElement)
          : e,
      ),
      [id],
    ),
  )

export function useCanvasPointer(surfaceRef: React.RefObject<HTMLDivElement | null>) {
  const gesture = useRef<Gesture>({ type: 'none' })
  const [cursor, setCursor] = useState('default')
  const erasingRef = useRef<Set<string>>(new Set())

  const toScreenPoint = useCallback((e: PointerEvent | MouseEvent): Point => {
    const rect = surfaceRef.current?.getBoundingClientRect()
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) }
  }, [surfaceRef])

  const toWorld = useCallback(
    (e: PointerEvent | MouseEvent): Point => screenToWorld(toScreenPoint(e), useStore.getState().camera),
    [toScreenPoint],
  )

  /* ------------------------------ pointer down ----------------------------- */

  const onPointerDown = useCallback(
    (e: PointerEvent) => {
      const target = e.target as HTMLElement
      // Anything that opts into its own interaction (text editors, comment pins,
      // floating UI) keeps the event.
      if (target.closest('[data-interactive]')) return
      if (e.button === 2) return

      const s = useStore.getState()
      const t = useTransient.getState()
      const screen = toScreenPoint(e)
      const world = screenToWorld(screen, s.camera)
      surfaceRef.current?.setPointerCapture(e.pointerId)

      const wantsPan = e.button === 1 || t.spacePan || s.tool === 'hand'
      if (wantsPan) {
        gesture.current = { type: 'pan', startScreen: screen, startCam: { x: s.camera.x, y: s.camera.y } }
        setCursor('grabbing')
        return
      }

      if (s.editingId) s.setEditing(null)

      const editable = s.canEdit()

      if (s.tool === 'comment') {
        if (!s.canComment()) return
        const hit = pickElement(s.elements, world, s.camera.zoom)
        s.addThread({
          id: newThreadId(),
          elementId: hit?.id ?? null,
          x: world.x,
          y: world.y,
          resolved: false,
          replies: [],
          createdAt: Date.now(),
        })
        s.setRightPanel('comments')
        if (!s.toolLocked) s.setTool('select')
        return
      }

      if (!editable) {
        // Viewers may still select things to read comments attached to them.
        const hit = pickElement(s.elements, world, s.camera.zoom)
        s.setSelection(hit ? expandGroups(s.elements, [hit.id]) : [])
        gesture.current = { type: 'pan', startScreen: screen, startCam: { x: s.camera.x, y: s.camera.y } }
        return
      }

      /* --------------------------- select tool --------------------------- */

      if (s.tool === 'select') {
        // A lone connector is edited point-by-point instead of by its box, so
        // its grips are offered before anything else can claim the press.
        const sole = s.selection.length === 1 ? s.elementById(s.selection[0]) : null
        const connector = isConnectorElement(sole) && !sole.locked ? sole : null
        if (connector) {
          const grip = pickLinearHandle(
            linearHandles(connector, s.camera.zoom),
            screen,
            (p) => worldToScreen(p, s.camera),
          )
          if (grip) {
            s.pushHistory('Edit arrow')
            gesture.current = {
              type: 'point',
              id: connector.id,
              kind: grip.kind,
              index: grip.index,
              start: absolutePoints(connector),
              origin: world,
              moved: false,
            }
            setCursor('grabbing')
            return
          }
        }

        const box = connector ? null : selectionBox(s.elements, s.selection)
        if (box) {
          const single = s.selection.length === 1 ? s.elementById(s.selection[0]) : undefined
          const angle = s.selection.length === 1 ? (single?.angle ?? 0) : 0
          const handles = handlePositions(box, angle, (p) => ({
            x: (p.x - s.camera.x) * s.camera.zoom,
            y: (p.y - s.camera.y) * s.camera.zoom,
          }))
          const handle = pickHandle(handles, screen)
          if (handle === 'rotate') {
            const center = boxCenter(box)
            s.pushHistory('Rotate')
            gesture.current = {
              type: 'rotate',
              center,
              startAngle: Math.atan2(world.y - center.y, world.x - center.x),
              ids: [...s.selection],
              start: new Map(
                s.selectedElements().map((el) => [el.id, { angle: el.angle, center: boxCenter(boxOf(el)) }]),
              ),
            }
            setCursor('grabbing')
            return
          }
          if (handle) {
            s.pushHistory('Resize')
            gesture.current = {
              type: 'resize',
              handle,
              ids: [...s.selection],
              startBox: box,
              start: new Map(s.selectedElements().map((el) => [el.id, el])),
              single: s.selection.length === 1 ? (single ?? null) : null,
            }
            setCursor(HANDLE_CURSORS[handle])
            return
          }
        }

        const hit = pickElement(s.elements, world, s.camera.zoom)

        if (!hit) {
          if (!e.shiftKey) s.clearSelection()
          gesture.current = { type: 'marquee', origin: world, base: e.shiftKey ? [...s.selection] : [] }
          useTransient.getState().setMarquee({ x: world.x, y: world.y, w: 0, h: 0 })
          return
        }

        let ids = s.selection
        if (e.shiftKey) {
          const group = expandGroups(s.elements, [hit.id])
          const already = group.every((id) => s.selection.includes(id))
          ids = already ? s.selection.filter((id) => !group.includes(id)) : [...new Set([...s.selection, ...group])]
          s.setSelection(ids)
          if (already) return
        } else if (!s.selection.includes(hit.id)) {
          ids = expandGroups(s.elements, [hit.id])
          s.setSelection(ids)
        }

        // Alt-drag leaves a copy behind, the way every canvas tool does.
        if (e.altKey) {
          s.duplicateSelection(0)
          ids = useStore.getState().selection
        } else {
          s.pushHistory('Move')
        }

        const start = new Map<string, Point>()
        for (const el of useStore.getState().elements) if (ids.includes(el.id)) start.set(el.id, { x: el.x, y: el.y })
        gesture.current = { type: 'move', origin: world, ids, start, moved: false }
        useTransient.getState().setDragging(true)
        setCursor('move')
        return
      }

      /* ------------------------- creation tools -------------------------- */

      if (s.tool === 'draw') {
        const id = uid('draw')
        s.pushHistory('Draw')
        const el = makeShape('draw', { x: world.x, y: world.y, w: 0, h: 0 }, s.style, s.me.id, {
          points: [[0, 0]],
          pressures: [pressureOf(e, 0)],
        })
        el.id = id
        el.seed = hashSeed(id)
        setElements((els) => [...els, el])
        gesture.current = {
          type: 'draw',
          id,
          origin: world,
          points: [[0, 0]],
          pressures: [pressureOf(e, 0)],
          last: world,
        }
        return
      }

      if (s.tool === 'line' || s.tool === 'arrow') {
        s.pushHistory(s.tool === 'arrow' ? 'Arrow' : 'Line')
        const bindTo = s.tool === 'arrow' ? findBindable(s.elements, world, null, s.camera.zoom) : null
        const el = makeShape(s.tool, { x: world.x, y: world.y, w: 0, h: 0 }, s.style, s.me.id, {
          points: [
            [0, 0],
            [0, 0],
          ],
          startBinding: bindTo ? makeBinding(bindTo.id) : null,
        })
        setElements((els) => [...els, el])
        s.setSelection([el.id])
        gesture.current = { type: 'linear', id: el.id, origin: world }
        return
      }

      if (SHAPE_TOOLS[s.tool]) {
        s.pushHistory('Add shape')
        const el = makeShape(SHAPE_TOOLS[s.tool], { x: world.x, y: world.y, w: 0, h: 0 }, s.style, s.me.id)
        setElements((els) => [...els, el])
        s.setSelection([el.id])
        gesture.current = { type: 'create', id: el.id, origin: world }
        return
      }

      if (s.tool === 'frame') {
        s.pushHistory('Add frame')
        const el = makeFrame(world.x, world.y, 0, 0, s.me.id, 'Section')
        setElements((els) => [el, ...els]) // frames sit behind their contents
        s.setSelection([el.id])
        gesture.current = { type: 'create', id: el.id, origin: world }
        return
      }

      if (s.tool === 'eraser') {
        erasingRef.current = new Set()
        gesture.current = { type: 'erase' }
        eraseAt(world, s.camera.zoom, erasingRef.current)
        return
      }

      if (s.tool === 'sticky') {
        const el = makeSticky(
          world.x - STICKY_SIZE.w / 2,
          world.y - STICKY_SIZE.h / 2,
          s.me.id,
          '',
          s.stickyColor,
        )
        s.addElements([el], { label: 'Add sticky note' })
        // setTool clears editingId, so revert the tool *before* opening the editor.
        if (!s.toolLocked) s.setTool('select')
        useStore.getState().setSelection([el.id])
        useStore.getState().setEditing(el.id)
        return
      }

      if (s.tool === 'text') {
        const el = makeText(world.x, world.y - 16, s.me.id)
        s.addElements([el], { label: 'Add text' })
        if (!s.toolLocked) s.setTool('select')
        useStore.getState().setSelection([el.id])
        useStore.getState().setEditing(el.id)
        return
      }

      if (s.tool === 'analytics') {
        // The toolbar arms a block kind; the click just chooses where it lands.
        const kind = t.pendingBlock
        if (kind) {
          window.dispatchEvent(new CustomEvent('colab:place-block', { detail: { kind, x: world.x, y: world.y } }))
          t.setPendingBlock(null)
          if (!s.toolLocked) s.setTool('select')
        }
        return
      }

      if (s.tool === 'emoji') {
        // The picker arms a glyph; the click only chooses where it lands.
        const emoji = t.pendingEmoji
        if (!emoji) {
          window.dispatchEvent(new CustomEvent('colab:open-emoji'))
          return
        }
        const el = makeEmoji(world.x - EMOJI_SIZE / 2, world.y - EMOJI_SIZE / 2, s.me.id, emoji)
        s.addElements([el], { label: 'Add emoji' })
        useStore.getState().setSelection([el.id])
        if (!s.toolLocked) {
          s.setTool('select')
          t.setPendingEmoji(null)
        }
        return
      }

      if (s.tool === 'image') {
        window.dispatchEvent(new CustomEvent('colab:pick-image', { detail: { x: world.x, y: world.y } }))
        if (!s.toolLocked) s.setTool('select')
        return
      }
    },
    [surfaceRef, toScreenPoint],
  )

  /* ------------------------------ pointer move ----------------------------- */

  const onPointerMove = useCallback(
    (e: PointerEvent) => {
      const s = useStore.getState()
      const screen = toScreenPoint(e)
      const world = screenToWorld(screen, s.camera)
      useTransient.getState().setPointer(world)
      publishCursor(world)

      const g = gesture.current

      switch (g.type) {
        case 'none': {
          updateHoverCursor(world, screen, s, setCursor)
          return
        }

        case 'pan': {
          const cam = s.camera
          useStore.setState({
            camera: {
              ...cam,
              x: g.startCam.x - (screen.x - g.startScreen.x) / cam.zoom,
              y: g.startCam.y - (screen.y - g.startScreen.y) / cam.zoom,
            },
            following: null,
          })
          return
        }

        case 'marquee': {
          const box: Box = {
            x: Math.min(g.origin.x, world.x),
            y: Math.min(g.origin.y, world.y),
            w: Math.abs(world.x - g.origin.x),
            h: Math.abs(world.y - g.origin.y),
          }
          useTransient.getState().setMarquee(box)
          const hits = s.elements.filter((el) => !el.locked && marqueeMatches(el, box)).map((el) => el.id)
          s.setSelection(expandGroups(s.elements, [...new Set([...g.base, ...hits])]))
          return
        }

        case 'move': {
          let dx = world.x - g.origin.x
          let dy = world.y - g.origin.y
          if (Math.abs(dx) < DRAG_THRESHOLD / s.camera.zoom && Math.abs(dy) < DRAG_THRESHOLD / s.camera.zoom && !g.moved) {
            return
          }
          g.moved = true

          if (e.shiftKey) {
            // Constrain to the dominant axis.
            if (Math.abs(dx) > Math.abs(dy)) dy = 0
            else dx = 0
          }

          const movingBox = unionOf(s.elements, g.ids, g.start, dx, dy)
          if (movingBox && !e.metaKey && !e.ctrlKey) {
            const others = s.elements.filter((el) => !g.ids.includes(el.id) && el.kind !== 'frame')
            const snap = computeSnap(movingBox, others, s.camera.zoom)
            dx += snap.dx
            dy += snap.dy
            useTransient.getState().setSnap(snap.vertical, snap.horizontal)
          } else {
            useTransient.getState().setSnap([], [])
          }

          setElements((els) =>
            refreshBindings(
              els.map((el) => {
                const from = g.start.get(el.id)
                return from ? ({ ...el, x: from.x + dx, y: from.y + dy } as CanvasElement) : el
              }),
            ),
          )
          return
        }

        case 'resize': {
          if (g.single) {
            const patch = resizeRotated(
              g.start.get(g.single.id)!,
              g.handle,
              world,
              e.shiftKey ? (g.startBox.w / Math.max(g.startBox.h, 1)) : shapeAspect(g.single),
              e.altKey,
            )
            setElements((els) => refreshBindings(els.map((el) => (el.id === g.single!.id ? ({ ...el, ...patch } as CanvasElement) : el))))
            return
          }
          const next = resizeBox(g.startBox, g.handle, world, {
            min: { w: 20, h: 20 },
            aspect: e.shiftKey ? g.startBox.w / Math.max(g.startBox.h, 1) : null,
            fromCenter: e.altKey,
          })
          setElements((els) =>
            refreshBindings(
              els.map((el) => {
                const from = g.start.get(el.id)
                if (!from) return el
                return { ...el, ...scaleElement(from, g.startBox, next) } as CanvasElement
              }),
            ),
          )
          return
        }

        case 'rotate': {
          const raw = Math.atan2(world.y - g.center.y, world.x - g.center.x) - g.startAngle
          const delta = e.shiftKey ? Math.round(raw / (Math.PI / 12)) * (Math.PI / 12) : raw
          const cos = Math.cos(delta)
          const sin = Math.sin(delta)
          setElements((els) =>
            els.map((el) => {
              const from = g.start.get(el.id)
              if (!from) return el
              // Orbit each element's centre around the selection centre, then spin it.
              const ox = from.center.x - g.center.x
              const oy = from.center.y - g.center.y
              const cx = g.center.x + ox * cos - oy * sin
              const cy = g.center.y + ox * sin + oy * cos
              return { ...el, angle: from.angle + delta, x: cx - el.w / 2, y: cy - el.h / 2 } as CanvasElement
            }),
          )
          return
        }

        case 'draw': {
          const dist = Math.hypot(world.x - g.last.x, world.y - g.last.y)
          const minDist = 1.4 / s.camera.zoom
          if (dist < minDist) return
          g.points.push([world.x - g.origin.x, world.y - g.origin.y])
          g.pressures.push(pressureOf(e, dist * s.camera.zoom))
          g.last = world
          const b = pointsBounds(g.points)
          patchRaw(g.id, {
            points: [...g.points],
            pressures: [...g.pressures],
            w: b.w,
            h: b.h,
          } as Partial<ShapeElement>)
          return
        }

        case 'linear': {
          const el = s.elementById(g.id) as ShapeElement | undefined
          if (!el) return
          let end = world
          if (e.shiftKey && el.arrowType !== 'elbow') {
            // 15° increments while shift is held. Elbow routes are already
            // axis-locked, so the constraint would only fight the router.
            const dx = world.x - g.origin.x
            const dy = world.y - g.origin.y
            const step = Math.PI / 12
            const snapped = Math.round(Math.atan2(dy, dx) / step) * step
            const len = Math.hypot(dx, dy)
            end = { x: g.origin.x + Math.cos(snapped) * len, y: g.origin.y + Math.sin(snapped) * len }
          }
          const bindTo = findBindable(s.elements, world, g.id, s.camera.zoom)
          s.setBindingCandidate(bindTo?.id ?? null)
          writeLinearRouted(
            g.id,
            [
              [g.origin.x, g.origin.y],
              [end.x, end.y],
            ],
            { endBinding: bindTo && el.kind === 'arrow' ? makeBinding(bindTo.id) : null },
          )
          return
        }

        case 'point': {
          const el = s.elementById(g.id) as ShapeElement | undefined
          if (!el) return
          if (!g.moved) {
            const far =
              Math.hypot(world.x - g.origin.x, world.y - g.origin.y) > DRAG_THRESHOLD / s.camera.zoom
            if (!far) return
            g.moved = true
          }

          const elbow = el.arrowType === 'elbow'
          const pts = g.start.map<Vec2>(([x, y]) => [x, y])

          if (g.kind === 'mid') {
            if (elbow) {
              // Slide the whole segment sideways; the run stays square.
              const a = pts[g.index]
              const b = pts[g.index + 1]
              if (Math.abs(a[1] - b[1]) < 0.5) {
                a[1] = world.y
                b[1] = world.y
              } else {
                a[0] = world.x
                b[0] = world.x
              }
              writeLinear(g.id, pts, { elbowManual: true })
              setElements(refreshBindings)
              return
            }
            // First drag off a midpoint turns it into a real bend.
            pts.splice(g.index + 1, 0, [world.x, world.y])
            g.start = pts.map<Vec2>(([x, y]) => [x, y])
            g.kind = 'vertex'
            g.index += 1
          }

          const last = pts.length - 1
          const atStart = g.index === 0
          const atEnd = g.index === last

          if (atStart || atEnd) {
            const bindTo =
              el.kind === 'arrow' ? findBindable(s.elements, world, g.id, s.camera.zoom) : null
            s.setBindingCandidate(bindTo?.id ?? null)
            const binding = bindTo ? makeBinding(bindTo.id) : null
            pts[g.index] = [world.x, world.y]
            // An elbow re-forms from its two ends, so hand it just those.
            const next: Vec2[] = elbow ? [pts[0], pts[last]] : pts
            writeLinearRouted(g.id, next, {
              ...(atStart ? { startBinding: binding } : { endBinding: binding }),
              elbowManual: false,
            })
            return
          }

          pts[g.index] = [world.x, world.y]
          writeLinear(g.id, pts)
          // The neighbouring bend moved, so any bound end needs re-trimming.
          setElements(refreshBindings)
          return
        }

        case 'create': {
          const el = s.elementById(g.id)
          if (!el) return
          const square = e.shiftKey
          let w = world.x - g.origin.x
          let h = world.y - g.origin.y
          if (square) {
            const m = Math.max(Math.abs(w), Math.abs(h))
            w = Math.sign(w || 1) * m
            h = Math.sign(h || 1) * m
          }
          patchRaw(g.id, {
            x: Math.min(g.origin.x, g.origin.x + w),
            y: Math.min(g.origin.y, g.origin.y + h),
            w: Math.abs(w),
            h: Math.abs(h),
          })
          return
        }

        case 'erase': {
          eraseAt(world, s.camera.zoom, erasingRef.current)
          return
        }
      }
    },
    [toScreenPoint],
  )

  /* ------------------------------- pointer up ------------------------------ */

  const onPointerUp = useCallback(
    (e: PointerEvent) => {
      const g = gesture.current
      const s = useStore.getState()
      const t = useTransient.getState()
      surfaceRef.current?.releasePointerCapture?.(e.pointerId)
      gesture.current = { type: 'none' }
      t.setMarquee(null)
      t.setSnap([], [])
      t.setDragging(false)
      s.setBindingCandidate(null)

      switch (g.type) {
        case 'draw': {
          // Re-origin the stroke so x/y is its true top-left.
          const el = s.elementById(g.id) as ShapeElement | undefined
          if (!el?.points?.length) break
          if (el.points.length < 2 && el.w < 2 && el.h < 2) {
            setElements((els) => els.filter((x) => x.id !== g.id))
            break
          }
          const b = pointsBounds(el.points)
          patchRaw(g.id, {
            x: el.x + b.x,
            y: el.y + b.y,
            w: b.w,
            h: b.h,
            points: el.points.map<Vec2>(([px, py]) => [px - b.x, py - b.y]),
          } as Partial<ShapeElement>)
          if (!s.toolLocked) s.setTool('select')
          break
        }

        case 'linear': {
          const el = s.elementById(g.id) as ShapeElement | undefined
          if (!el) break
          const world = toWorld(e)
          // Judge by how far the pointer travelled: a routed elbow can be large
          // even when the gesture was really just a click.
          if (Math.hypot(world.x - g.origin.x, world.y - g.origin.y) < 4) {
            setElements((els) => els.filter((x) => x.id !== g.id))
            s.setSelection([])
          } else {
            setElements((els) => rerouteArrows(els, [g.id]))
          }
          if (!s.toolLocked) s.setTool('select')
          break
        }

        case 'point': {
          if (!g.moved) {
            // Nothing actually moved, so drop the history entry we opened.
            useStore.setState((state) => ({ past: state.past.slice(0, -1) }))
          } else {
            setElements(refreshBindings)
          }
          break
        }

        case 'create': {
          const el = s.elementById(g.id)
          if (!el) break
          if (el.w < 4 && el.h < 4) {
            // A click, not a drag: drop a sensibly sized default.
            const min = minSize(el)
            const w = el.family === 'block' ? 320 : Math.max(min.w * 12, 140)
            const h = el.family === 'block' ? 240 : Math.max(min.h * 10, 110)
            patchRaw(g.id, { x: el.x - w / 2, y: el.y - h / 2, w, h })
          }
          if (!s.toolLocked) s.setTool('select')
          break
        }

        case 'erase': {
          const ids = [...erasingRef.current]
          erasingRef.current = new Set()
          t.setErasing([])
          if (ids.length) s.deleteElements(ids)
          break
        }

        case 'move': {
          if (!g.moved) {
            // A plain click inside an existing multi-selection narrows it down.
            const world = toWorld(e)
            const hit = pickElement(s.elements, world, s.camera.zoom)
            if (hit && !e.shiftKey && s.selection.length > 1 && !hit.groupId) {
              s.setSelection([hit.id])
            }
            // Nothing actually moved, so drop the history entry we opened.
            useStore.setState((state) => ({ past: state.past.slice(0, -1) }))
          }
          break
        }
      }

      setCursor(useTransient.getState().spacePan ? 'grab' : 'default')
    },
    [surfaceRef, toWorld],
  )

  /* --------------------------------- wiring -------------------------------- */

  useEffect(() => {
    const node = surfaceRef.current
    if (!node) return

    const down = (e: PointerEvent) => onPointerDown(e)
    const move = (e: PointerEvent) => onPointerMove(e)
    const up = (e: PointerEvent) => onPointerUp(e)
    const leave = () => {
      publishCursor(null)
      useTransient.getState().setPointer(null)
    }

    node.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    node.addEventListener('pointerleave', leave)

    return () => {
      node.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      node.removeEventListener('pointerleave', leave)
    }
  }, [surfaceRef, onPointerDown, onPointerMove, onPointerUp])

  /* ----------------------------- double click ----------------------------- */

  useEffect(() => {
    const node = surfaceRef.current
    if (!node) return

    const dbl = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('[data-interactive]')) return
      const s = useStore.getState()
      if (!s.canEdit()) return
      const world = toWorld(e)
      const hit = pickElement(s.elements, world, s.camera.zoom)

      if (!hit) {
        const el = makeText(world.x - 4, world.y - 16, s.me.id)
        s.addElements([el], { label: 'Add text' })
        s.setEditing(el.id)
        return
      }

      if (hit.family === 'block' && (hit.kind === 'sticky' || hit.kind === 'text')) {
        s.setSelection([hit.id])
        s.setEditing(hit.id)
        return
      }
      if (hit.family === 'block' && hit.kind === 'chart') {
        // A chart holds data, not text — double-clicking opens the panel that
        // edits it rather than dropping a caret into the drawing.
        s.setSelection([hit.id])
        if (s.rightPanel !== 'none') s.setRightPanel(s.rightPanel)
        if (!s.showStylePanel) s.setStylePanel(true)
        return
      }
      if (hit.family === 'block' && hit.kind === 'table') {
        // A table is edited in place, cell by cell. The click that opened it
        // is handed over so the caret lands in the cell it actually hit.
        s.setSelection([hit.id])
        rememberTableClick(hit.id, e.clientX, e.clientY)
        s.setEditing(hit.id)
        return
      }
      if (hit.family === 'block' && hit.kind === 'emoji') {
        // There is nothing to type into a glyph, so reopen the picker on it.
        s.setSelection([hit.id])
        window.dispatchEvent(new CustomEvent('colab:open-emoji', { detail: { replace: hit.id } }))
        return
      }
      if (hit.family === 'block' && hit.kind === 'frame') {
        s.setSelection([hit.id])
        s.setEditing(hit.id)
        return
      }
      if (hit.family === 'shape' && hit.kind !== 'draw') {
        // Double-clicking geometry adds a label to it, Excalidraw-style.
        s.setSelection([hit.id])
        s.setEditing(hit.id)
        return
      }
      // Anything else: step inside its group.
      if (hit.groupId) s.setSelection([hit.id])
    }

    node.addEventListener('dblclick', dbl)
    return () => node.removeEventListener('dblclick', dbl)
  }, [surfaceRef, toWorld])

  return cursor
}

/* -------------------------------- helpers -------------------------------- */

function pressureOf(e: PointerEvent, speed: number): number {
  if (e.pointerType === 'pen' && e.pressure > 0) return e.pressure
  // Mice report no pressure, so infer it: quick strokes thin out.
  return Math.max(0.32, Math.min(1, 1 - speed / 46))
}

function unionOf(
  elements: CanvasElement[],
  ids: string[],
  start: Map<string, Point>,
  dx: number,
  dy: number,
): Box | null {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const el of elements) {
    const from = start.get(el.id)
    if (!from) continue
    const b = rotatedBounds({ ...el, x: from.x + dx, y: from.y + dy } as CanvasElement)
    x0 = Math.min(x0, b.x)
    y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, b.x + b.w)
    y1 = Math.max(y1, b.y + b.h)
  }
  if (!Number.isFinite(x0)) return null
  void ids
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

function eraseAt(world: Point, zoom: number, bucket: Set<string>) {
  const s = useStore.getState()
  for (let i = s.elements.length - 1; i >= 0; i--) {
    const el = s.elements[i]
    if (el.locked || bucket.has(el.id)) continue
    if (elementHit(el, world, zoom)) {
      bucket.add(el.id)
      useTransient.getState().setErasing([...bucket])
    }
  }
}

function updateHoverCursor(
  world: Point,
  screen: Point,
  s: ReturnType<typeof useStore.getState>,
  setCursor: (c: string) => void,
) {
  const t = useTransient.getState()
  if (t.spacePan || s.tool === 'hand') return setCursor('grab')
  if (s.tool === 'draw') return setCursor('crosshair')
  if (s.tool === 'eraser') return setCursor('cell')
  if (s.tool === 'comment') return setCursor('crosshair')
  if (s.tool !== 'select') return setCursor('crosshair')

  const single = s.selection.length === 1 ? s.elementById(s.selection[0]) : undefined
  const connector = isConnectorElement(single) && !single.locked ? single : null

  if (connector) {
    const grip = pickLinearHandle(
      linearHandles(connector, s.camera.zoom),
      screen,
      (p) => worldToScreen(p, s.camera),
    )
    if (grip) {
      if (grip.kind === 'vertex') return setCursor('grab')
      const pts = absolutePoints(connector)
      const horizontal = Math.abs(pts[grip.index][1] - pts[grip.index + 1][1]) < 0.5
      return setCursor(connector.arrowType === 'elbow' ? (horizontal ? 'ns-resize' : 'ew-resize') : 'grab')
    }
  }

  const box = connector ? null : selectionBox(s.elements, s.selection)
  if (box) {
    const handles = handlePositions(box, s.selection.length === 1 ? (single?.angle ?? 0) : 0, (p) => ({
      x: (p.x - s.camera.x) * s.camera.zoom,
      y: (p.y - s.camera.y) * s.camera.zoom,
    }))
    const handle = pickHandle(handles, screen)
    if (handle) return setCursor(HANDLE_CURSORS[handle])
  }

  const hit = pickElement(s.elements, world, s.camera.zoom)
  if (hit?.id !== s.hoveredId) s.setHovered(hit?.id ?? null)
  setCursor(hit ? 'move' : 'default')
}
