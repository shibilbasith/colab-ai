import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { CANVAS_TOKENS, type Resolved } from '../lib/theme'
import { drawShape } from './render'
import type { CanvasElement } from '../types'

/**
 * The ink layer, rendered twice so z-order survives the DOM/canvas split.
 *
 * Blocks are DOM and always paint above a canvas, so a single ink layer would
 * bury every annotation drawn on top of a chart. Splitting at the last block
 * in z-order gives the two cases people actually create: geometry drawn before
 * the cards sits behind them, and marks drawn afterwards sit on top.
 */
export function ShapeCanvas({ layer }: { layer: 'below' | 'above' }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const frame = useRef(0)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const paint = () => {
      frame.current = 0
      const { elements, camera, viewport, bindingCandidate, selection, resolvedTheme } =
        useStore.getState()
      const { erasing } = useTransient.getState()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)

      if (canvas.width !== viewport.w * dpr || canvas.height !== viewport.h * dpr) {
        canvas.width = viewport.w * dpr
        canvas.height = viewport.h * dpr
        canvas.style.width = `${viewport.w}px`
        canvas.style.height = `${viewport.h}px`
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, viewport.w, viewport.h)
      ctx.save()
      ctx.scale(camera.zoom, camera.zoom)
      ctx.translate(-camera.x, -camera.y)

      // Cull to the visible world rect, generously padded for wide strokes.
      const pad = 200 / camera.zoom
      const view = {
        x0: camera.x - pad,
        y0: camera.y - pad,
        x1: camera.x + viewport.w / camera.zoom + pad,
        y1: camera.y + viewport.h / camera.zoom + pad,
      }

      const erasingSet = new Set(erasing)

      let lastBlock = -1
      for (let i = elements.length - 1; i >= 0; i--) {
        if (elements[i].family === 'block') {
          lastBlock = i
          break
        }
      }

      for (let i = 0; i < elements.length; i++) {
        const el = elements[i]
        if (el.family !== 'shape') continue
        if (layer === 'below' ? i > lastBlock : i < lastBlock) continue
        if (el.x + el.w < view.x0 || el.x > view.x1 || el.y + el.h < view.y0 || el.y > view.y1) continue
        if (erasingSet.has(el.id)) {
          ctx.save()
          ctx.globalAlpha = 0.22
          drawShape(ctx, el, camera, resolvedTheme)
          ctx.restore()
          continue
        }
        drawShape(ctx, el, camera, resolvedTheme)
      }

      if (bindingCandidate && layer === 'above') {
        drawBindingHalo(ctx, elements, bindingCandidate, camera.zoom, resolvedTheme)
      }
      void selection
      ctx.restore()
    }

    const schedule = () => {
      if (frame.current) return
      frame.current = requestAnimationFrame(paint)
    }

    paint()
    const unsubDoc = useStore.subscribe(schedule)
    const unsubTransient = useTransient.subscribe(schedule)

    return () => {
      unsubDoc()
      unsubTransient()
      cancelAnimationFrame(frame.current)
    }
  }, [layer])

  return <canvas ref={ref} className="pointer-events-none absolute inset-0" />
}

/** Highlight the element an in-flight arrow would bind to. */
function drawBindingHalo(
  ctx: CanvasRenderingContext2D,
  elements: CanvasElement[],
  id: string,
  zoom: number,
  theme: Resolved,
) {
  const el = elements.find((e) => e.id === id)
  if (!el) return
  const pad = 6
  ctx.save()
  ctx.strokeStyle = CANVAS_TOKENS[theme].brand
  ctx.lineWidth = 1.5 / zoom
  ctx.setLineDash([6 / zoom, 4 / zoom])
  ctx.beginPath()
  ctx.roundRect(el.x - pad, el.y - pad, el.w + pad * 2, el.h + pad * 2, 10 / zoom)
  ctx.stroke()
  ctx.restore()
}
