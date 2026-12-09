import { useStore } from '../state/store'
import { IconDotGrid, IconGrid, IconMinus, IconPlus, IconRedo, IconUndo } from './Icons'

export function ZoomBar() {
  const zoom = useStore((s) => s.camera.zoom)
  const zoomBy = useStore((s) => s.zoomBy)
  const zoomTo = useStore((s) => s.zoomTo)
  const zoomToFit = useStore((s) => s.zoomToFit)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const past = useStore((s) => s.past.length)
  const future = useStore((s) => s.future.length)
  const pattern = useStore((s) => s.canvasPattern)
  const lastPattern = useStore((s) => s.lastPattern)
  const toggleGrid = useStore((s) => s.toggleGrid)

  // Switched off, the button still advertises the mesh it would bring back.
  const on = pattern !== 'plain'
  const shown = on ? pattern : lastPattern
  const PatternIcon = shown === 'dots' ? IconDotGrid : IconGrid

  return (
    <div className="zoom-bar pointer-events-none absolute bottom-4 left-3 z-30 flex items-center gap-2" data-interactive>
      <div className="island pointer-events-auto flex items-center p-1">
        <button className="tool-btn" title="Zoom out — ⌘−" onClick={() => zoomBy(1 / 1.2)}>
          <IconMinus size={16} />
        </button>
        <button
          className="tnum min-w-[52px] rounded-lg px-1 py-1 text-[12px] font-semibold text-[var(--color-ink-700)] transition hover:bg-[var(--color-shell)]"
          title="Reset to 100% — ⌘0"
          onClick={() => zoomTo(1)}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button className="tool-btn" title="Zoom in — ⌘+" onClick={() => zoomBy(1.2)}>
          <IconPlus size={16} />
        </button>
      </div>

      <div className="island pointer-events-auto flex items-center p-1">
        <button className="tool-btn" title="Undo — ⌘Z" onClick={undo} disabled={!past} style={!past ? { opacity: 0.3 } : undefined}>
          <IconUndo size={16} />
        </button>
        <button
          className="tool-btn"
          title="Redo — ⌘⇧Z"
          onClick={redo}
          disabled={!future}
          style={!future ? { opacity: 0.3 } : undefined}
        >
          <IconRedo size={16} />
        </button>
      </div>

      <div className="island pointer-events-auto flex items-center p-1">
        <button
          className="tool-btn"
          data-active={on}
          title={`${on ? 'Hide' : 'Show'} the ${shown === 'dots' ? 'dot' : 'grid'} backdrop — '`}
          onClick={toggleGrid}
        >
          <PatternIcon size={16} />
        </button>
        <button
          className="rounded-lg px-2 py-1.5 text-[12px] font-medium text-[var(--color-ink-500)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
          title="Zoom to fit — ⇧1"
          onClick={() => zoomToFit()}
        >
          Fit
        </button>
      </div>
    </div>
  )
}
