/* ------------------------------------------------------------------ *
 * Presenting: the board's frames, one at a time, with the chrome away.
 *
 * Frames are the slides, in reading order — rows top to bottom, each row
 * left to right — so the deck is simply the board as it is laid out. A
 * board with no frames presents as one slide: the whole thing.
 *
 * The camera is written straight to the store, like following does, so
 * anyone following the presenter goes where they go. "Bring everyone" is
 * the same summon the avatar menu sends.
 * ------------------------------------------------------------------ */

import { useEffect, useMemo, useRef } from 'react'
import { create } from 'zustand'
import { rotatedBounds, unionBox, type Box } from '../lib/math'
import { summonEveryone } from '../state/collab'
import { useDoc, type DocView } from '../state/doc'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import type { CanvasElement, FrameElement } from '../types'
import { cameraFor } from './Follow'
import { IconChevronLeft, IconChevronRight, IconClose, IconUsers } from './Icons'

interface PresentState {
  /** The slide on screen, or null when not presenting. */
  index: number | null
  /** The view to put back when the show ends. */
  returnTo: DocView | null
  start: () => void
  go: (index: number) => void
  stop: () => void
}

export const usePresent = create<PresentState>()((set, get) => ({
  index: null,
  returnTo: null,
  start: () => {
    const doc = useDoc.getState()
    const returnTo = doc.view
    // There is nothing to present in the document pane.
    if (doc.view !== 'canvas') doc.setView('canvas')
    const s = useStore.getState()
    s.clearSelection()
    s.setFollowing(null)
    useTransient.getState().setAiOpen(false)
    useTransient.getState().setContextMenu(null)
    set({ index: 0, returnTo })
    // Full screen is a nicety; a browser that refuses it still presents.
    void document.documentElement.requestFullscreen?.().catch(() => {})
  },
  go: (index) => set({ index }),
  stop: () => {
    const { returnTo } = get()
    set({ index: null, returnTo: null })
    if (returnTo && returnTo !== 'canvas') useDoc.getState().setView(returnTo)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  },
}))

interface Slide {
  id: string
  name: string
  box: Box
}

/** Frames in reading order: rows by vertical overlap, then left to right. */
export function slidesOf(elements: CanvasElement[]): Slide[] {
  const frames = elements.filter((e): e is FrameElement => e.family === 'block' && e.kind === 'frame')
  if (!frames.length) {
    const box = unionBox(elements.map(rotatedBounds))
    return box ? [{ id: 'board', name: 'The whole board', box }] : []
  }

  const sorted = [...frames].sort((a, b) => a.y - b.y)
  const rows: FrameElement[][] = []
  for (const f of sorted) {
    const row = rows[rows.length - 1]
    // Same row when it starts above the middle of the row's first frame.
    if (row && f.y < row[0].y + row[0].h / 2) row.push(f)
    else rows.push([f])
  }
  return rows
    .flatMap((row) => row.sort((a, b) => a.x - b.x))
    .map((f, i) => ({ id: f.id, name: f.name || `Frame ${i + 1}`, box: rotatedBounds(f) }))
}

const EASE_MS = 480
const PAD = 0.06

/** Glide the camera to a box. Instant for anyone who asked for less motion. */
function flyTo(box: Box, raf: { current: number }) {
  const { viewport, camera } = useStore.getState()
  const padX = box.w * PAD
  const padY = box.h * PAD
  const target = cameraFor(
    { x: box.x - padX, y: box.y - padY, w: box.w + padX * 2, h: box.h + padY * 2 },
    viewport.w,
    viewport.h,
  )
  cancelAnimationFrame(raf.current)
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    useStore.setState({ camera: target })
    return
  }
  const from = camera
  const t0 = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / EASE_MS)
    const k = 1 - (1 - t) ** 3
    // Interpolate zoom in log space so the move feels even at every scale.
    const zoom = Math.exp(Math.log(from.zoom) + (Math.log(target.zoom) - Math.log(from.zoom)) * k)
    // Keep the centre on a straight line between the two framings.
    const cx0 = from.x + viewport.w / 2 / from.zoom
    const cy0 = from.y + viewport.h / 2 / from.zoom
    const cx1 = target.x + viewport.w / 2 / target.zoom
    const cy1 = target.y + viewport.h / 2 / target.zoom
    const cx = cx0 + (cx1 - cx0) * k
    const cy = cy0 + (cy1 - cy0) * k
    useStore.setState({ camera: { x: cx - viewport.w / 2 / zoom, y: cy - viewport.h / 2 / zoom, zoom } })
    if (t < 1) raf.current = requestAnimationFrame(step)
  }
  raf.current = requestAnimationFrame(step)
}

