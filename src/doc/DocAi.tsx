/* ------------------------------------------------------------------ *
 * AI in the document: ask, preview, then keep or throw away.
 *
 * Opens inline, under the block it was asked from — by "/ai", ⌘J, the
 * "Ask AI" button over a selection, or the one beside the word count. What
 * comes back is shown as a preview first and only enters the document when
 * someone chooses to insert it: everyone on the board sees the document
 * change, so a half-wanted draft should not land there on its own.
 * ------------------------------------------------------------------ */

import { useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import { AiLockedError, runWriting, type Engine, type WritingResult } from '../ai/client'
import { withAi } from '../ai/gate'
import { getSelectionOffsets, plainText, sanitizeInline, setCaret, textLength } from '../lib/richtext'
import { useDoc } from '../state/doc'
import { useStore } from '../state/store'
import type { DocBlock } from '../types'
import { IconClose, IconSend, IconSparkle } from '../ui/Icons'
import { blocksFromText } from './blockTypes'

/* ------------------------------ where ------------------------------ */

interface Selected {
  blockId: string
  start: number
  end: number
  text: string
}

interface Target {
  /** The block the answer goes after; null for the end of the document. */
  anchorId: string | null
  /** Set when asked about selected text, which the answer can replace. */
  selection: Selected | null
}

interface DocAiState {
  target: Target | null
  /** Bumped on every open, so reopening in the same place refocuses. */
  nonce: number
  open: (target: Target) => void
  close: () => void
}

export const useDocAi = create<DocAiState>()((set) => ({
  target: null,
  nonce: 0,
  open: (target) => set((s) => ({ target, nonce: s.nonce + 1 })),
  close: () => set({ target: null }),
}))

const editableFor = (id: string) =>
  document.querySelector<HTMLElement>(`[data-doc-editable="${CSS.escape(id)}"]`)

/** Open the panel — or, on a plan without AI, the pricing card. */
export function openDocAi(target: Target) {
  if (!useStore.getState().canEdit()) return
  withAi(() => useDocAi.getState().open(target))
}

/**
 * Open it where the writer is: about their selection if they have one,
 * otherwise under the block holding their caret, otherwise at the end.
 */
export function openDocAiHere() {
  const sel = window.getSelection()
  const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null
  const start = range?.startContainer
  const el = start instanceof Element ? start : start?.parentElement
  const root = el?.closest<HTMLElement>('[data-doc-editable]') ?? null
  const blockId = root?.dataset.docEditable ?? null

  if (root && blockId && range && !range.collapsed && root.contains(range.endContainer)) {
    const offsets = getSelectionOffsets(root)
    const text = range.toString()
    if (offsets && text.trim()) {
      openDocAi({ anchorId: blockId, selection: { blockId, ...offsets, text } })
      return
    }
  }

  const fallback = useStore.getState().me.docBlock
  const blocks = useDoc.getState().blocks
  const anchorId = blockId ?? fallback ?? blocks[blocks.length - 1]?.id ?? null
  openDocAi({ anchorId, selection: null })
}

/* ---------------------------- the context ---------------------------- */

const MARKER = '[[AI: write here]]'

function inlineToMarkdown(html: string): string {
  const holder = document.createElement('template')
  holder.innerHTML = sanitizeInline(html)
  const walk = (node: Node): string => {
    let out = ''
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.textContent ?? ''
        continue
      }
      const el = child as HTMLElement
      const inner = walk(el)
      switch (el.tagName) {
        case 'BR': out += '\n'; break
        case 'B': out += `**${inner}**`; break
        case 'I': out += `*${inner}*`; break
        case 'S': out += `~~${inner}~~`; break
        case 'CODE': out += `\`${inner}\``; break
        case 'A': out += `[${inner}](${el.getAttribute('href') ?? ''})`; break
        default: out += inner
      }
    }
    return out
  }
  return walk(holder.content)
}

