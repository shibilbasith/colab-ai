/* ------------------------------------------------------------------ *
 * Emoji catalogue.
 *
 * A hand-picked set rather than the full Unicode table: the picker is a
 * whiteboard garnish, so what matters is that the reactions people reach
 * for on a board are one glance away, not that every glyph is present.
 *
 * Each row is `"<glyph> <search terms…>"` — compact to read, and the terms
 * double as the alt text a screen reader hears.
 * ------------------------------------------------------------------ */

export interface Emoji {
  char: string
  /** Space-separated words the search box matches on. */
  terms: string
}

export interface EmojiGroup {
  id: string
  label: string
  /** The glyph standing in for the group on its tab. */
  tab: string
  items: Emoji[]
}

const parse = (rows: string[]): Emoji[] =>
  rows.map((row) => {
    const gap = row.indexOf(' ')
    return { char: row.slice(0, gap), terms: row.slice(gap + 1) }
  })

export const EMOJI_GROUPS: EmojiGroup[] = [
  {
    id: 'reactions',
    label: 'Reactions',
    tab: '👍',
    items: parse([
      '👍 thumbs up yes approve like good',
      '👎 thumbs down no reject bad',
      '👏 clap applause praise well done',
      '🙌 raised hands celebrate praise yay',
      '🙏 pray thanks please thank you',
      '👌 ok perfect fine good',
      '🤝 handshake deal agree partner',
      '✋ hand stop wait raise',
      '👋 wave hello hi bye',
      '💪 muscle strong effort power',
      '🤞 fingers crossed luck hope',
      '👀 eyes look watching review',
      '🫶 heart hands love thanks',
      '🤙 call me shaka cool',
      '✌️ peace victory two',
      '🫡 salute yes sir respect on it',
    ]),
  },
  {
    id: 'smileys',
    label: 'Smileys',
    tab: '😀',
    items: parse([
      '😀 grin happy smile',
      '😄 smile happy joy laugh',
      '😂 joy laugh cry tears funny',
      '🤣 rofl laughing hilarious',
      '🙂 slight smile fine ok',
      '😉 wink joke flirt',
      '😍 heart eyes love adore',
      '🥰 love smiling hearts affection',
      '😎 cool sunglasses confident',
      '🤩 star struck amazed wow',
      '🤔 thinking hmm consider question',
      '🫠 melting overwhelmed hot chaos',
      '😅 sweat smile nervous relief',
      '😇 innocent angel halo',
      '🥳 party celebrate birthday',
      '😴 sleep tired zzz bored',
      '😭 sob cry sad tears',
      '😱 scream shock fear surprised',
      '😤 huff frustrated determined',
      '😡 angry mad rage',
      '🤯 mind blown exploding head wow',
      '🥺 pleading please puppy eyes',
      '😬 grimace awkward yikes',
      '🤐 zipper quiet secret silence',
      '🙃 upside down irony sarcasm',
      '😐 neutral meh blank',
      '🤗 hug welcome warm',
      '🤓 nerd glasses study smart',
      '🫤 unamused unsure doubt',
      '😶‍🌫️ foggy confused lost head in clouds',
    ]),
  },
  {
    id: 'work',
    label: 'Work',
    tab: '💡',
    items: parse([
      '💡 idea lightbulb insight suggestion',
      '📌 pin pinned important note',
      '📍 location here spot marker',
      '✅ check done complete yes tick',
      '❌ cross no wrong remove cancel',
      '⚠️ warning caution careful risk',
      '🚧 construction wip in progress blocked',
      '🔥 fire hot urgent trending',
      '⭐ star favourite important rating',
      '🎯 target goal aim objective focus',
      '🚀 rocket launch ship fast growth',
      '📈 chart up growth increase trend',
      '📉 chart down decline decrease loss',
      '🧠 brain think smart memory',
      '🔍 search find magnify investigate',
      '🐛 bug defect issue error',
      '🛠️ tools fix build maintenance',
      '⏰ alarm clock deadline time reminder',
      '📅 calendar date schedule plan',
      '💰 money cost budget revenue price',
      '📝 memo note write draft doc',
      '📊 bar chart analytics data report',
      '🧩 puzzle piece fit integration part',
      '🔒 lock secure private locked',
      '🔗 link url connect reference',
      '♻️ recycle refactor reuse loop',
      '⚡ zap fast quick performance energy',
      '🏁 finish flag done ship release',
      '🗑️ trash delete remove bin',
      '❓ question ask unknown unclear',
      '❗ exclamation important attention',
      '💬 speech bubble comment discuss feedback',
    ]),
  },
  {
    id: 'objects',
    label: 'Objects',
    tab: '📦',
    items: parse([
      '📦 box package ship product',
      '💻 laptop computer code dev',
      '📱 phone mobile app device',
      '⌨️ keyboard type input',
      '🖥️ desktop monitor screen',
      '🖨️ printer print paper',
      '💾 floppy save disk storage',
      '🔋 battery power charge energy',
      '🔌 plug connect power socket',
      '📎 paperclip attach clip file',
      '📁 folder directory files',
      '📚 books docs learn library',
      '✏️ pencil write edit draw',
      '🖌️ brush paint design',
      '📷 camera photo picture capture',
      '🎥 movie camera video record',
      '🎧 headphones audio listen music',
      '☕ coffee break caffeine morning',
      '🍕 pizza food lunch team',
      '🎁 gift present reward bonus',
      '🏆 trophy win award success',
      '🔔 bell notification alert ring',
      '🗝️ key access unlock secret',
      '🧭 compass direction navigate strategy',
      '🛎️ bell service request support',
      '🪄 magic wand automate ai transform',
    ]),
  },
  {
    id: 'nature',
    label: 'Nature',
    tab: '🌱',
    items: parse([
      '🌱 seedling growth start new',
      '🌳 tree nature green forest',
      '🌸 blossom flower spring pink',
      '🍀 clover luck four leaf',
      '🌍 earth world global planet',
      '🌊 wave water sea ocean flow',
      '☀️ sun sunny day bright',
      '🌤️ sun cloud partly weather',
      '🌧️ rain cloud weather wet',
      '⛈️ storm thunder lightning weather',
      '❄️ snowflake cold winter freeze',
      '🌙 moon night sleep dark',
      '🌈 rainbow colour pride hope',
      '🔮 crystal ball predict forecast future',
      '🐙 octopus sea animal',
      '🐝 bee busy work honey',
      '🦋 butterfly change transform',
      '🐢 turtle slow steady',
      '🐇 rabbit fast quick speed',
      '🦉 owl wise night',
      '🐈 cat pet kitten',
      '🐕 dog pet puppy',
    ]),
  },
  {
    id: 'symbols',
    label: 'Symbols',
    tab: '❤️',
    items: parse([
      '❤️ heart love red like',
      '🧡 orange heart love',
      '💛 yellow heart love',
      '💚 green heart love',
      '💙 blue heart love',
      '💜 purple heart love',
      '🖤 black heart love dark',
      '💔 broken heart sad breakup',
      '✨ sparkles magic new shiny ai',
      '💥 boom explosion impact clash',
      '🎉 party popper celebrate launch',
      '🎊 confetti celebrate party',
      '🔴 red circle stop dot high',
      '🟠 orange circle medium dot',
      '🟡 yellow circle dot caution',
      '🟢 green circle go dot ok',
      '🔵 blue circle dot info',
      '🟣 purple circle dot',
      '⬛ black square block dark',
      '⬜ white square block light',
      '➕ plus add more increase',
      '➖ minus remove less decrease',
      '➡️ right arrow next forward then',
      '⬅️ left arrow back previous',
      '⬆️ up arrow increase above',
      '⬇️ down arrow decrease below',
      '🔁 repeat loop cycle again',
      '🆕 new badge fresh',
      '🔝 top best priority',
      '💯 hundred perfect score agree',
    ]),
  },
]

