import {
  handlePositions,
  isConnectorElement,
  linearHandles,
  selectionBox,
  type Handle,
} from '../interaction/geometry'
import { boxCenter, rotate, rotatedBounds, worldToScreen } from '../lib/math'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { CANVAS_TOKENS } from '../lib/theme'
import type { Point, ShapeElement } from '../types'

const HANDLE_ORDER: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

/**
 * Selection chrome, drawn in screen space so handles stay a constant 8px no
 * matter the zoom. Pointer-inert — the pointer machine hit-tests handle
 * positions geometrically, which keeps picking and painting in lockstep.
 */
export function SelectionOverlay() {
  const elements = useStore((s) => s.elements)
  const selection = useStore((s) => s.selection)
  const camera = useStore((s) => s.camera)
  const editingId = useStore((s) => s.editingId)
  const canEdit = useStore((s) => s.canEdit())
  const marquee = useTransient((s) => s.marquee)
  const snapV = useTransient((s) => s.snapV)
  const snapH = useTransient((s) => s.snapH)
  const theme = useStore((s) => s.resolvedTheme)
  const tokens = CANVAS_TOKENS[theme]
  const BRAND = tokens.brand
  const surface = theme === 'dark' ? '#1b1d23' : '#ffffff'

  const toScreen = (p: Point) => worldToScreen(p, camera)
  const box = selectionBox(elements, selection)
  const single = selection.length === 1 ? elements.find((e) => e.id === selection[0]) : undefined
  const angle = single?.angle ?? 0
  // A lone connector is edited by its points, so it trades the resize frame for
  // a grip on every bend.
  const connector = canEdit && !editingId && isConnectorElement(single) ? single : null
  const showHandles = canEdit && box && !editingId && selection.length > 0 && !connector

  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      {/* Alignment guides while a snap is engaged. */}
      {snapV.map((x) => {
        const sx = toScreen({ x, y: 0 }).x
        return <line key={`v${x}`} x1={sx} x2={sx} y1={0} y2="100%" stroke={tokens.snapGuide} strokeWidth={1} strokeDasharray="4 4" />
      })}
      {snapH.map((y) => {
        const sy = toScreen({ x: 0, y }).y
        return <line key={`h${y}`} x1={0} x2="100%" y1={sy} y2={sy} stroke={tokens.snapGuide} strokeWidth={1} strokeDasharray="4 4" />
      })}

      {/* Per-element outlines, so a multi-selection shows what is inside it. */}
      {selection.length > 1 &&
        selection.map((id) => {
          const el = elements.find((e) => e.id === id)
          if (!el) return null
          const b = rotatedBounds(el)
          const tl = toScreen({ x: b.x, y: b.y })
          return (
            <rect
              key={id}
              x={tl.x}
              y={tl.y}
              width={b.w * camera.zoom}
              height={b.h * camera.zoom}
              fill="none"
              stroke={BRAND}
              strokeWidth={1}
              strokeOpacity={0.45}
              rx={3}
            />
          )
        })}

      {box && !connector && (
        <SelectionFrame box={box} angle={angle} toScreen={toScreen} zoom={camera.zoom} brand={BRAND} />
      )}

      {connector && (
        <LinearGrips
          el={connector}
          zoom={camera.zoom}
          toScreen={toScreen}
          brand={BRAND}
          surface={surface}
        />
      )}

      {showHandles && box && (
        <Handles box={box} angle={angle} toScreen={toScreen} brand={BRAND} surface={surface} />
      )}

      {marquee && (
        <rect
          x={toScreen({ x: marquee.x, y: marquee.y }).x}
          y={toScreen({ x: marquee.x, y: marquee.y }).y}
          width={marquee.w * camera.zoom}
          height={marquee.h * camera.zoom}
          fill={`${BRAND}14`}
          stroke={BRAND}
          strokeWidth={1}
          rx={2}
        />
      )}
    </svg>
  )
}

/**
 * Point grips for a selected arrow: a dot on every vertex, a smaller one
 * halfway along each segment. On a sharp or curved arrow the midpoints add a
 * bend; on an elbow they slide the segment and the bends themselves are
 * derived, so those show hollow to say "not yours to drag".
 */
function LinearGrips({
  el,
  zoom,
  toScreen,
  brand,
  surface,
}: {
  el: ShapeElement
  zoom: number
  toScreen: (p: Point) => Point
  brand: string
  surface: string
}) {
  return (
    <g>
      {linearHandles(el, zoom).map((h) => {
        const p = toScreen(h.world)
        const vertex = h.kind === 'vertex'
        return (
          <circle
            key={`${h.kind}-${h.index}`}
            cx={p.x}
            cy={p.y}
            r={vertex ? 4.5 : 3.5}
            fill={vertex && !h.fixed ? brand : surface}
            fillOpacity={vertex && !h.fixed ? 0.45 : 1}
            stroke={brand}
            strokeWidth={1.5}
          />
        )
      })}
    </g>
  )
}

function SelectionFrame({
  box,
  angle,
  toScreen,
  zoom,
  brand,
}: {
  box: { x: number; y: number; w: number; h: number }
  angle: number
  toScreen: (p: Point) => Point
  zoom: number
  brand: string
}) {
  const c = boxCenter(box)
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
  ]
    .map((p) => toScreen(rotate(p, c, angle)))
    .map((p) => `${p.x},${p.y}`)
    .join(' ')

  void zoom
  return <polygon points={corners} fill="none" stroke={brand} strokeWidth={1.25} />
}

function Handles({
  box,
  angle,
  toScreen,
  brand,
  surface,
}: {
  box: { x: number; y: number; w: number; h: number }
  angle: number
  toScreen: (p: Point) => Point
  brand: string
  surface: string
}) {
  const pos = handlePositions(box, angle, toScreen)
  const n = pos.n
  const r = pos.rotate

  return (
    <g>
      <line x1={n.x} y1={n.y} x2={r.x} y2={r.y} stroke={brand} strokeWidth={1.25} />
      <circle cx={r.x} cy={r.y} r={5} fill={surface} stroke={brand} strokeWidth={1.5} />
      {HANDLE_ORDER.map((h) => (
        <rect
          key={h}
          x={pos[h].x - 4}
          y={pos[h].y - 4}
          width={8}
          height={8}
          rx={2}
          fill={surface}
          stroke={brand}
          strokeWidth={1.5}
        />
      ))}
    </g>
  )
}
