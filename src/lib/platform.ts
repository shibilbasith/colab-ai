/** Apple keyboards say ⌘ and ⌥; everyone else's say Ctrl and Alt. */
export const IS_MAC =
  typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)

/** The modifier as a label prefix: `⌘` on a Mac, `Ctrl ` elsewhere. */
export const modKey = () => (IS_MAC ? '⌘' : 'Ctrl ')

/** A shortcut written the way this keyboard prints it. */
export function shortcut(keys: { mod?: boolean; shift?: boolean; alt?: boolean; key: string }): string {
  if (IS_MAC) return `${keys.alt ? '⌥' : ''}${keys.shift ? '⇧' : ''}${keys.mod ? '⌘' : ''}${keys.key}`
  const parts: string[] = []
  if (keys.mod) parts.push('Ctrl')
  if (keys.shift) parts.push('⇧')
  if (keys.alt) parts.push('Alt')
  parts.push(keys.key)
  return parts.join(' ')
}
