/* ------------------------------------------------------------------ *
 * The written document that sits beside the canvas.
 *
 * Kept apart from the canvas store: it has its own sync channel (docOps),
 * its own undo (the browser's, per paragraph) and none of the camera,
 * selection or tool state the canvas lives on. What it shares is identity
 * and permission, which it reads from the main store.
 * ------------------------------------------------------------------ */

import { create } from 'zustand'
import { uid } from '../lib/id'
import type { DocBlock, DocBlockType } from '../types'
import { useStore } from './store'

/** Canvas only, document only, or the two side by side. Personal, never synced. */
export type DocView = 'canvas' | 'both' | 'doc'

const VIEW_KEY = 'colab-ai:doc-view'
const SPLIT_KEY = 'colab-ai:doc-split'

export const SPLIT_MIN = 0.22
export const SPLIT_MAX = 0.72

/** Where the caret should go once a block has rendered. */
export interface FocusRequest {
  id: string
  offset: number | 'start' | 'end'
  nonce: number
}

interface DocState {
  blocks: DocBlock[]
  view: DocView
  /** Share of the width the document takes in the split view. */
  split: number
  focus: FocusRequest | null
  /**
   * Toggles this person has folded. Personal, never synced: one reader
   * collapsing a section should not fold it shut for everyone else.
   */
  collapsed: Record<string, true>

  setView: (view: DocView) => void
  setSplit: (split: number) => void
  requestFocus: (id: string, offset?: FocusRequest['offset']) => void
  clearFocus: () => void
  setCollapsed: (id: string, collapsed: boolean) => void

  updateBlock: (id: string, patch: Partial<Omit<DocBlock, 'id'>>) => void
  /** Insert after `afterId` (or at the top when null) and return the new block. */
  insertBlock: (afterId: string | null, init?: Partial<Omit<DocBlock, 'id'>>) => DocBlock
  /** Insert several, in order, after `afterId`. */
  insertBlocks: (afterId: string | null, inits: Partial<Omit<DocBlock, 'id'>>[]) => DocBlock[]
  removeBlock: (id: string) => void
  moveBlock: (id: string, toIndex: number) => void
  duplicateBlock: (id: string) => DocBlock | null
}

function load<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    const parsed: unknown = JSON.parse(raw)
    return valid(parsed) ? parsed : fallback
  } catch {
    return fallback
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode or full — the preference just will not stick */
  }
}

const isView = (v: unknown): v is DocView => v === 'canvas' || v === 'both' || v === 'doc'
const isSplit = (v: unknown): v is number => typeof v === 'number' && v >= SPLIT_MIN && v <= SPLIT_MAX

const stamp = () => ({ author: useStore.getState().me.id, updatedAt: Date.now() })

export function makeBlock(init: Partial<Omit<DocBlock, 'id'>> = {}): DocBlock {
  const type: DocBlockType = init.type ?? 'p'
  return {
    id: uid('blk'),
    type,
    html: init.html ?? '',
    ...(type === 'todo' ? { checked: init.checked ?? false } : {}),
    ...(init.icon ? { icon: init.icon } : {}),
    ...(init.indent ? { indent: init.indent } : {}),
    ...stamp(),
  }
}

/** Nothing reaches the document without write access; the server holds that line too. */
const writable = () => useStore.getState().canEdit()

