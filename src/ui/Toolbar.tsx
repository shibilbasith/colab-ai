import { useEffect, useRef, useState } from 'react'
import { askAi } from '../ai/gate'
import { loadRecentEmoji, rememberEmoji } from '../lib/emoji'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import type { ArrowType, BlockKind, Tool } from '../types'
import {
  IconArrow,
  IconArrowCurved,
  IconArrowElbow,
  IconArrowSharp,
  IconChart,
  IconCircle,
  IconComment,
  IconCrown,
  IconCursor,
  IconDiamond,
  IconDots,
  IconEmoji,
  IconEraser,
  IconFrame,
  IconHand,
  IconImport,
  IconLink,
  IconImage,
  IconLine,
  IconLock,
  IconPencil,
  IconSparkle,
  IconSquare,
  IconSticky,
  IconTable,
  IconText,
} from './Icons'
import { EmojiPicker } from './EmojiPicker'

type IconCmp = (p: { size?: number }) => React.JSX.Element

interface ToolDef {
  tool: Tool
  label: string
  /** The letter that picks this tool — shown in the hover tip and the menus. */
  key: string
  Icon: IconCmp
}

/* The bar itself stays short: pointer, shapes, and the four things people
   reach for constantly. Everything else lives one click deep in a menu. */

const SELECT: ToolDef = { tool: 'select', label: 'Select', key: 'V', Icon: IconCursor }
const HAND: ToolDef = { tool: 'hand', label: 'Hand — pan the canvas', key: 'H', Icon: IconHand }
const COMMENT: ToolDef = { tool: 'comment', label: 'Comment', key: 'C', Icon: IconComment }

const SHAPES: ToolDef[] = [
  { tool: 'rect', label: 'Rectangle', key: 'R', Icon: IconSquare },
  { tool: 'ellipse', label: 'Oval', key: 'O', Icon: IconCircle },
  { tool: 'diamond', label: 'Rhombus', key: 'D', Icon: IconDiamond },
  { tool: 'line', label: 'Line', key: 'L', Icon: IconLine },
]

/* Connecting things is common enough to earn its own button rather than a trip
   through the shapes menu — and the button doubles as the routing picker. */
const ARROW: ToolDef = { tool: 'arrow', label: 'Arrow', key: 'A', Icon: IconArrow }

const ARROW_TYPES: { value: ArrowType; label: string; hint: string; Icon: IconCmp }[] = [
  { value: 'sharp', label: 'Straight', hint: 'Point to point', Icon: IconArrowSharp },
  { value: 'curved', label: 'Curved', hint: 'Smoothed through its bends', Icon: IconArrowCurved },
  { value: 'elbow', label: 'Elbow', hint: 'Auto-routed right angles', Icon: IconArrowElbow },
]

const MAIN: ToolDef[] = [
  { tool: 'draw', label: 'Draw', key: 'P', Icon: IconPencil },
  { tool: 'text', label: 'Text', key: 'T', Icon: IconText },
  { tool: 'sticky', label: 'Sticky note', key: 'N', Icon: IconSticky },
]

const MORE: ToolDef[] = [
  { tool: 'frame', label: 'Frame a section', key: 'F', Icon: IconFrame },
  { tool: 'image', label: 'Image', key: 'I', Icon: IconImage },
  { tool: 'eraser', label: 'Eraser', key: 'E', Icon: IconEraser },
]

const ANALYTICS: ToolDef = { tool: 'analytics', label: 'Analytics block', key: 'B', Icon: IconChart }

const EMOJI: ToolDef = { tool: 'emoji', label: 'Emoji', key: 'M', Icon: IconEmoji }

/**
 * What the analytics button offers. The metric card, revenue summary and
 * insight blocks still render — boards and the assistant both still make
 * them — but they are no longer something you place by hand.
 */
const BLOCK_MENU: { kind: BlockKind; label: string; hint: string; Icon: IconCmp }[] = [
  { kind: 'chart', label: 'Chart', hint: 'Bar, line, area, pie, radar, funnel…', Icon: IconChart },
  { kind: 'table', label: 'Table', hint: 'Rows of structured data', Icon: IconTable },
]

type MenuId = 'shapes' | 'arrow' | 'more' | 'analytics' | 'emoji'

/** The label + keycap that rises above a toolbar button on hover. */
function Tip({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="tool-tip" role="tooltip">
      {label}
      {hint && <span className="tool-tip-key">{hint}</span>}
    </span>
  )
}