/** The show itself: a click-catching layer, the keys, and the control strip. */
export function PresentOverlay() {
  const index = usePresent((s) => s.index)
  const go = usePresent((s) => s.go)
  const stop = usePresent((s) => s.stop)
  const elements = useStore((s) => s.elements)
  const viewport = useStore((s) => s.viewport)
  const canEdit = useStore((s) => s.canEdit())
  const others = useStore((s) => Object.keys(s.peers).length)
  const slides = useMemo(() => slidesOf(elements), [elements])
  const raf = useRef(0)

  const count = slides.length
  const at = index === null ? null : Math.min(index, Math.max(0, count - 1))
  const slide = at === null ? null : slides[at]

  // Re-frame on a new slide, or when the window changes size under it.
  const boxKey = slide ? `${slide.box.x},${slide.box.y},${slide.box.w},${slide.box.h}` : ''
  useEffect(() => {
    if (slide) flyTo(slide.box, raf)
  }, [slide?.id, boxKey, viewport.w, viewport.h])

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  // Leaving full screen with the browser's own Escape ends the show too.
  useEffect(() => {
    if (at === null) return
    let wasFull = !!document.fullscreenElement
    const onChange = () => {
      if (wasFull && !document.fullscreenElement) stop()
      wasFull = !!document.fullscreenElement
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [at, stop])

  useEffect(() => {
    if (at === null) return
    const onKey = (e: KeyboardEvent) => {
      const next = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)
      const prev = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)
      if (!next && !prev && !['Escape', 'Home', 'End'].includes(e.key)) return
      // Captured ahead of the canvas shortcuts: in a show, these keys are the
      // clicker's, and nothing on the board should move.
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Escape') stop()
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(count - 1)
      else go(Math.max(0, Math.min(count - 1, at + (next ? 1 : -1))))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [at, count, go, stop])

  if (at === null) return null

  return (
    <>
      {/* Clicks advance, as a clicker would; the left third steps back. */}
      <div
        className="absolute inset-0 z-[45] cursor-pointer"
        data-interactive
        onPointerDown={(e) => {
          e.stopPropagation()
          const rect = e.currentTarget.getBoundingClientRect()
          const back = e.clientX - rect.left < rect.width / 3
          go(Math.max(0, Math.min(count - 1, at + (back ? -1 : 1))))
        }}
        onWheel={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div
        className="present-bar island pointer-events-auto absolute bottom-4 left-1/2 z-[46] flex -translate-x-1/2 items-center gap-1 p-1.5"
        data-interactive
        role="toolbar"
        aria-label="Presentation"
      >
        <button className="tool-btn" title="Previous — ←" disabled={at === 0} onClick={() => go(at - 1)}>
          <IconChevronLeft size={18} />
        </button>
        <span
          className="min-w-[120px] max-w-[260px] truncate px-2 text-center text-[12.5px] font-semibold text-[var(--color-ink-900)]"
          aria-live="polite"
        >
          <span className="tabular-nums text-[var(--color-ink-400)]">
            {count ? at + 1 : 0} / {count}
          </span>{' '}
          {slide?.name ?? 'Nothing to show yet'}
        </span>
        <button className="tool-btn" title="Next — → or Space" disabled={at >= count - 1} onClick={() => go(at + 1)}>
          <IconChevronRight size={18} />
        </button>
        {canEdit && others > 0 && (
          <>
            <span className="mx-1 h-6 w-px bg-[var(--color-line)]" />
            <button
              className="tool-btn !w-auto gap-1.5 px-2.5 text-[12px] font-semibold"
              style={{ display: 'flex' }}
              title="Everyone on the board follows your slides"
              onClick={() => {
                if (summonEveryone()) useTransient.getState().setNotice('Everyone is following your slides.')
              }}
            >
              <IconUsers size={16} /> Bring everyone
            </button>
          </>
        )}
        <span className="mx-1 h-6 w-px bg-[var(--color-line)]" />
        <button className="tool-btn" title="End the presentation — Esc" onClick={stop}>
          <IconClose size={17} />
        </button>
      </div>
    </>
  )
}