/** The document as markdown, with a marker where the answer will go. */
export function docToMarkdown(blocks: DocBlock[], anchorId: string | null): string {
  const lines: string[] = []
  for (const b of blocks) {
    const pad = '  '.repeat(b.indent ?? 0)
    const text = inlineToMarkdown(b.html)
    switch (b.type) {
      case 'h1': lines.push(`# ${text}`); break
      case 'h2': lines.push(`## ${text}`); break
      case 'h3': lines.push(`### ${text}`); break
      case 'bullet':
      case 'toggle': lines.push(`${pad}- ${text}`); break
      case 'numbered': lines.push(`${pad}1. ${text}`); break
      case 'todo': lines.push(`${pad}- [${b.checked ? 'x' : ' '}] ${text}`); break
      case 'quote': lines.push(`> ${text}`); break
      case 'callout': lines.push(`> ${b.icon ?? '💡'} ${text}`); break
      case 'code': lines.push('```', plainText(b.html), '```'); break
      case 'divider': lines.push('---'); break
      default: lines.push(`${pad}${text}`)
    }
    if (b.id === anchorId) lines.push(MARKER)
  }
  if (anchorId === null) lines.push(MARKER)
  return lines.join('\n')
}

/* ------------------------------ the asks ------------------------------ */

interface Action {
  label: string
  prompt: string
  /** Put the words in the box for the writer to finish instead of sending. */
  prefill?: boolean
}

const WRITE_ACTIONS: Action[] = [
  { label: 'Continue writing', prompt: 'Continue writing from the marker, in the same voice. One or two paragraphs.' },
  { label: 'Summarise', prompt: 'Summarise this document: one short paragraph, then the key points as bullets.' },
  { label: 'Find action items', prompt: 'List the action items in this document as to-dos, naming owners where the document does.' },
  { label: 'Draft an outline', prompt: 'Draft an outline for this document from its title and contents: headings with short bullets under each.' },
  { label: 'Brainstorm ideas…', prompt: 'Brainstorm ideas about ', prefill: true },
]

const EDIT_ACTIONS: Action[] = [
  { label: 'Improve writing', prompt: 'Improve the writing of the selection: clearer and tighter, same meaning.' },
  { label: 'Fix spelling & grammar', prompt: 'Fix spelling and grammar in the selection. Change nothing else.' },
  { label: 'Make shorter', prompt: 'Make the selection shorter, keeping what matters.' },
  { label: 'Make longer', prompt: 'Expand the selection with a little more detail, in the same voice.' },
  { label: 'Simplify', prompt: 'Rewrite the selection in simpler, plainer language.' },
  { label: 'More professional', prompt: 'Rewrite the selection in a more professional tone.' },
  { label: 'Translate to…', prompt: 'Translate the selection to ', prefill: true },
]

const ENGINE_LABELS: Record<Engine, string> = { local: 'Built-in', claude: 'Claude', openai: 'OpenAI' }

/* ------------------------------ keeping it ------------------------------ */

function focusEnd(id: string | undefined) {
  if (id) useDoc.getState().requestFocus(id, 'end')
}

/** Put the answer after the anchor — or in place of it, if the anchor is an empty line. */
function insertBelow(anchorId: string | null, made: Partial<DocBlock>[]) {
  const doc = useDoc.getState()
  const anchor = anchorId ? doc.blocks.find((b) => b.id === anchorId) : undefined
  const after = anchor ? anchor.id : (doc.blocks[doc.blocks.length - 1]?.id ?? null)
  const blocks = doc.insertBlocks(after, made)
  if (anchor && anchor.type === 'p' && !plainText(anchor.html).trim()) doc.removeBlock(anchor.id)
  focusEnd(blocks[blocks.length - 1]?.id)
}