export const useDoc = create<DocState>()((set, get) => ({
  blocks: [],
  view: load(VIEW_KEY, 'both', isView),
  split: load(SPLIT_KEY, 0.42, isSplit),
  focus: null,
  collapsed: {},

  setView: (view) => {
    save(VIEW_KEY, view)
    set({ view })
  },

  setSplit: (split) => {
    const next = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, split))
    save(SPLIT_KEY, next)
    set({ split: next })
  },

  requestFocus: (id, offset = 'end') =>
    set({ focus: { id, offset, nonce: Math.random() } }),
  clearFocus: () => set({ focus: null }),

  setCollapsed: (id, collapsed) =>
    set((s) => {
      if (!!s.collapsed[id] === collapsed) return s
      const next = { ...s.collapsed }
      if (collapsed) next[id] = true
      else delete next[id]
      return { collapsed: next }
    }),

  updateBlock: (id, patch) => {
    if (!writable()) return
    set((s) => ({
      blocks: s.blocks.map((b) => {
        if (b.id !== id) return b
        const next: DocBlock = { ...b, ...patch, ...stamp() }
        if (next.type !== 'todo') delete next.checked
        else next.checked ??= false
        if (!next.indent) delete next.indent
        return next
      }),
    }))
  },

  insertBlock: (afterId, init) => get().insertBlocks(afterId, [init ?? {}])[0],

  insertBlocks: (afterId, inits) => {
    const made = inits.map(makeBlock)
    if (!writable()) return made
    set((s) => {
      const at = afterId === null ? 0 : s.blocks.findIndex((b) => b.id === afterId) + 1
      const index = at <= 0 && afterId !== null ? s.blocks.length : at
      const blocks = [...s.blocks]
      blocks.splice(index, 0, ...made)
      return { blocks }
    })
    return made
  },

  removeBlock: (id) => {
    if (!writable()) return
    set((s) => ({ blocks: s.blocks.filter((b) => b.id !== id) }))
  },

  moveBlock: (id, toIndex) => {
    if (!writable()) return
    set((s) => {
      const from = s.blocks.findIndex((b) => b.id === id)
      if (from < 0) return s
      // A block travels with everything nested under it.
      const end = subtreeEnd(s.blocks, from)
      if (toIndex > from && toIndex <= end) return s
      const blocks = [...s.blocks]
      const moved = blocks.splice(from, end - from)
      // The target index was measured with the blocks still in place.
      const to = Math.max(0, Math.min(blocks.length, toIndex > from ? toIndex - moved.length : toIndex))
      if (to === from) return s
      blocks.splice(to, 0, ...moved)
      return { blocks }
    })
  },

  duplicateBlock: (id) => {
    const source = get().blocks.find((b) => b.id === id)
    if (!source || !writable()) return null
    const copy: Partial<DocBlock> = { ...source }
    delete copy.id
    // After its children, so the copy does not adopt them.
    const blocks = get().blocks
    const last = blocks[subtreeEnd(blocks, blocks.indexOf(source)) - 1]
    return get().insertBlock(last.id, copy)
  },
}))

/** Index just past the last block nested under `blocks[index]`. */
export function subtreeEnd(blocks: DocBlock[], index: number): number {
  const depth = blocks[index]?.indent ?? 0
  let end = index + 1
  while (end < blocks.length && (blocks[end].indent ?? 0) > depth) end++
  return end
}

/** The blocks a reader can see, with folded toggles' children left out. */
export function visibleBlocks(blocks: DocBlock[], collapsed: Record<string, true>): DocBlock[] {
  const out: DocBlock[] = []
  for (let i = 0; i < blocks.length; i++) {
    out.push(blocks[i])
    if (blocks[i].type === 'toggle' && collapsed[blocks[i].id]) i = subtreeEnd(blocks, i) - 1
  }
  return out
}

/** The number shown beside a numbered item: its position in its own run. */
export function listNumbers(blocks: DocBlock[]): Map<string, number> {
  const out = new Map<string, number>()
  const counters: number[] = []
  for (const b of blocks) {
    const depth = b.indent ?? 0
    if (b.type !== 'numbered') {
      // A paragraph ends every list; another list item ends the run at its own depth.
      counters.length = b.type === 'bullet' || b.type === 'todo' || b.type === 'toggle' ? depth : 0
      continue
    }
    counters.length = depth + 1
    counters[depth] = (counters[depth] ?? 0) + 1
    out.set(b.id, counters[depth])
  }
  return out
}
