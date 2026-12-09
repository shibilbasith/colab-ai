import { memo } from 'react'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import type { BlockElement, CanvasElement, Peer, ShapeElement } from '../types'
import {
  ChartBlock,
  EmojiBlock,
  FrameBlock,
  ImageBlock,
  InsightBlock,
  KpiCard,
  RevenueCard,
  StickyNote,
  TextBlock,
} from './blocks'
import { TableBlock } from './TableBlock'
import { BlockEditor } from './BlockEditor'

/**
 * World-space DOM layer. One CSS transform carries the whole camera, so blocks
 * stay crisp at any zoom and the browser handles compositing.
 */
export function BlockLayer() {
  const elements = useStore((s) => s.elements)
  const camera = useStore((s) => s.camera)
  const viewport = useStore((s) => s.viewport)
  const editingId = useStore((s) => s.editingId)
  const peers = useStore((s) => s.peers)
  const erasing = useTransient((s) => s.erasing)

  // Cull generously — a partially visible card must not pop in at the edge.
  const pad = 400 / camera.zoom
  const view = {
    x0: camera.x - pad,
    y0: camera.y - pad,
    x1: camera.x + viewport.w / camera.zoom + pad,
    y1: camera.y + viewport.h / camera.zoom + pad,
  }

  const peerSelection = new Map<string, Peer>()
  for (const peer of Object.values(peers)) {
    for (const id of peer.selection) peerSelection.set(id, peer)
  }

  const erasingSet = new Set(erasing)

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ contain: 'strict' }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          transformOrigin: '0 0',
          transform: `translate(${-camera.x * camera.zoom}px, ${-camera.y * camera.zoom}px) scale(${camera.zoom})`,
          willChange: 'transform',
        }}
      >
        {elements.map((el) => {
          if (el.x + el.w < view.x0 || el.x > view.x1 || el.y + el.h < view.y0 || el.y > view.y1) return null
          if (el.family === 'shape') {
            // Shapes paint on the canvas; only their label editor lives here.
            return editingId === el.id ? <ShapeLabelEditor key={el.id} el={el} /> : null
          }
          return (
            <BlockFrame
              key={el.id}
              el={el}
              editing={editingId === el.id}
              erasing={erasingSet.has(el.id)}
              peer={peerSelection.get(el.id) ?? null}
            />
          )
        })}
      </div>
    </div>
  )
}

const BlockFrame = memo(function BlockFrame({
  el,
  editing,
  erasing,
  peer,
}: {
  el: BlockElement
  editing: boolean
  erasing: boolean
  peer: Peer | null
}) {
  return (
    <div
      className={`absolute rise ${erasing ? 'erasing' : ''}`}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        opacity: el.opacity,
        transform: el.angle ? `rotate(${el.angle}rad)` : undefined,
        transformOrigin: 'center',
        // Inert by default so the geometric picker owns z-order; the block
        // being edited takes events back so the caret can be placed by hand.
        pointerEvents: editing ? 'auto' : 'none',
      }}
    >
      {peer && (
        <div
          className="pointer-events-none absolute -inset-[3px] rounded-[16px] border-2"
          style={{ borderColor: peer.color, opacity: 0.75 }}
        >
          {/* Right-aligned so it never sits on a frame's own left-aligned name. */}
          <span
            className="absolute -top-[19px] right-0 rounded-t-[5px] rounded-bl-[5px] px-1.5 py-[1px] text-[10px] font-semibold whitespace-nowrap text-white"
            style={{ background: peer.color }}
          >
            {peer.name}
          </span>
        </div>
      )}
      <BlockBody el={el} editing={editing} />
    </div>
  )
})

/** Exported so the image export can render the same blocks off-screen. */
export function BlockBody({ el, editing }: { el: BlockElement; editing: boolean }) {
  switch (el.kind) {
    case 'sticky':
      return <StickyNote el={el} editing={editing} />
    case 'text':
      return <TextBlock el={el} editing={editing} />
    case 'kpi':
      return <KpiCard el={el} />
    case 'revenue':
      return <RevenueCard el={el} />
    case 'chart':
      return <ChartBlock el={el} />
    case 'table':
      return <TableBlock el={el} editing={editing} />
    case 'insight':
      return <InsightBlock el={el} />
    case 'image':
      return <ImageBlock el={el} />
    case 'emoji':
      return <EmojiBlock el={el} />
    case 'frame':
      return <FrameBlock el={el} editing={editing} />
  }
}

/** Centre-aligned label editor for geometry drawn on the canvas layer. */
function ShapeLabelEditor({ el }: { el: CanvasElement }) {
  const update = useStore((s) => s.updateElement)
  const shape = el as ShapeElement

  return (
    <div
      className="absolute grid place-items-center px-3"
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        transform: el.angle ? `rotate(${el.angle}rad)` : undefined,
        transformOrigin: 'center',
        pointerEvents: 'auto',
      }}
    >
      <BlockEditor
        value={shape.label ?? ''}
        onChange={(label) => update(el.id, { label } as Partial<ShapeElement>)}
        historyLabel="Label shape"
        placeholder="Label"
        className="text-center"
        style={{ fontSize: 16, fontWeight: 500, color: shape.stroke, textAlign: 'center' }}
      />
    </div>
  )
}
