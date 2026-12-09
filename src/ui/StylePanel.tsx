import { FILL_SWATCHES, STICKY_COLORS, STROKE_SWATCHES } from '../lib/colors'
import { themed } from '../lib/theme'
import { useStore } from '../state/store'
import type { ShapeStyle } from '../state/factories'
import type { CanvasElement, ShapeElement, StickyElement } from '../types'
import {
  IconAlignBottom,
  IconAlignCenterX,
  IconAlignCenterY,
  IconAlignLeft,
  IconAlignRight,
  IconAlignTop,
  IconArrowCurved,
  IconArrowElbow,
  IconArrowSharp,
  IconHeadArrow,
  IconHeadDot,
  IconHeadNone,
  IconHeadTriangle,
} from './Icons'

const DRAW_TOOLS = ['rect', 'ellipse', 'diamond', 'line', 'arrow', 'draw']

const ARROW_TYPES = [
  { value: 'sharp', label: <IconArrowSharp size={17} />, title: 'Straight' },
  { value: 'curved', label: <IconArrowCurved size={17} />, title: 'Curved' },
  { value: 'elbow', label: <IconArrowElbow size={17} />, title: 'Elbow — auto-routed right angles' },
]

const ARROWHEADS = [
  { value: 'none', label: <IconHeadNone size={17} />, title: 'None' },
  { value: 'arrow', label: <IconHeadArrow size={17} />, title: 'Arrow' },
  { value: 'triangle', label: <IconHeadTriangle size={17} />, title: 'Triangle' },
  { value: 'dot', label: <IconHeadDot size={17} />, title: 'Dot' },
]

/** The same glyphs, pointing back the other way for the tail end. */
const TAILS = ARROWHEADS.map((o) => ({ ...o, label: <span className="inline-block -scale-x-100">{o.label}</span> }))

/**
 * The left properties island. Mirrors Excalidraw's grammar — stroke, fill,
 * sloppiness, alignment — and grows sticky/text controls when the
 * selection calls for them.
 */
