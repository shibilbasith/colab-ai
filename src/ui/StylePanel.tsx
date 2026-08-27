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
  IconCopy,
  IconGroup,
  IconHeadArrow,
  IconHeadDot,
  IconHeadNone,
  IconHeadTriangle,
  IconLayerDown,
  IconLayerUp,
  IconTrash,
} from './Icons'

const DRAW_TOOLS = ['rect', 'ellipse', 'diamond', 'line', 'arrow', 'draw']

const ARROW_TYPES = [
  { value: 'sharp', label: <IconArrowSharp size={15} />, title: 'Straight' },
  { value: 'curved', label: <IconArrowCurved size={15} />, title: 'Curved' },
  { value: 'elbow', label: <IconArrowElbow size={15} />, title: 'Elbow — auto-routed right angles' },
]

const ARROWHEADS = [
  { value: 'none', label: <IconHeadNone size={15} />, title: 'None' },
  { value: 'arrow', label: <IconHeadArrow size={15} />, title: 'Arrow' },
  { value: 'triangle', label: <IconHeadTriangle size={15} />, title: 'Triangle' },
  { value: 'dot', label: <IconHeadDot size={15} />, title: 'Dot' },
]

/** The same glyphs, pointing back the other way for the tail end. */
const TAILS = ARROWHEADS.map((o) => ({ ...o, label: <span className="inline-block -scale-x-100">{o.label}</span> }))

