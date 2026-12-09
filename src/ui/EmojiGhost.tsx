import { EMOJI_FONT } from '../lib/emoji'
import { EMOJI_SIZE } from '../state/factories'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'

/**
 * The armed glyph riding the cursor, drawn at the size and place it would
 * land. The pointer is only subscribed to while something is armed, so an
 * ordinary board pays nothing for this on every move.
 */
export function EmojiGhost() {
  const emoji = useTransient((s) => s.pendingEmoji)
  const pointer = useTransient((s) => (s.pendingEmoji ? s.pointer : null))
  const camera = useStore((s) => s.camera)
  const tool = useStore((s) => s.tool)

  if (tool !== 'emoji' || !emoji || !pointer) return null

  const size = EMOJI_SIZE * camera.zoom
  const x = (pointer.x - camera.x) * camera.zoom - size / 2
  const y = (pointer.y - camera.y) * camera.zoom - size / 2

  return (
    <div
      className="emoji-ghost"
      aria-hidden
      style={{
        width: size,
        height: size,
        fontSize: size * 0.86,
        fontFamily: EMOJI_FONT,
        transform: `translate(${x}px, ${y}px)`,
      }}
    >
      {emoji}
    </div>
  )
}
