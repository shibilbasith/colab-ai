/* ------------------------------------------------------------------ *
 * What the document can hold, and the typed shortcuts that make it.
 * ------------------------------------------------------------------ */

import { escapeHtml, sanitizeInline } from '../lib/richtext'
import type { DocBlock, DocBlockType } from '../types'

export interface BlockOption {
  id: string
  /** The block this option makes. Absent for options that act instead. */
  type?: DocBlockType
  action?: 'emoji' | 'ai'
  label: string
  hint: string
  /** Short glyph shown in the menu. */
  glyph: string
  /** Extra words the slash filter matches on. */
  keywords: string
}

export const BLOCK_OPTIONS: BlockOption[] = [
  { id: 'ai', action: 'ai', label: 'Ask AI', hint: 'Write, summarise or brainstorm', glyph: '✦', keywords: 'ai assistant write generate claude gpt summarize summarise continue' },
  { id: 'p', type: 'p', label: 'Text', hint: 'Plain paragraph', glyph: 'Aa', keywords: 'paragraph body plain' },
  { id: 'h1', type: 'h1', label: 'Heading 1', hint: 'Section title', glyph: 'H1', keywords: 'title big #' },
  { id: 'h2', type: 'h2', label: 'Heading 2', hint: 'Sub-section', glyph: 'H2', keywords: 'subtitle ##' },
  { id: 'h3', type: 'h3', label: 'Heading 3', hint: 'Small heading', glyph: 'H3', keywords: '###' },
  { id: 'bullet', type: 'bullet', label: 'Bulleted list', hint: 'Start with -', glyph: '•', keywords: 'unordered ul list' },
  { id: 'numbered', type: 'numbered', label: 'Numbered list', hint: 'Start with 1.', glyph: '1.', keywords: 'ordered ol list' },
  { id: 'todo', type: 'todo', label: 'To-do', hint: 'Start with []', glyph: '☐', keywords: 'task checkbox check' },
  { id: 'toggle', type: 'toggle', label: 'Toggle list', hint: 'Start with >>', glyph: '▸', keywords: 'collapse expand fold details dropdown' },
  { id: 'quote', type: 'quote', label: 'Quote', hint: 'Start with >', glyph: '❝', keywords: 'blockquote cite' },
  { id: 'callout', type: 'callout', label: 'Callout', hint: 'Make a note stand out', glyph: '💡', keywords: 'note info tip warning' },
  { id: 'code', type: 'code', label: 'Code', hint: 'Start with ```', glyph: '</>', keywords: 'snippet pre monospace' },
  { id: 'divider', type: 'divider', label: 'Divider', hint: 'Start with ---', glyph: '—', keywords: 'hr rule separator line' },
  { id: 'emoji', action: 'emoji', label: 'Emoji', hint: 'Insert an emoji', glyph: '😀', keywords: 'smiley icon reaction face' },
]

export const LIST_TYPES = new Set<DocBlockType>(['bullet', 'numbered', 'todo'])

/** Types that Enter carries on to the next block. Everything else yields a paragraph. */
export const CONTINUES = LIST_TYPES

export const PLACEHOLDER: Partial<Record<DocBlockType, string>> = {
  h1: 'Heading 1',
  h2: 'Heading 2',
  h3: 'Heading 3',
  bullet: 'List',
  numbered: 'List',
  todo: 'To-do',
  toggle: 'Toggle',
  quote: 'Quote',
  callout: 'Callout',
  code: 'Code',
}

export function filterOptions(query: string): BlockOption[] {
  const q = query.trim().toLowerCase()
  if (!q) return BLOCK_OPTIONS
  return BLOCK_OPTIONS.filter((o) =>
    `${o.label} ${o.keywords} ${o.id}`.toLowerCase().includes(q),
  )
}

/** Markdown-style prefixes, checked as the user types at the start of a paragraph. */
const SHORTCUTS: [string, DocBlockType][] = [
  ['### ', 'h3'],
  ['## ', 'h2'],
  ['# ', 'h1'],
  ['- ', 'bullet'],
  ['* ', 'bullet'],
  ['1. ', 'numbered'],
  ['1) ', 'numbered'],
  ['[] ', 'todo'],
  ['[ ] ', 'todo'],
  ['>> ', 'toggle'],
  ['> ', 'quote'],
  ['```', 'code'],
  ['---', 'divider'],
]

export function matchShortcut(text: string): { type: DocBlockType; length: number } | null {
  for (const [prefix, type] of SHORTCUTS) {
    if (text.startsWith(prefix)) return { type, length: prefix.length }
  }
  return null
}

/**
 * **bold**, *italic*, `code` and [links](…) as the document's inline html.
 * Only for text we asked to be markdown — a pasted asterisk stays an asterisk.
 */
export function inlineMarkdown(line: string): string {
  const html = escapeHtml(line)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(?=\S)(.+?)\*\*/g, '<b>$1</b>')
    .replace(/__(?=\S)(.+?)__/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/(^|[^_\w])_(?=\S)([^_]+?)_(?!\w)/g, '$1<i>$2</i>')
    .replace(/~~(?=\S)(.+?)~~/g, '<s>$1</s>')
    .replace(/\[([^\]]+)\]\(((?:https?:|mailto:)[^)\s]+)\)/g, '<a href="$2">$1</a>')
  return sanitizeInline(html)
}

/**
 * Pasted plain text as blocks: one per line, reading the same prefixes a
 * person would type, so pasting a markdown list lands as a list. With
 * `markdown`, inline marks are read too — that is how AI writing arrives.
 */
export function blocksFromText(text: string, { markdown = false } = {}): Partial<DocBlock>[] {
  const inline = markdown ? inlineMarkdown : escapeHtml
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out: Partial<DocBlock>[] = []
  let code: string[] | null = null

  for (const raw of lines) {
    if (code) {
      if (raw.trim().startsWith('```')) {
        out.push({ type: 'code', html: escapeHtml(code.join('\n')) })
        code = null
      } else {
        code.push(raw)
      }
      continue
    }
    if (raw.trim().startsWith('```')) {
      code = []
      continue
    }
    if (!raw.trim()) continue

    const indent = Math.min(3, Math.floor((raw.match(/^\s*/)?.[0].replace(/\t/g, '  ').length ?? 0) / 2))
    const line = raw.trimStart()
    const checked = /^[-*]\s+\[[xX]\]\s/.test(line)
    const todo = checked || /^[-*]\s+\[ \]\s/.test(line)
    if (todo) {
      out.push({ type: 'todo', checked, indent, html: inline(line.replace(/^[-*]\s+\[[ xX]\]\s/, '')) })
      continue
    }
    const numbered = line.match(/^\d+[.)]\s+/)
    if (numbered) {
      out.push({ type: 'numbered', indent, html: inline(line.slice(numbered[0].length)) })
      continue
    }
    const hit = matchShortcut(line)
    if (hit?.type === 'divider') {
      out.push({ type: 'divider', html: '' })
      continue
    }
    if (hit) {
      out.push({
        type: hit.type,
        ...(LIST_TYPES.has(hit.type) ? { indent } : {}),
        html: inline(line.slice(hit.length).trimStart()),
      })
      continue
    }
    out.push({ type: 'p', html: inline(line) })
  }
  if (code?.length) out.push({ type: 'code', html: escapeHtml(code.join('\n')) })
  return out
}