/** One line in a tool menu: icon, name, and the letter that picks it. */
function MenuRow({ item, active, onPick }: { item: ToolDef; active: boolean; onPick: () => void }) {
  return (
    <button className="menu-row" data-active={active} onClick={onPick}>
      <item.Icon size={16} />
      <span className="flex-1 truncate text-left">{item.label}</span>
      <span className="menu-row-key">{item.key}</span>
    </button>
  )
}

export function Toolbar() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const toolLocked = useStore((s) => s.toolLocked)
  const setToolLocked = useStore((s) => s.setToolLocked)
  const canEdit = useStore((s) => s.canEdit())
  const arrowType = useStore((s) => s.style.arrowType ?? 'sharp')
  const setPendingBlock = useTransient((s) => s.setPendingBlock)
  const pendingEmoji = useTransient((s) => s.pendingEmoji)
  const setPendingEmoji = useTransient((s) => s.setPendingEmoji)
  const aiOpen = useTransient((s) => s.aiOpen)
  const aiLock = useStore((s) => s.aiLock)

  const [menu, setMenu] = useState<MenuId | null>(null)
  /** The shape the group button offers on a plain click — the last one used. */
  const [lastShape, setLastShape] = useState<ToolDef>(SHAPES[0])
  const [recentEmoji, setRecentEmoji] = useState<string[]>(loadRecentEmoji)
  /** Set while the picker is swapping the glyph on an emoji already placed. */
  const replaceEmoji = useRef<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // A shape picked by keyboard should show up on the group button too.
  useEffect(() => {
    const picked = SHAPES.find((s) => s.tool === tool)
    if (picked) setLastShape(picked)
  }, [tool])

  useEffect(() => {
    const openAnalytics = () => setMenu('analytics')
    const openEmoji = (e: Event) => {
      // A double-click on a placed emoji asks the picker to replace that one.
      replaceEmoji.current = (e as CustomEvent<{ replace?: string }>).detail?.replace ?? null
      setMenu('emoji')
    }
    // A glyph dragged onto the canvas never passed through `pickEmoji`, so the
    // drop is what tells the recents list it was used.
    const usedEmoji = (e: Event) => {
      const char = (e as CustomEvent<{ char: string }>).detail?.char
      if (char) setRecentEmoji((r) => rememberEmoji(char, r))
    }
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setMenu(null)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null)
    }

    window.addEventListener('colab:open-analytics', openAnalytics)
    window.addEventListener('colab:open-emoji', openEmoji)
    window.addEventListener('colab:emoji-used', usedEmoji)
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('colab:open-analytics', openAnalytics)
      window.removeEventListener('colab:open-emoji', openEmoji)
      window.removeEventListener('colab:emoji-used', usedEmoji)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const pick = (t: Tool) => {
    setMenu(null)
    setTool(t)
  }

  const activeIn = (items: ToolDef[]) => items.find((i) => i.tool === tool)

  /** Pick a routing style: the default for new arrows, and for any selected. */
  const pickArrowType = (value: ArrowType) => {
    const s = useStore.getState()
    s.setStyle({ arrowType: value })
    const touchesConnector = s
      .selectedElements()
      .some((el) => el.family === 'shape' && (el.kind === 'arrow' || el.kind === 'line'))
    if (touchesConnector) s.applyStyleToSelection({ arrowType: value })
    setMenu(null)
    setTool('arrow')
  }

  /**
   * A picked glyph either replaces the one that opened the picker, or arms the
   * emoji tool so the next canvas click stamps it.
   */
  const pickEmoji = (char: string) => {
    setRecentEmoji((r) => rememberEmoji(char, r))
    const target = replaceEmoji.current
    if (target) {
      const s = useStore.getState()
      s.pushHistory('Change emoji')
      s.updateElement(target, { emoji: char })
      replaceEmoji.current = null
    } else {
      setPendingEmoji(char)
      setTool('emoji')
    }
    setMenu(null)
  }

  /** Tools a viewer may still use; the rest are dimmed out for them. */
  const allowed = (t: Tool) => canEdit || t === 'select' || t === 'hand' || t === 'comment'

  const activeMore = activeIn(MORE)
  const activeArrow = ARROW_TYPES.find((a) => a.value === arrowType) ?? ARROW_TYPES[0]
  const ArrowIcon = activeArrow.Icon

  const plainBtn = (item: ToolDef) => (
    <button
      key={item.tool}
      className="tool-btn"
      data-tool={item.tool}
      data-active={tool === item.tool}
      disabled={!allowed(item.tool)}
      onClick={() => pick(item.tool)}
      style={allowed(item.tool) ? undefined : { opacity: 0.3, pointerEvents: 'none' }}
    >
      <item.Icon size={18} />
      <Tip label={item.label} hint={item.key} />
    </button>
  )

  return (
    <div ref={rootRef} className="pointer-events-none absolute bottom-4 left-1/2 z-40 -translate-x-1/2">
      <div className="toolbar-bar island pointer-events-auto flex items-center gap-0.5 p-1.5" data-interactive>
        {plainBtn(SELECT)}
        {plainBtn(HAND)}

        <span className="tool-sep mx-1 h-6 w-px bg-[var(--color-line)]" />

        {/* Shapes — one button standing in for four tools. */}
        <span className="relative">
          <button
            className="tool-btn"
            data-menu
            data-active={!!activeIn(SHAPES)}
            disabled={!canEdit}
            onClick={() => {
              setTool(lastShape.tool)
              setMenu((m) => (m === 'shapes' ? null : 'shapes'))
            }}
            style={canEdit ? undefined : { opacity: 0.3, pointerEvents: 'none' }}
          >
            <lastShape.Icon size={18} />
            <Tip label={`Shapes — ${lastShape.label}`} hint={lastShape.key} />
          </button>
          {menu === 'shapes' && (
            <div className="tool-menu island rise" data-interactive>
              {SHAPES.map((item) => (
                <MenuRow key={item.tool} item={item} active={tool === item.tool} onPick={() => pick(item.tool)} />
              ))}
            </div>
          )}
        </span>

        {/* Arrow — its own button, wearing whichever routing style is armed. */}
        <span className="relative">
          <button
            className="tool-btn"
            data-menu
            data-active={tool === 'arrow'}
            disabled={!canEdit}
            onClick={() => {
              setTool('arrow')
              setMenu((m) => (m === 'arrow' ? null : 'arrow'))
            }}
            style={canEdit ? undefined : { opacity: 0.3, pointerEvents: 'none' }}
          >
            <ArrowIcon size={18} />
            <Tip label={`Arrow — ${activeArrow.label.toLowerCase()}`} hint={ARROW.key} />
          </button>
          {menu === 'arrow' && (
            <div className="tool-menu island rise" data-interactive>
              <div className="px-2 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
                Arrow type
              </div>
              {ARROW_TYPES.map((item) => (
                <button
                  key={item.value}
                  className="menu-row"
                  data-active={arrowType === item.value}
                  onClick={() => pickArrowType(item.value)}
                  title={item.hint}
                >
                  <item.Icon size={16} />
                  <span className="flex-1 truncate text-left">{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </span>

        {MAIN.map(plainBtn)}

        {/* Emoji — the button opens a picker, then the click chooses a spot. */}
        <span className="relative">
          <button
            className="tool-btn"
            data-menu
            data-active={tool === 'emoji'}
            disabled={!canEdit}
            onClick={() => {
              replaceEmoji.current = null
              setTool('emoji')
              setMenu((m) => (m === 'emoji' ? null : 'emoji'))
            }}
            style={canEdit ? undefined : { opacity: 0.3, pointerEvents: 'none' }}
          >
            {/* Once a glyph is armed the button wears it, so the loaded tool
                is readable without opening the picker again. */}
            {tool === 'emoji' && pendingEmoji ? (
              <span className="tool-btn-emoji">{pendingEmoji}</span>
            ) : (
              <EMOJI.Icon size={18} />
            )}
            <Tip label={EMOJI.label} hint={EMOJI.key} />
          </button>
          {menu === 'emoji' && (
            <EmojiPicker
              recent={recentEmoji}
              onPick={pickEmoji}
              hint={
                replaceEmoji.current
                  ? 'Pick one to swap the emoji you double-clicked.'
                  : 'Pick one, then click the canvas — or drag it straight there.'
              }
            />
          )}
        </span>

        {/* Analytics keeps its own picker — the tool is the menu. */}
        <span className="relative">
          <button
            className="tool-btn"
            data-menu
            data-active={tool === 'analytics'}
            disabled={!canEdit}
            onClick={() => {
              setTool('analytics')
              setMenu((m) => (m === 'analytics' ? null : 'analytics'))
            }}
            style={canEdit ? undefined : { opacity: 0.3, pointerEvents: 'none' }}
          >
            <ANALYTICS.Icon size={18} />
            <Tip label={ANALYTICS.label} hint={ANALYTICS.key} />
          </button>
          {menu === 'analytics' && (
            <div className="tool-menu tool-menu-wide island rise" data-interactive>
              <div className="px-2 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
                Place an analytics block
              </div>
              {BLOCK_MENU.map((item) => (
                <button
                  key={item.kind}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition hover:bg-[var(--color-brand-50)]"
                  onClick={() => {
                    setPendingBlock(item.kind)
                    setMenu(null)
                  }}
                >
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[var(--color-brand-50)] text-[var(--color-brand-text)]">
                    <item.Icon size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold text-[var(--color-ink-900)]">
                      {item.label}
                    </span>
                    <span className="block truncate text-[11px] text-[var(--color-ink-400)]">{item.hint}</span>
                  </span>
                </button>
              ))}
              <p className="px-2 pt-1 pb-1 text-[10.5px] text-[var(--color-ink-400)]">
                Pick one, then click anywhere on the canvas to drop it.
              </p>

              <div className="my-1 h-px bg-[var(--color-line)]" />

              {/* Not a "pick then click": the file decides how big the table
                  is, so it places itself as soon as it has been read. */}
              <button
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition hover:bg-[var(--color-brand-50)]"
                onClick={() => {
                  setPendingBlock(null)
                  setMenu(null)
                  setTool('select')
                  window.dispatchEvent(new CustomEvent('colab:import-data'))
                }}
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[var(--color-brand-50)] text-[var(--color-brand-text)]">
                  <IconImport size={15} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[12.5px] font-semibold text-[var(--color-ink-900)]">
                    Import a spreadsheet
                  </span>
                  <span className="block truncate text-[11px] text-[var(--color-ink-400)]">
                    A .csv or .tsv, read straight into a table
                  </span>
                </span>
              </button>
              <button
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition hover:bg-[var(--color-brand-50)]"
                onClick={() => {
                  setPendingBlock(null)
                  setMenu(null)
                  setTool('select')
                  window.dispatchEvent(new CustomEvent('colab:table-from-link'))
                }}
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[var(--color-brand-50)] text-[var(--color-brand-text)]">
                  <IconLink size={15} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[12.5px] font-semibold text-[var(--color-ink-900)]">
                    Table from a link
                  </span>
                  <span className="block truncate text-[11px] text-[var(--color-ink-400)]">
                    A Google Sheet, CSV or JSON API, kept up to date
                  </span>
                </span>
              </button>
            </div>
          )}
        </span>

        <span className="tool-sep mx-1 h-6 w-px bg-[var(--color-line)]" />

        {plainBtn(COMMENT)}

        {/* Everything occasional: frames, images, the eraser, tool lock. */}
        <span className="relative">
          <button
            className="tool-btn"
            data-menu
            data-active={!!activeMore || menu === 'more'}
            disabled={!canEdit}
            onClick={() => setMenu((m) => (m === 'more' ? null : 'more'))}
            style={canEdit ? undefined : { opacity: 0.3, pointerEvents: 'none' }}
          >
            {/* Once one of these is running, the button wears its icon. */}
            {activeMore ? <activeMore.Icon size={18} /> : <IconDots size={18} />}
            <Tip label={activeMore ? activeMore.label : 'More tools'} hint={activeMore?.key} />
          </button>
          {menu === 'more' && (
            <div className="tool-menu island rise right-0 left-auto" data-interactive>
              {MORE.map((item) => (
                <MenuRow key={item.tool} item={item} active={tool === item.tool} onPick={() => pick(item.tool)} />
              ))}
              <span className="my-1 block h-px bg-[var(--color-line)]" />
              <button className="menu-row" data-active={toolLocked} onClick={() => setToolLocked(!toolLocked)}>
                <IconLock size={16} />
                <span className="flex-1 truncate text-left">Keep tool active</span>
                <span className="menu-row-key">Q</span>
              </button>
            </div>
          )}
        </span>

        {canEdit && (
          <>
            <span className="tool-sep mx-1 h-6 w-px bg-[var(--color-line)]" />
            <button className="ai-btn" data-active={aiOpen} onClick={askAi}>
              <IconSparkle size={14} />
              <span className="ai-btn-label">Ask AI</span>
              {/* A crown rather than a disabled button: the entry point still
                  works, and what it opens explains the price. */}
              {aiLock && <IconCrown size={12} />}
              <Tip label={aiLock ? 'Ask AI · Premium' : 'Ask AI'} hint="⌘/" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