export function StylePanel() {
  const tool = useStore((s) => s.tool)
  const style = useStore((s) => s.style)
  const setStyle = useStore((s) => s.setStyle)
  const applyToSelection = useStore((s) => s.applyStyleToSelection)
  const selection = useStore((s) => s.selection)
  const elements = useStore((s) => s.elements)
  const canEdit = useStore((s) => s.canEdit())
  const showStylePanel = useStore((s) => s.showStylePanel)
  const theme = useStore((s) => s.resolvedTheme)

  const selected = elements.filter((e) => selection.includes(e.id))
  const hasShapes = selected.some((e) => e.family === 'shape')
  const hasConnectors = selected.some(
    (e) => e.family === 'shape' && (e.kind === 'arrow' || e.kind === 'line'),
  )
  const hasArrows = selected.some((e) => e.family === 'shape' && e.kind === 'arrow')
  const showArrowType = tool === 'arrow' || tool === 'line' || hasConnectors
  const showArrowheads = tool === 'arrow' || hasArrows
  const stickies = selected.filter((e) => e.family === 'block' && e.kind === 'sticky') as StickyElement[]
  // A chart and a table each carry their own panel, with sloppiness alongside
  // the toggle; the rest of the analytics blocks only need the toggle itself.
  const handed = selected.filter(
    (e) => e.family === 'block' && (e.kind === 'kpi' || e.kind === 'revenue' || e.kind === 'insight'),
  )
  const textish = selected.filter(
    (e) => e.family === 'block' && (e.kind === 'sticky' || e.kind === 'text'),
  )

  const relevant = DRAW_TOOLS.includes(tool) || hasShapes || selected.length > 0
  if (!canEdit || !showStylePanel || !relevant) return null

  const set = (patch: Partial<ShapeStyle>) => {
    setStyle(patch)
    if (hasShapes) applyToSelection(patch)
  }

  return (
    <div
      data-interactive
      className="island thin-scroll pointer-events-auto absolute top-[74px] left-3 z-20 max-h-[calc(100vh-190px)] w-[236px] space-y-2 overflow-y-auto p-3"
    >
      {(DRAW_TOOLS.includes(tool) || hasShapes) && (
        <>
          <Row label="Stroke">
            <div className="flex gap-1.5">
              {STROKE_SWATCHES.map((c) => (
                <button
                  key={c}
                  className="swatch swatch-sm"
                  data-active={style.stroke === c}
                  style={{ background: themed(c, theme) }}
                  onClick={() => set({ stroke: c })}
                  title={c}
                />
              ))}
            </div>
          </Row>

          <Row label="Fill">
            <div className="flex gap-1.5">
              {FILL_SWATCHES.map((c) => (
                <button
                  key={c}
                  className="swatch swatch-sm"
                  data-active={style.fill === c}
                  style={
                    c === 'transparent'
                      ? {
                          backgroundImage:
                            'linear-gradient(45deg,var(--color-line) 25%,transparent 25%,transparent 75%,var(--color-line) 75%),linear-gradient(45deg,var(--color-line) 25%,transparent 25%,transparent 75%,var(--color-line) 75%)',
                          backgroundSize: '8px 8px',
                          backgroundPosition: '0 0,4px 4px',
                        }
                      : { background: themed(c, theme) }
                  }
                  onClick={() => set({ fill: c })}
                  title={c === 'transparent' ? 'No fill' : c}
                />
              ))}
            </div>
          </Row>

          {style.fill !== 'transparent' && (
            <Row label="Pattern">
              <Segmented
                value={style.fillStyle}
                onChange={(v) => set({ fillStyle: v as ShapeStyle['fillStyle'] })}
                options={[
                  { value: 'hachure', label: 'Hachure' },
                  { value: 'cross', label: 'Cross' },
                  { value: 'solid', label: 'Solid' },
                ]}
              />
            </Row>
          )}

          <Row label="Width">
            <Segmented
              value={String(style.strokeWidth)}
              onChange={(v) => set({ strokeWidth: Number(v) })}
              options={[
                { value: '1', label: <Stroke w={1} />, title: 'Thin' },
                { value: '2', label: <Stroke w={2} />, title: 'Medium' },
                { value: '4', label: <Stroke w={3.5} />, title: 'Bold' },
              ]}
            />
          </Row>

          <Row label="Style">
            <Segmented
              value={style.strokeStyle}
              onChange={(v) => set({ strokeStyle: v as ShapeStyle['strokeStyle'] })}
              options={[
                { value: 'solid', label: <Stroke w={1.6} />, title: 'Solid' },
                { value: 'dashed', label: <Stroke w={1.6} dash="4 3" />, title: 'Dashed' },
                { value: 'dotted', label: <Stroke w={1.8} dash="0.1 3.4" />, title: 'Dotted' },
              ]}
            />
          </Row>

          <Row label="Sketch">
            <Segmented
              value={String(style.roughness)}
              onChange={(v) => set({ roughness: Number(v) })}
              options={[
                { value: '0', label: <Squiggle amp={0} />, title: 'Clean' },
                { value: '1', label: <Squiggle amp={1.6} />, title: 'Hand-drawn' },
                { value: '2', label: <Squiggle amp={3.2} />, title: 'Loose' },
              ]}
            />
          </Row>

          <Row label="Edges">
            <Segmented
              value={style.edges}
              onChange={(v) => set({ edges: v as ShapeStyle['edges'] })}
              options={[
                { value: 'sharp', label: <Corner r={0} />, title: 'Sharp' },
                { value: 'round', label: <Corner r={5} />, title: 'Round' },
              ]}
            />
          </Row>
        </>
      )}

      {showArrowType && (
        <Row label="Path">
          <Segmented
            value={style.arrowType ?? 'sharp'}
            onChange={(v) => set({ arrowType: v as ShapeStyle['arrowType'] })}
            options={ARROW_TYPES}
          />
        </Row>
      )}

      {showArrowheads && (
        <Row label="Ends" top>
          <div className="space-y-1">
            <Segmented
              value={style.startArrow ?? 'none'}
              onChange={(v) => set({ startArrow: v as ShapeStyle['startArrow'] })}
              options={TAILS}
            />
            <Segmented
              value={style.endArrow ?? 'arrow'}
              onChange={(v) => set({ endArrow: v as ShapeStyle['endArrow'] })}
              options={ARROWHEADS}
            />
          </div>
        </Row>
      )}

      {(tool === 'sticky' || stickies.length > 0) && (
        <Row label="Note" top>
          <div className="flex flex-wrap gap-1.5">
            {STICKY_COLORS.map((c) => (
              <StickySwatch key={c} color={c} stickies={stickies} />
            ))}
          </div>
        </Row>
      )}

      {handed.length > 0 && (
        <Row label="Hand">
          <Segmented
            value={(handed[0] as { sketch?: boolean }).sketch === false ? 'clean' : 'drawn'}
            onChange={(v) => patchAll(handed, { sketch: v === 'drawn' } as Partial<CanvasElement>)}
            options={[
              { value: 'drawn', label: 'Doodle', title: 'Drawn with the pen the shape tools use' },
              { value: 'clean', label: 'Clean', title: 'Ruled lines and set type' },
            ]}
          />
        </Row>
      )}

      {textish.length > 0 && (
        <Row label="Font">
          <Segmented
            value={
              (textish[0] as StickyElement).handwritten ? 'hand' : 'sans'
            }
            onChange={(v) =>
              patchAll(textish, { handwritten: v === 'hand' } as Partial<CanvasElement>)
            }
            options={[
              { value: 'sans', label: 'Sans' },
              { value: 'hand', label: 'Hand' },
            ]}
          />
        </Row>
      )}

      <Row label="Opacity">
        <div className="flex items-center gap-1.5">
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={Math.round(style.opacity * 100)}
          className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-[var(--color-line)] accent-[var(--color-brand-600)]"
          onChange={(e) => {
            const opacity = Number(e.target.value) / 100
            setStyle({ opacity })
            if (selection.length) {
              useStore.getState().updateElements(selection.map((id) => ({ id, patch: { opacity } })))
            }
          }}
        />
        <span className="w-8 text-right text-[11.5px] text-[var(--color-ink-400)] tabular-nums">
          {Math.round(style.opacity * 100)}
        </span>
        </div>
      </Row>

      {selection.length > 1 && (
        <div className="flex items-center gap-0.5 border-t border-[var(--color-line)] pt-1.5">
          <IconAction title="Align left" onClick={() => useStore.getState().align('left')}>
            <IconAlignLeft size={16} />
          </IconAction>
          <IconAction title="Centre horizontally" onClick={() => useStore.getState().align('centerX')}>
            <IconAlignCenterX size={16} />
          </IconAction>
          <IconAction title="Align right" onClick={() => useStore.getState().align('right')}>
            <IconAlignRight size={16} />
          </IconAction>
          <IconAction title="Align top" onClick={() => useStore.getState().align('top')}>
            <IconAlignTop size={16} />
          </IconAction>
          <IconAction title="Centre vertically" onClick={() => useStore.getState().align('centerY')}>
            <IconAlignCenterY size={16} />
          </IconAction>
          <IconAction title="Align bottom" onClick={() => useStore.getState().align('bottom')}>
            <IconAlignBottom size={16} />
          </IconAction>
        </div>
      )}
    </div>
  )
}

