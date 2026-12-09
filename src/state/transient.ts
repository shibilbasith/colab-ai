import { create } from 'zustand'
import type { BlockKind, Point } from '../types'
import type { Box } from '../lib/math'
import type { AiSkeleton } from '../ai/skeleton'

/**
 * Short-lived interaction state. Kept out of the main store so it never lands
 * in history, persistence or the collaboration payload.
 */
interface TransientState {
  /** Elements under the eraser this stroke — ghosted, deleted on release. */
  erasing: string[]
  marquee: Box | null
  /** Space held: temporary hand tool. */
  spacePan: boolean
  /** Which analytics block the next click will drop. */
  pendingBlock: BlockKind | null
  /** The glyph the emoji tool will stamp on its next click. */
  pendingEmoji: string | null
  /** Live pointer position in world space, for the comment placement hint. */
  pointer: Point | null
  /** Blocks the user is dragging — suppresses their expensive inner rendering. */
  dragging: boolean
  /** World-space alignment guides shown while a snap is engaged. */
  snapV: number[]
  snapH: number[]
  /** The Ask AI panel above the toolbar — opened from the toolbar button or ⌘/. */
  aiOpen: boolean
  /** The space an AI command in flight has claimed, drawn as a loading skeleton. */
  aiSkeleton: AiSkeleton | null
  /**
   * A passing line of feedback at the foot of the board — what a paste made,
   * what an export wrote. Says what happened when the result is off-screen or
   * partial; never used for anything the canvas already shows plainly.
   */
  notice: string | null

  /** Where the right-click menu is open, in screen and world space. */
  contextMenu: { screen: Point; world: Point } | null
  /**
   * The AI's last change, waiting for a keep or a discard. `before`/`after`
   * are the history depth either side of it, so a discard can step back
   * exactly that far — and knows not to once anyone has done anything since.
   */
  aiReview: { ids: string[]; before: number; after: number; summary: string } | null
  setErasing: (ids: string[]) => void
  setMarquee: (box: Box | null) => void
  setSpacePan: (on: boolean) => void
  setPendingBlock: (kind: BlockKind | null) => void
  setPendingEmoji: (emoji: string | null) => void
  setPointer: (p: Point | null) => void
  setDragging: (on: boolean) => void
  setSnap: (vertical: number[], horizontal: number[]) => void
  setAiOpen: (open: boolean) => void
  toggleAi: () => void
  setAiSkeleton: (skeleton: AiSkeleton | null) => void
  setNotice: (notice: string | null) => void
  setContextMenu: (menu: { screen: Point; world: Point } | null) => void
  setAiReview: (review: TransientState['aiReview']) => void
}

export const useTransient = create<TransientState>()((set) => ({
  erasing: [],
  marquee: null,
  spacePan: false,
  pendingBlock: null,
  pendingEmoji: null,
  pointer: null,
  dragging: false,
  snapV: [],
  snapH: [],
  aiOpen: false,
  aiSkeleton: null,
  notice: null,
  contextMenu: null,
  aiReview: null,

  setErasing: (erasing) => set({ erasing }),
  setMarquee: (marquee) => set({ marquee }),
  setSpacePan: (spacePan) => set({ spacePan }),
  setPendingBlock: (pendingBlock) => set({ pendingBlock }),
  setPendingEmoji: (pendingEmoji) => set({ pendingEmoji }),
  setPointer: (pointer) => set({ pointer }),
  setDragging: (dragging) => set({ dragging }),
  setSnap: (snapV, snapH) => set({ snapV, snapH }),
  setAiOpen: (aiOpen) => set({ aiOpen }),
  toggleAi: () => set((s) => ({ aiOpen: !s.aiOpen })),
  setAiSkeleton: (aiSkeleton) => set({ aiSkeleton }),
  setNotice: (notice) => set({ notice }),
  setContextMenu: (contextMenu) => set({ contextMenu }),
  setAiReview: (aiReview) => set({ aiReview }),
}))
