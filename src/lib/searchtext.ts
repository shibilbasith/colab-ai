/* ------------------------------------------------------------------ *
 * A board's words, as plain text, for search.
 *
 * One line per thing that holds words — `kind<TAB>id<TAB>text` — so a match
 * can say where it was found ("in a sticky note", "in the document") and
 * the board can open on that very note, block or comment.
 *
 * Pure: the sync server writes it whenever a room saves, and the search
 * route reads it back. Nothing here reaches for the browser.
 * ------------------------------------------------------------------ */

import type { CanvasElement, CommentThread, DocBlock } from '../types'

export type HitKind =
  | 'sticky'
  | 'text'
  | 'shape'
  | 'frame'
  | 'table'
  | 'chart'
  | 'card'
  | 'insight'
  | 'image'
  | 'doc'
  | 'comment'

/** How a hit is described in a result row. */
export const HIT_LABEL: Record<HitKind, string> = {
  sticky: 'Sticky note',
  text: 'Text',
  shape: 'Shape',
  frame: 'Frame',
  table: 'Table',
  chart: 'Chart',
  card: 'Card',
  insight: 'Insight',
  image: 'Image',
  doc: 'Document',
  comment: 'Comment',
}

/** Past this the rest of a huge board is not searched — a ceiling, not a target. */
const MAX_CHARS = 400_000

const clean = (s: unknown) =>
  String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

function wordsOf(el: CanvasElement): [HitKind, string] | null {
  if (el.family === 'shape') return el.label ? ['shape', el.label] : null
  switch (el.kind) {
    case 'sticky':
      return ['sticky', el.text]
    case 'text':
      return ['text', el.text]
    case 'frame':
      return ['frame', el.name]
    case 'table':
      return ['table', [el.title, el.columns.join(' '), ...el.rows.map((r) => r.join(' '))].join(' · ')]
    case 'chart':
      return ['chart', [el.title, el.subtitle, ...el.series.map((s) => s.name), ...el.labels].filter(Boolean).join(' · ')]
    case 'kpi':
      return ['card', el.label]
    case 'revenue':
      return ['card', el.title]
    case 'insight':
      return ['insight', [el.title, el.body, ...el.bullets].join(' · ')]
    case 'image':
      return el.caption ? ['image', el.caption] : null
    default:
      return null
  }
}

export function boardSearchText(doc: {
  elements?: CanvasElement[] | null
  comments?: CommentThread[] | null
  docBlocks?: DocBlock[] | null
}): string {
  const lines: string[] = []
  for (const el of doc.elements ?? []) {
    const found = wordsOf(el)
    const text = found && clean(found[1])
    if (found && text) lines.push(`${found[0]}\t${el.id}\t${text}`)
  }
  for (const block of doc.docBlocks ?? []) {
    const text = clean(block.html)
    if (text) lines.push(`doc\t${block.id}\t${text}`)
  }
  for (const thread of doc.comments ?? []) {
    const text = clean(thread.replies.map((r) => r.body).join(' · '))
    if (text) lines.push(`comment\t${thread.id}\t${text}`)
  }
  return lines.join('\n').slice(0, MAX_CHARS)
}

export interface SearchHit {
  kind: HitKind
  /** The element, document block or comment thread it was found in. */
  id: string
  /** A stretch of text around the match. */
  snippet: string
  /** Where the match starts and ends within the snippet, for highlighting. */
  start: number
  end: number
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** The places in a board's text that match, best first, with a window around each. */
export function findHits(searchText: string, query: string, limit = 3): { hits: SearchHit[]; total: number } {
  const needle = fold(query.trim())
  const hits: SearchHit[] = []
  let total = 0
  if (!needle) return { hits, total }

  for (const line of searchText.split('\n')) {
    const [kind, id, text = ''] = line.split('\t')
    // Folding strips accents without changing length for the Latin scripts
    // people type, so an index into the folded text is an index into the text.
    const at = fold(text).indexOf(needle)
    if (at < 0) continue
    total++
    if (hits.length >= limit) continue

    const from = Math.max(0, at - 40)
    const to = Math.min(text.length, at + needle.length + 60)
    const lead = from > 0 ? '…' : ''
    hits.push({
      kind: kind as HitKind,
      id,
      snippet: `${lead}${text.slice(from, to)}${to < text.length ? '…' : ''}`,
      start: lead.length + at - from,
      end: lead.length + at - from + needle.length,
    })
  }
  return { hits, total }
}
