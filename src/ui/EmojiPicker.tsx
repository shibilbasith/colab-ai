import { useMemo, useRef, useState } from 'react'
import { EMOJI_GROUPS, searchEmoji, startEmojiDrag, type Emoji } from '../lib/emoji'
import { useAutoFocus } from '../lib/useAutoFocus'

/**
 * The panel behind the toolbar's emoji button: recents, a tab per group, and
 * a search box that spans the whole catalogue. It owns nothing but its own
 * browsing state — picking a glyph is entirely the caller's business.
 */
export function EmojiPicker({
  recent,
  onPick,
  /** Shown under the grid; tells the user what a pick will do. */
  hint,
}: {
  recent: string[]
  onPick: (char: string) => void
  hint: string
}) {
  const [query, setQuery] = useState('')
  const [groupId, setGroupId] = useState(EMOJI_GROUPS[0].id)
  const searchRef = useAutoFocus<HTMLInputElement>()
  const gridRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => (query.trim() ? searchEmoji(query) : null), [query])
  const group = EMOJI_GROUPS.find((g) => g.id === groupId) ?? EMOJI_GROUPS[0]
  const shown: Emoji[] = results ?? group.items

  const jumpTo = (id: string) => {
    setQuery('')
    setGroupId(id)
    gridRef.current?.scrollTo({ top: 0 })
  }

  return (
    <div className="tool-menu island island-solid rise emoji-picker" data-interactive>
      <input
        ref={searchRef}
        data-typing
        className="emoji-search"
        placeholder="Search emoji…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          // Enter takes the obvious pick, so a search can end without the mouse.
          if (e.key === 'Enter' && shown.length) onPick(shown[0].char)
        }}
      />

      {!results && (
        <div className="emoji-tabs">
          {EMOJI_GROUPS.map((g) => (
            <button
              key={g.id}
              className="emoji-tab"
              data-active={g.id === group.id}
              onClick={() => jumpTo(g.id)}
              title={g.label}
            >
              {g.tab}
            </button>
          ))}
        </div>
      )}

      <div ref={gridRef} className="thin-scroll emoji-scroll">
        {!results && recent.length > 0 && (
          <>
            <EmojiHeading>Recent</EmojiHeading>
            <EmojiGrid items={recent.map((char) => ({ char, terms: 'recent' }))} onPick={onPick} />
          </>
        )}

        <EmojiHeading>{results ? `Results for “${query.trim()}”` : group.label}</EmojiHeading>
        {shown.length > 0 ? (
          <EmojiGrid items={shown} onPick={onPick} />
        ) : (
          <p className="px-1 py-3 text-center text-[11.5px] text-[var(--color-ink-400)]">
            Nothing matches that.
          </p>
        )}
      </div>

      <p className="px-1 pt-1.5 text-[10.5px] text-[var(--color-ink-400)]">{hint}</p>
    </div>
  )
}

function EmojiHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-1 pt-1 pb-1 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
      {children}
    </div>
  )
}

function EmojiGrid({ items, onPick }: { items: Emoji[]; onPick: (char: string) => void }) {
  return (
    <div className="emoji-grid">
      {items.map((item, i) => (
        <button
          key={`${item.char}-${i}`}
          className="emoji-cell"
          // Both routes to the canvas: a click arms the tool, a drag carries
          // the glyph to the spot it lands on.
          draggable
          onDragStart={(e) => startEmojiDrag(e, item.char)}
          onClick={() => onPick(item.char)}
          title={item.terms}
        >
          {item.char}
        </button>
      ))}
    </div>
  )
}