function patchAll(els: CanvasElement[], patch: Partial<CanvasElement>) {
  const s = useStore.getState()
  s.pushHistory('Change style')
  s.updateElements(els.map((e) => ({ id: e.id, patch })))
}

function StickySwatch({ color, stickies }: { color: string; stickies: StickyElement[] }) {
  const stickyColor = useStore((s) => s.stickyColor)
  const setStickyColor = useStore((s) => s.setStickyColor)
  const theme = useStore((s) => s.resolvedTheme)
  const active = stickies.length ? stickies.every((s) => s.color === color) : stickyColor === color
  return (
    <button
      className="swatch swatch-sm"
      data-active={active}
      style={{ background: themed(color, theme) }}
      onClick={() => {
        setStickyColor(color)
        if (stickies.length) patchAll(stickies, { color } as Partial<CanvasElement>)
      }}
      title={color}
    />
  )
}

/** One line per property: a quiet label on the left, the control filling the rest. */
function Row({ label, top, children }: { label: string; top?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex gap-2 ${top ? 'items-start' : 'items-center'}`}>
      <div className={`w-[52px] shrink-0 text-[12px] text-[var(--color-ink-400)] ${top ? 'pt-1' : ''}`}>
        {label}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

const Stroke = ({ w, dash }: { w: number; dash?: string }) => (
  <svg width="25" height="11" viewBox="0 0 22 10" aria-hidden>
    <line x1="2" y1="5" x2="20" y2="5" stroke="currentColor" strokeWidth={w} strokeDasharray={dash} strokeLinecap="round" />
  </svg>
)

const Squiggle = ({ amp }: { amp: number }) => (
  <svg width="25" height="14" viewBox="0 0 22 12" aria-hidden>
    <path
      d={`M2 6 C6 ${6 - amp} 8 ${6 + amp} 11 6 S16 ${6 - amp} 20 6`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
)

const Corner = ({ r }: { r: number }) => (
  <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden>
    <path d={`M2 13 V${2 + r} ${r ? `Q2 2 ${2 + r} 2` : ''} H13`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
)

function Segmented({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: React.ReactNode; title?: string }[]
}) {
  return (
    <div
      className="grid gap-0.5 rounded-md bg-[var(--color-shell)] p-0.5"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          title={o.title}
          className="seg seg-sm grid place-items-center text-[11.5px] font-medium"
          data-active={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function IconAction({
  title,
  onClick,
  children,
}: {
  title: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="grid h-7 flex-1 place-items-center rounded-md text-[var(--color-ink-500)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
    >
      {children}
    </button>
  )
}

export type { ShapeElement }
