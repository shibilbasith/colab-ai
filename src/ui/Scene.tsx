import { useEffect, useRef } from 'react'
import { BlockLayer } from '../blocks/BlockLayer'
import { AiSkeletonLayer } from './AiSkeleton'
import { GridBackground } from '../canvas/GridBackground'
import { ShapeCanvas } from '../canvas/ShapeCanvas'
import { pickElement } from '../interaction/geometry'
import { isTypingTarget } from '../interaction/useKeyboard'
import { useCanvasPointer } from '../interaction/usePointer'
import { useWheel } from '../interaction/useWheel'
import { screenToWorld } from '../lib/math'
import { expandGroups, useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { Cursors } from './Cursors'
import { EmojiGhost } from './EmojiGhost'
import { CommentPins } from './CommentPins'
import { VoteLayer } from './VoteLayer'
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
      onContextMenu={(e) => {
        // Text being edited keeps the browser's own menu: spelling, paste.
        if (isTypingTarget(e.target)) return
        e.preventDefault()
        if ((e.target as HTMLElement).closest('[data-interactive]')) return
        openContextMenu(e, surfaceRef.current)
      }}
    >
      <GridBackground />
      <ShapeCanvas layer="below" />
      <BlockLayer />
      {/* Marks made after the cards belong on top of them. */}
      <ShapeCanvas layer="above" />
      <AiSkeletonLayer />
      <SelectionOverlay />
      <CommentPins />
      <VoteLayer />
      <Cursors />
      <EmojiGhost />
    </div>
  )
}

/**
 * Right-click acts on what is under the pointer: something already selected
 * keeps the selection, something else becomes the selection, and empty
 * board clears it so the menu offers the board.
 */
function openContextMenu(e: React.MouseEvent, surface: HTMLDivElement | null) {
  const s = useStore.getState()
  const rect = surface?.getBoundingClientRect()
  const world = screenToWorld(
    { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) },
    s.camera,
  )

  if (s.tool !== 'select') s.setTool('select')
  if (s.editingId) s.setEditing(null)
  const hit = pickElement(s.elements, world, s.camera.zoom)
  if (!hit) s.clearSelection()
  else if (!s.selection.includes(hit.id)) s.setSelection(expandGroups(s.elements, [hit.id]))

  useTransient.getState().setContextMenu({ screen: { x: e.clientX, y: e.clientY }, world })
}
