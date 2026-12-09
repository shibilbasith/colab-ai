/* ------------------------------------------------------------------ *
 * The toolbar, docked in the hero board.
 *
 * It is the product's own strip — the same island, the same buttons, the
 * same tips — so that when the timeline lights Blocks and a KPI lands,
 * the visitor has seen the bar they will use. The buttons are real
 * buttons because the product's hover and active rules are written for
 * buttons, but they are taken out of the tab order: the strip is a
 * picture of the bar, described once by its host, not twelve stops
 * before the first heading.
 * ------------------------------------------------------------------ */

import {
  IconArrow,
  IconChart,
  IconCircle,
  IconComment,
  IconCursor,
  IconEraser,
  IconFrame,
  IconImage,
  IconPencil,
  IconSparkle,
  IconSquare,
  IconSticky,
  IconText,
} from '../Icons'

export const TOOLS = [
  { icon: IconCursor, name: 'Select', key: 'V' },
  { icon: IconPencil, name: 'Draw', key: 'P' },
  { icon: IconSquare, name: 'Rectangle', key: 'R' },
  { icon: IconCircle, name: 'Ellipse', key: 'O' },
  { icon: IconArrow, name: 'Arrow', key: 'A' },
  { icon: IconText, name: 'Text', key: '8' },
  { icon: IconSticky, name: 'Sticky note', key: '9' },
  { icon: IconChart, name: 'Blocks', key: 'B' },
  { icon: IconImage, name: 'Image', key: '0' },
  { icon: IconFrame, name: 'Frame', key: 'F' },
  { icon: IconComment, name: 'Comment', key: 'C' },
  { icon: IconEraser, name: 'Eraser', key: 'E' },
]

export function Toolbar({
  flash = null,
  tips = false,
  className = '',
}: {
  /** The name of the tool currently lit; the timeline holds it for 500 ms. */
  flash?: string | null
  /** The product's hover tips. Fine pointers only — the caller decides. */
  tips?: boolean
  className?: string
}) {
  return (
    <div className={`island flex items-center gap-1 px-2 py-2 ${className}`} aria-hidden>
      {TOOLS.map(({ icon: Icon, name, key }) => (
        <button
          key={name}
          type="button"
          tabIndex={-1}
          className="tool-btn shrink-0"
          data-active={flash === name}
        >
          <Icon size={18} />
          {tips && (
            <span className="tool-tip" role="tooltip">
              {name}
              <span className="tool-tip-key">{key}</span>
            </span>
          )}
        </button>
      ))}
      <span className="mx-1 h-6 w-px shrink-0 bg-[var(--color-line)]" />
      <button type="button" tabIndex={-1} className="ai-btn shrink-0">
        <IconSparkle size={15} />
        Ask AI
      </button>
    </div>
  )
}