/** Every glyph in one list, for search across the whole catalogue. */
const ALL: Emoji[] = EMOJI_GROUPS.flatMap((g) => g.items)

/** Matches on any term prefix, so "cel" finds 🎉 without matching "excel". */
export function searchEmoji(query: string, limit = 48): Emoji[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const hits: Emoji[] = []
  for (const item of ALL) {
    const terms = item.terms.split(' ')
    if (words.every((w) => terms.some((t) => t.startsWith(w)))) {
      hits.push(item)
      if (hits.length === limit) break
    }
  }
  return hits
}

/** The words behind a glyph — used as its alt text on the canvas. */
export function describeEmoji(char: string): string {
  return ALL.find((e) => e.char === char)?.terms.split(' ')[0] ?? 'emoji'
}

/* -------------------------------- recents ------------------------------- */

const STORAGE_KEY = 'colab-ai:emoji-recent'
const MAX_RECENT = 16

export function loadRecentEmoji(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === 'string')
  } catch {
    /* private mode — the picker just opens on its first tab */
  }
  return []
}

/** Most recent first, no duplicates, capped to one row of the picker. */
export function rememberEmoji(char: string, current: string[]): string[] {
  const next = [char, ...current.filter((c) => c !== char)].slice(0, MAX_RECENT)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* nothing to do; the choice just will not persist */
  }
  return next
}

/* ----------------------------- drag and drop ---------------------------- */

/** The payload the picker writes on a drag and the canvas reads on a drop. */
export const EMOJI_DRAG_TYPE = 'application/x-colab-emoji'

/** The platform's colour font — a text face would render boxes instead. */
export const EMOJI_FONT =
  '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif'

/* One glyph and nothing else: a base pictograph plus the joiners, skin tones
   and variation selectors that belong to it. */
const ONE_GLYPH =
  /^\p{Extended_Pictographic}(?:[\u{1F3FB}-\u{1F3FF}️⃣]|‍\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}️]?)*$/u

/** True while a drag that the canvas would accept as an emoji is in flight. */
export function hasEmojiDrag(dt: DataTransfer | null): boolean {
  // `getData` is blanked during dragover, so the types list is all there is.
  return !!dt && (dt.types.includes(EMOJI_DRAG_TYPE) || dt.types.includes('text/plain'))
}

/**
 * The glyph behind a drop, if there is one. Our own payload is taken as-is; a
 * drag from anywhere else — another app, the OS emoji panel — is accepted only
 * when the text is a single emoji, so dropping a sentence stays a no-op.
 */
export function emojiFromDataTransfer(dt: DataTransfer | null): string | null {
  if (!dt) return null
  const own = dt.getData(EMOJI_DRAG_TYPE)
  if (own) return own
  const text = dt.getData('text/plain').trim()
  return text && ONE_GLYPH.test(text) ? text : null
}

/**
 * Arm a drag carrying `char`, under a drag image of the glyph at the size it
 * will land — the picker's 19px cell would otherwise be what the user sees.
 */
export function startEmojiDrag(e: React.DragEvent, char: string): void {
  e.dataTransfer.setData(EMOJI_DRAG_TYPE, char)
  e.dataTransfer.setData('text/plain', char)
  e.dataTransfer.effectAllowed = 'copy'

  const ghost = document.createElement('div')
  ghost.className = 'emoji-drag-ghost'
  ghost.textContent = char
  document.body.appendChild(ghost)
  e.dataTransfer.setDragImage(ghost, 32, 32)
  // The node only has to outlive the browser's snapshot of it.
  window.setTimeout(() => ghost.remove(), 0)
}
