import { useEffect, useRef } from 'react'
import { BlockLayer } from '../blocks/BlockLayer'
import { GridBackground } from '../canvas/GridBackground'
import { ShapeCanvas } from '../canvas/ShapeCanvas'
import { useCanvasPointer } from '../interaction/usePointer'
import { useWheel } from '../interaction/useWheel'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { Cursors } from './Cursors'
import { CommentPins } from './CommentPins'
import { SelectionOverlay } from './SelectionOverlay'

/**
 * The canvas surface. Layer order matters: grid, ink, blocks, chrome. Only
 * this element listens for pointer input; everything above it is inert unless
 * it explicitly opts back in.
 */
export function Scene() {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const cursor = useCanvasPointer(surfaceRef)
  const setViewport = useStore((s) => s.setViewport)
  const spacePan = useTransient((s) => s.spacePan)
  const tool = useStore((s) => s.tool)

  useWheel(surfaceRef)

  useEffect(() => {
    const node = surfaceRef.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      setViewport(entry.contentRect.width, entry.contentRect.height)
    })
    observer.observe(node)
    setViewport(node.clientWidth, node.clientHeight)
    return () => observer.disconnect()
  }, [setViewport])

  const effectiveCursor = spacePan ? 'grab' : cursor

  return (
    <div
      ref={surfaceRef}
      className="absolute inset-0 touch-none overflow-hidden select-none"
      style={{ cursor: effectiveCursor }}
      data-tool={tool}
      onContextMenu={(e) => e.preventDefault()}
    >
      <GridBackground />
      <ShapeCanvas layer="below" />
      <BlockLayer />
      {/* Marks made after the cards belong on top of them. */}
      <ShapeCanvas layer="above" />
      <SelectionOverlay />
      <CommentPins />
      <Cursors />
    </div>
  )
}
