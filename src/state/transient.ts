import { create } from 'zustand'
import type { BlockKind, Point } from '../types'
import type { Box } from '../lib/math'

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
  /** Live pointer position in world space, for the comment placement hint. */
  pointer: Point | null
  /** Blocks the user is dragging — suppresses their expensive inner rendering. */
  dragging: boolean
  /** World-space alignment guides shown while a snap is engaged. */
  snapV: number[]
  snapH: number[]
  /** The Ask AI panel above the toolbar — opened from the toolbar button or ⌘/. */
  aiOpen: boolean

  setErasing: (ids: string[]) => void
  setMarquee: (box: Box | null) => void
  setSpacePan: (on: boolean) => void
  setPendingBlock: (kind: BlockKind | null) => void
  setPointer: (p: Point | null) => void
  setDragging: (on: boolean) => void
  setSnap: (vertical: number[], horizontal: number[]) => void
  setAiOpen: (open: boolean) => void
  toggleAi: () => void
}

export const useTransient = create<TransientState>()((set) => ({
  erasing: [],
  marquee: null,
  spacePan: false,
  pendingBlock: null,
  pointer: null,
  dragging: false,
  snapV: [],
  snapH: [],
  aiOpen: false,

  setErasing: (erasing) => set({ erasing }),
  setMarquee: (marquee) => set({ marquee }),
  setSpacePan: (spacePan) => set({ spacePan }),
  setPendingBlock: (pendingBlock) => set({ pendingBlock }),
  setPointer: (pointer) => set({ pointer }),
  setDragging: (dragging) => set({ dragging }),
  setSnap: (snapV, snapH) => set({ snapV, snapH }),
  setAiOpen: (aiOpen) => set({ aiOpen }),
  toggleAi: () => set((s) => ({ aiOpen: !s.aiOpen })),
}))
