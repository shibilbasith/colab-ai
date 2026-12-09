/* ------------------------------------------------------------------ *
 * The placeholder an AI command leaves on the board while it thinks.
 *
 * The answer takes a few seconds. Instead of the canvas sitting still until
 * blocks appear, the space they will take is claimed right away, drawn
 * roughly in their shape. That spot is then handed to `applyOps`, so the
 * real blocks arrive in the same place and do not jump somewhere else.
 *
 * The shape is a guess read from the prompt. It only has to look right, not
 * be exact: when the answer turns out bigger than the guess and would
 * overlap something, placement falls back to the usual free-spot search.
 * ------------------------------------------------------------------ */

import { useStore } from '../state/store'
import { findFreeSpot } from './ops'

export type SkeletonKind = 'card' | 'chart' | 'sticky' | 'shape' | 'text'

export interface SkeletonTile {
  kind: SkeletonKind
  x: number
  y: number
  w: number
  h: number
}

/** A claimed area in world space, with its tiles relative to its corner. */
export interface AiSkeleton {
  x: number
  y: number
  w: number
  h: number
  tiles: SkeletonTile[]
}

const GAP = 22
const ROW_LIMIT = 1000

const NUMBER_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
}

/**
 * Where the answer to this prompt will go and roughly what it will look like.
 * Null for commands that only change what is already there (delete,
 * arrange, recolour, cluster): nothing new will land, so no space is claimed.
 */
export function planSkeleton(prompt: string): AiSkeleton | null {
  const tiles = guessTiles(prompt.toLowerCase().trim())
  if (!tiles?.length) return null

  const w = Math.max(...tiles.map((t) => t.x + t.w))
  const h = Math.max(...tiles.map((t) => t.y + t.h))
  const spot = findFreeSpot(w, h)
  return { x: spot.x, y: spot.y, w, h, tiles }
}

function guessTiles(t: string): SkeletonTile[] | null {
  const hasSelection = useStore.getState().selection.length > 0

  if (/^(delete|remove|clear|get rid of)\b/.test(t)) return null
  if (/\b(organi[sz]\w*|arrang\w*|tidy|clean up|line up|align|cluster\w*|into themes|group\w*)\b/.test(t)) return null
  if (/\bconnect\b/.test(t)) return null

  if (/\b(flow ?chart|process|diagram|workflow|steps)\b/.test(t)) {
    return Array.from({ length: 4 }, (_, i) => ({ kind: 'shape', x: i * 264, y: 0, w: 200, h: 96 }))
  }

  if (/\b(sticky|stickies|notes?|brainstorm\w*|ideas?)\b/.test(t)) {
    return flow(Array.from({ length: stickyCount(t) }, () => ({ kind: 'sticky' as const, w: 200, h: 200 })))
  }

  // Recolouring or switching the chart type of the selection edits in place.
  if (hasSelection && /^(make|change|switch|turn|convert|recolou?r|paint|colou?r|set)\b/.test(t)) return null

  if (/\b(summari[sz]\w*|summary|insights?|takeaways?|recap|key points)\b/.test(t)) {
    return [{ kind: 'card', x: 0, y: 0, w: 380, h: 268 }]
  }

  // Mirrors the interpreter's report layout, which a model is also asked to follow.
  if (/\b(report|dashboard|overview)\b/.test(t) || /\bshow (a|me)\b/.test(t)) {
    return [
      { kind: 'text', x: 0, y: 0, w: 880, h: 46 },
      { kind: 'chart', x: 0, y: 66, w: 420, h: 250 },
      { kind: 'card', x: 440, y: 66, w: 212, h: 118 },
      { kind: 'card', x: 668, y: 66, w: 212, h: 118 },
      { kind: 'card', x: 440, y: 198, w: 440, h: 118 },
      { kind: 'chart', x: 0, y: 336, w: 520, h: 300 },
      { kind: 'card', x: 540, y: 336, w: 340, h: 300 },
    ]
  }

  if (/\b(compar\w*|versus|vs\.?|against)\b/.test(t)) {
    return [
      { kind: 'chart', x: 0, y: 0, w: 520, h: 330 },
      { kind: 'card', x: 542, y: 0, w: 340, h: 330 },
    ]
  }

  if (/\b(table|top \d+|list of|accounts)\b/.test(t)) return [{ kind: 'card', x: 0, y: 0, w: 480, h: 288 }]
  if (/\b(kpi|metric card|stat)\b/.test(t)) return [{ kind: 'card', x: 0, y: 0, w: 236, h: 148 }]

  return [{ kind: 'chart', x: 0, y: 0, w: 460, h: 300 }]
}

/** How many notes the prompt asks for: a list after a colon, a number, or a handful. */
function stickyCount(t: string): number {
  const list = t.split(':')[1]
  if (list) {
    const items = list.split(/,|\n|;|\band\b/).filter((s) => s.trim())
    if (items.length) return Math.min(items.length, 12)
  }
  const digits = /\b(\d{1,2})\b/.exec(t)
  if (digits) return Math.max(1, Math.min(Number(digits[1]), 12))
  const word = Object.keys(NUMBER_WORDS).find((w) => new RegExp(`\\b${w}\\b`).test(t))
  if (word) return NUMBER_WORDS[word]
  return /brainstorm/.test(t) ? 5 : 4
}

/** Row-wrapped layout, the same flow `applyOps` gives blocks without coordinates. */
function flow(sizes: { kind: SkeletonKind; w: number; h: number }[]): SkeletonTile[] {
  const tiles: SkeletonTile[] = []
  let x = 0
  let y = 0
  let rowH = 0
  for (const size of sizes) {
    if (x + size.w > ROW_LIMIT && tiles.length) {
      x = 0
      y += rowH + GAP
      rowH = 0
    }
    tiles.push({ ...size, x, y })
    x += size.w + GAP
    rowH = Math.max(rowH, size.h)
  }
  return tiles
}