/** Swap the selected words for the answer, keeping the browser's undo where possible. */
function replaceSelection(selection: Selected, made: Partial<DocBlock>[]) {
  const doc = useDoc.getState()
  const node = editableFor(selection.blockId)
  const current = node ? plainText(sanitizeInline(node.innerHTML)) : ''

  // Someone else edited the block meanwhile: the offsets no longer point at
  // the words that were asked about, so add the answer below instead.
  if (!node || current.slice(selection.start, selection.end) !== selection.text) {
    insertBelow(selection.blockId, made)
    return
  }

  const whole = selection.start === 0 && selection.end === textLength(node)
  if (made.length > 1 && whole) {
    const [first, ...rest] = made
    doc.updateBlock(selection.blockId, { ...first, html: first.html ?? '' })
    const blocks = doc.insertBlocks(selection.blockId, rest)
    focusEnd(blocks[blocks.length - 1]?.id)
    return
  }

  node.focus()
  setCaret(node, selection.start, selection.end)
  if (made.length === 1) {
    document.execCommand('insertHTML', false, made[0].html ?? '')
    return
  }
  // Several blocks for part of a line: the words go, the blocks follow it.
  document.execCommand('delete')
  insertBelow(selection.blockId, made)
}

/* ------------------------------ the panel ------------------------------ */