/**
 * The left properties island. Mirrors Excalidraw's grammar — stroke, fill,
 * sloppiness, layers, actions — and grows sticky/text controls when the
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
      className="island thin-scroll pointer-events-auto absolute top-[74px] left-3 z-20 max-h-[calc(100vh-190px)] w-[212px] space-y-3.5 overflow-y-auto p-3"
    >
      {(DRAW_TOOLS.includes(tool) || hasShapes) && (
        <>
          <Row label="Stroke">
            <div className="flex gap-1.5">
              {STROKE_SWATCHES.map((c) => (
                <button
                  key={c}
                  className="swatch"
                  data-active={style.stroke === c}
                  style={{ background: themed(c, theme) }}
                  onClick={() => set({ stroke: c })}
                  title={c}
                />
              ))}
            </div>
          </Row>

          <Row label="Background">
            <div className="flex gap-1.5">
              {FILL_SWATCHES.map((c) => (
                <button
                  key={c}
                  className="swatch"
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
            <Row label="Fill">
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

          <Row label="Stroke width">
            <Segmented
              value={String(style.strokeWidth)}
              onChange={(v) => set({ strokeWidth: Number(v) })}
              options={[
                { value: '1', label: 'S' },
                { value: '2', label: 'M' },
                { value: '4', label: 'L' },
              ]}
            />
          </Row>

          <Row label="Stroke style">
            <Segmented
              value={style.strokeStyle}
              onChange={(v) => set({ strokeStyle: v as ShapeStyle['strokeStyle'] })}
              options={[
                { value: 'solid', label: '——' },
                { value: 'dashed', label: '- -' },
                { value: 'dotted', label: '···' },
              ]}
            />
          </Row>

          <Row label="Sloppiness">
            <Segmented
              value={String(style.roughness)}
              onChange={(v) => set({ roughness: Number(v) })}
              options={[
                { value: '0', label: 'Clean' },
                { value: '1', label: 'Hand' },
                { value: '2', label: 'Loose' },
              ]}
            />
          </Row>

          <Row label="Edges">
            <Segmented
              value={style.edges}
              onChange={(v) => set({ edges: v as ShapeStyle['edges'] })}
              options={[
                { value: 'sharp', label: 'Sharp' },
                { value: 'round', label: 'Round' },
              ]}
            />
          </Row>
        </>
      )}

      {showArrowType && (
        <Row label="Arrow type">
          <Segmented
            value={style.arrowType ?? 'sharp'}
            onChange={(v) => set({ arrowType: v as ShapeStyle['arrowType'] })}
            options={ARROW_TYPES}
          />
        </Row>
      )}

      {showArrowheads && (
        <Row label="Arrowheads">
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
        <Row label="Note colour">
          <div className="flex flex-wrap gap-1.5">
            {STICKY_COLORS.map((c) => (
              <StickySwatch key={c} color={c} stickies={stickies} />
            ))}
          </div>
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
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={Math.round(style.opacity * 100)}
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--color-line)] accent-[var(--color-brand-500)]"
          onChange={(e) => {
            const opacity = Number(e.target.value) / 100
            setStyle({ opacity })
            if (selection.length) {
              useStore.getState().updateElements(selection.map((id) => ({ id, patch: { opacity } })))
            }
          }}
        />
      </Row>

      {selection.length > 0 && (
        <>
          <Row label="Layers">
            <div className="grid grid-cols-4 gap-1">
              <IconAction title="Send to back" onClick={() => useStore.getState().reorder('back')}>
                <IconLayerDown size={15} />
              </IconAction>
              <IconAction title="Send backward — [" onClick={() => useStore.getState().reorder('backward')}>
                <IconLayerDown size={15} />
              </IconAction>
              <IconAction title="Bring forward — ]" onClick={() => useStore.getState().reorder('forward')}>
                <IconLayerUp size={15} />
              </IconAction>
              <IconAction title="Bring to front" onClick={() => useStore.getState().reorder('front')}>
                <IconLayerUp size={15} />
              </IconAction>
            </div>
          </Row>

          {selection.length > 1 && (
            <Row label="Align">
              <div className="grid grid-cols-6 gap-1">
                <IconAction title="Align left" onClick={() => useStore.getState().align('left')}>
                  <IconAlignLeft size={15} />
                </IconAction>
                <IconAction title="Centre horizontally" onClick={() => useStore.getState().align('centerX')}>
                  <IconAlignCenterX size={15} />
                </IconAction>
                <IconAction title="Align right" onClick={() => useStore.getState().align('right')}>
                  <IconAlignRight size={15} />
                </IconAction>
                <IconAction title="Align top" onClick={() => useStore.getState().align('top')}>
                  <IconAlignTop size={15} />
                </IconAction>
                <IconAction title="Centre vertically" onClick={() => useStore.getState().align('centerY')}>
                  <IconAlignCenterY size={15} />
                </IconAction>
                <IconAction title="Align bottom" onClick={() => useStore.getState().align('bottom')}>
                  <IconAlignBottom size={15} />
                </IconAction>
              </div>
            </Row>
          )}

          <Row label="Actions">
            <div className="grid grid-cols-4 gap-1">
              <IconAction title="Duplicate — ⌘D" onClick={() => useStore.getState().duplicateSelection()}>
                <IconCopy size={15} />
              </IconAction>
              <IconAction title="Group — ⌘G" onClick={() => useStore.getState().groupSelection()}>
                <IconGroup size={15} />
              </IconAction>
              <IconAction title="Ungroup — ⌘⇧G" onClick={() => useStore.getState().ungroupSelection()}>
                <IconGroup size={15} />
              </IconAction>
              <IconAction
                title="Delete — Del"
                danger
                onClick={() => useStore.getState().deleteElements(useStore.getState().selection)}
              >
                <IconTrash size={15} />
              </IconAction>
            </div>
          </Row>
        </>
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
      className="swatch"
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
        {label}
      </div>
      {children}
    </div>
  )
}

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
      className="grid gap-1 rounded-lg bg-[var(--color-shell)] p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          title={o.title}
          className="seg grid place-items-center text-[11px] font-medium"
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
  danger,
}: {
  title: string
  onClick: () => void
  children: React.ReactNode
  danger?: boolean
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={`grid h-[30px] place-items-center rounded-lg bg-[var(--color-shell)] transition hover:bg-[var(--color-brand-100)] ${
        danger ? 'text-rose-500 hover:bg-rose-50' : 'text-[var(--color-ink-700)]'
      }`}
    >
      {children}
    </button>
  )
}

export type { ShapeElement }