export function DocAiPanel() {
  const target = useDocAi((s) => s.target)
  const nonce = useDocAi((s) => s.nonce)
  const close = useDocAi((s) => s.close)
  const boardName = useStore((s) => s.boardName)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<WritingResult | null>(null)
  const [lastPrompt, setLastPrompt] = useState('')
  const [error, setError] = useState<string | null>(null)
  /** Answers that arrive after the panel moved on are dropped. */
  const request = useRef(0)

  useEffect(() => {
    setValue('')
    setResult(null)
    setError(null)
    setBusy(false)
    request.current++
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  }, [nonce])

  const preview = useMemo(
    () => (result ? blocksFromText(result.text, { markdown: true }) : []),
    [result],
  )

  if (!target) return null
  const selection = target.selection

  const dismiss = () => {
    request.current++
    close()
    const back = selection?.blockId ?? target.anchorId
    if (back) useDoc.getState().requestFocus(back, 'end')
  }

  const submit = async (raw?: string) => {
    const typed = (raw ?? value).trim()
    if (!typed || busy) return
    // A follow-up with a draft on screen is an edit of that draft.
    const prompt = result
      ? `Here is your previous draft:\n\n${result.text}\n\nRevise it: ${typed}. Answer with the full revised text.`
      : typed

    const mine = ++request.current
    setBusy(true)
    setError(null)
    setLastPrompt(typed)
    setValue('')
    try {
      const answer = await runWriting({
        prompt,
        title: boardName,
        document: docToMarkdown(useDoc.getState().blocks, target.anchorId),
        selection: selection?.text,
      })
      if (mine === request.current) setResult(answer)
    } catch (e) {
      if (mine !== request.current) return
      if (e instanceof AiLockedError && e.reason === 'plan') {
        close()
        withAi(() => {})
        return
      }
      setError((e as Error).message)
    } finally {
      if (mine === request.current) {
        setBusy(false)
        requestAnimationFrame(() => inputRef.current?.focus())
      }
    }
  }

  const run = (action: Action) => {
    if (action.prefill) {
      setValue(action.prompt)
      inputRef.current?.focus()
      return
    }
    void submit(action.prompt)
  }

  const retry = () => {
    const prompt = lastPrompt
    setResult(null)
    void submit(prompt)
  }

  const keep = (mode: 'insert' | 'replace') => {
    if (!preview.length) return
    close()
    if (mode === 'replace' && selection) replaceSelection(selection, preview)
    else insertBelow(selection?.blockId ?? target.anchorId, preview)
  }

  const actions = selection ? EDIT_ACTIONS : WRITE_ACTIONS

  return (
    <div
      ref={panelRef}
      data-interactive
      data-doc-ai
      className="doc-ai rise my-2"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // Keys typed here belong to the panel, not the canvas or the block.
        e.stopPropagation()
        if (e.key === 'Escape') {
          e.preventDefault()
          dismiss()
        }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && result) {
          e.preventDefault()
          keep(selection ? 'replace' : 'insert')
        }
      }}
    >
      {selection && !result && (
        <div className="doc-ai-quote">
          <span className="doc-ai-label">Selected</span>
          <span className="line-clamp-2">{selection.text}</span>
        </div>
      )}

      {result && (
        <div className="doc-ai-result">
          <div className="thin-scroll max-h-[360px] overflow-y-auto">
            <DraftPreview blocks={preview} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {selection && (
              <button className="doc-ai-btn doc-ai-btn-primary" onClick={() => keep('replace')}>
                Replace selection
              </button>
            )}
            <button
              className={`doc-ai-btn ${selection ? '' : 'doc-ai-btn-primary'}`}
              onClick={() => keep('insert')}
            >
              {selection ? 'Insert below' : 'Insert'}
            </button>
            <button className="doc-ai-btn" onClick={retry} disabled={busy}>
              Try again
            </button>
            <button className="doc-ai-btn" onClick={dismiss}>
              Discard
            </button>
            <span className="ml-auto text-[10.5px] text-[var(--color-ink-400)]">
              {ENGINE_LABELS[result.engine]} · AI can make mistakes
            </span>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 px-2 py-1.5">
        <span
          className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--color-on-brand)] ${busy ? 'ai-thinking' : ''}`}
          style={busy ? undefined : { background: 'var(--color-brand-500)' }}
        >
          <IconSparkle size={13} />
        </span>
        <input
          ref={inputRef}
          data-typing
          value={value}
          disabled={busy}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
              e.preventDefault()
              void submit()
            }
          }}
          placeholder={
            busy
              ? 'Writing…'
              : result
                ? 'Tell AI what to change…'
                : selection
                  ? 'Ask AI to edit or explain the selection…'
                  : 'Ask AI to write anything…'
          }
          className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--color-ink-900)] outline-none placeholder:text-[var(--color-ink-400)] disabled:opacity-60"
        />
        <button
          onClick={() => void submit()}
          disabled={busy || !value.trim()}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--color-brand-500)] text-[var(--color-on-brand)] transition hover:bg-[var(--color-brand-600)] disabled:opacity-35"
          title="Send (Enter)"
        >
          <IconSend size={14} />
        </button>
        <button
          onClick={dismiss}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
          title="Close (Esc)"
        >
          <IconClose size={14} />
        </button>
      </div>

      {error && <p className="px-3 pb-2.5 text-[12px] text-rose-500">{error}</p>}

      {!result && !busy && (
        <div className="flex flex-wrap gap-1.5 border-t border-[var(--color-line)] px-2.5 py-2">
          {actions.map((a) => (
            <button key={a.label} className="doc-ai-chip" onClick={() => run(a)}>
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The draft as it will look, without being editable or in the document yet. */
function DraftPreview({ blocks }: { blocks: Partial<DocBlock>[] }) {
  let n = 0
  return (
    <div className="doc-ai-preview">
      {blocks.map((b, i) => {
        n = b.type === 'numbered' ? n + 1 : 0
        const html = { __html: sanitizeInline(b.html ?? '') }
        const pad = { paddingLeft: (b.indent ?? 0) * 22 }
        switch (b.type) {
          case 'h1': return <h1 key={i} dangerouslySetInnerHTML={html} />
          case 'h2': return <h2 key={i} dangerouslySetInnerHTML={html} />
          case 'h3': return <h3 key={i} dangerouslySetInnerHTML={html} />
          case 'bullet':
            return <p key={i} className="doc-ai-li" style={pad}><span className="doc-ai-mark">•</span><span dangerouslySetInnerHTML={html} /></p>
          case 'numbered':
            return <p key={i} className="doc-ai-li" style={pad}><span className="doc-ai-mark">{n}.</span><span dangerouslySetInnerHTML={html} /></p>
          case 'todo':
            return <p key={i} className="doc-ai-li" style={pad}><span className="doc-ai-mark">{b.checked ? '☑' : '☐'}</span><span dangerouslySetInnerHTML={html} /></p>
          case 'quote': return <blockquote key={i} dangerouslySetInnerHTML={html} />
          case 'code': return <pre key={i} dangerouslySetInnerHTML={html} />
          case 'divider': return <hr key={i} />
          default: return <p key={i} dangerouslySetInnerHTML={html} />
        }
      })}
    </div>
  )
}
