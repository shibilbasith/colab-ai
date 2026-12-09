import { create } from 'zustand'
import type { Engine } from '../ai/client'
import { PEER_COLORS, STICKY_COLORS } from '../lib/colors'
import { uid } from '../lib/id'
import { rotatedBounds, unionBox } from '../lib/math'
import type {
  Camera,
  CanvasElement,
  CommentThread,
  HistoryEntry,
  Peer,
  Point,
  Role,
  Tool,
} from '../types'
import {
  applyTheme,
  loadTheme,
  resolveTheme,
  saveTheme,
  type Resolved,
  type Theme,
} from '../lib/theme'
import {
  loadPattern,
  savePattern,
  type CanvasPattern,
  type DrawnPattern,
} from '../lib/background'
import { DEFAULT_STYLE, type ShapeStyle } from './factories'
import { rerouteArrows } from '../canvas/bindings'

export type RightPanel = 'none' | 'comments' | 'history' | 'share'
export type Connection = 'connecting' | 'online' | 'offline'

export interface AiMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: number
  /** Which engine answered — surfaced so nobody mistakes local for a model. */
  engine?: Engine
  elementIds?: string[]
}

/**
 * Why the command bar is closed. `upgrade` says Premium would open it: always
 * for `plan`, and for `quota` when the allowance used up was Free's taster.
 */
export interface AiLock {
  reason: 'plan' | 'quota'
  message: string
  upgrade?: boolean
}

const HISTORY_LIMIT = 80
const PEER_TIMEOUT = 12_000

export interface AppState {
  /* ------------------------------- document ------------------------------ */
  boardName: string
  breadcrumb: string
  elements: CanvasElement[]
  comments: CommentThread[]

  /* -------------------------------- viewport ----------------------------- */
  camera: Camera
  viewport: { w: number; h: number }

  /* ------------------------------ interaction ---------------------------- */
  tool: Tool
  toolLocked: boolean
  selection: string[]
  editingId: string | null
  hoveredId: string | null
  /** Which element a pending arrow would bind to; drives the snap halo. */
  bindingCandidate: string | null

  /* --------------------------------- style ------------------------------- */
  style: ShapeStyle
  stickyColor: string

  /* ---------------------------------- ui --------------------------------- */
  /** Which backdrop the canvas draws. Personal, never synced. */
  canvasPattern: CanvasPattern
  /** The mesh the backdrop returns to once it is switched back on. */
  lastPattern: DrawnPattern
  showStylePanel: boolean
  /** The user's choice. Personal, never synced — two peers can differ. */
  theme: Theme
  /** What `theme` currently means, with `system` already resolved. */
  resolvedTheme: Resolved
  rightPanel: RightPanel
  activeThreadId: string | null

  /* -------------------------------- history ------------------------------ */
  past: HistoryEntry[]
  future: HistoryEntry[]

  /* ----------------------------- collaboration --------------------------- */
  me: Peer
  peers: Record<string, Peer>
  /** Decided by the server per board, not by the person sitting here. */
  role: Role
  connection: Connection
  /** The board this session is attached to, from the sync server's `init`. */
  boardId: string | null
  /** Set when the server refused a write the UI thought was allowed. */
  denied: 'read_only' | 'no_comments' | null
  /**
   * The peer whose view this camera is tracking. Any camera move of our own
   * lets go of it — the follow controller writes the camera directly, so it
   * does not trip that.
   */
  following: string | null

  /* ---------------------------------- ai --------------------------------- */
  aiBusy: boolean
  aiMessages: AiMessage[]
  aiAvailable: boolean
  /**
   * Why the command bar is not usable, when it is not. `plan` means this
   * account has no AI at all. `quota` means the month's allowance is spent —
   * a paid one, with nothing to sell, or Free's taster, which `upgrade` marks.
   */
  aiLock: AiLock | null

  /* -------------------------------- actions ------------------------------ */
  setTool: (tool: Tool) => void
  setToolLocked: (locked: boolean) => void
  setCamera: (camera: Camera) => void
  setViewport: (w: number, h: number) => void
  zoomBy: (factor: number, anchor?: Point) => void
  zoomTo: (zoom: number) => void
  zoomToFit: (ids?: string[], padding?: number) => void
  resetView: () => void

  pushHistory: (label: string) => void
  undo: () => void
  redo: () => void
  restore: (entryId: string) => void

  addElements: (els: CanvasElement[], opts?: { select?: boolean; label?: string }) => void
  updateElement: (id: string, patch: Partial<CanvasElement>) => void
  updateElements: (patches: { id: string; patch: Partial<CanvasElement> }[]) => void
  replaceElements: (els: CanvasElement[]) => void
  deleteElements: (ids: string[]) => void

  setSelection: (ids: string[]) => void
  toggleSelection: (id: string) => void
  selectAll: () => void
  clearSelection: () => void
  setEditing: (id: string | null) => void
  setHovered: (id: string | null) => void
  setBindingCandidate: (id: string | null) => void

  groupSelection: () => void
  ungroupSelection: () => void
  reorder: (dir: 'front' | 'back' | 'forward' | 'backward') => void
  duplicateSelection: (offset?: number) => void
  align: (edge: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom') => void
  distribute: (axis: 'x' | 'y') => void

  setStyle: (patch: Partial<ShapeStyle>) => void
  setStickyColor: (color: string) => void
  applyStyleToSelection: (patch: Partial<ShapeStyle>) => void

  setCanvasPattern: (pattern: CanvasPattern) => void
  /** Flip the backdrop off, or back to whichever mesh was last chosen. */
  toggleGrid: () => void
  setTheme: (theme: Theme) => void
  /** Re-resolve after the OS preference changes while on `system`. */
  syncSystemTheme: () => void
  setStylePanel: (open: boolean) => void
  setRightPanel: (panel: RightPanel) => void
  setActiveThread: (id: string | null) => void

  addThread: (thread: CommentThread) => void
  addReply: (threadId: string, body: string, mentions?: string[]) => void
  resolveThread: (threadId: string, resolved: boolean) => void
  deleteThread: (threadId: string) => void

  /** Applied from the sync server's `init`; never chosen locally. */
  setRole: (role: Role) => void
  setMe: (patch: Partial<Peer>) => void
  renameMe: (name: string) => void
  setConnection: (status: Connection) => void
  setDenied: (reason: 'read_only' | 'no_comments' | null) => void
  setFollowing: (peerId: string | null) => void
  upsertPeer: (peer: Peer) => void
  removePeer: (id: string) => void
  prunePeers: () => void

  setAiBusy: (busy: boolean) => void
  setAiAvailable: (available: boolean) => void
  setAiLock: (lock: AiLock | null) => void
  pushAiMessage: (msg: AiMessage) => void

  /** True when the current role may mutate the document. */
  canEdit: () => boolean
  canComment: () => boolean
  elementById: (id: string) => CanvasElement | undefined
  selectedElements: () => CanvasElement[]
}

// A placeholder identity until someone types their own name in the share panel.

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

/**
 * A placeholder until the sync server's `init` says who we actually are.
 * Nothing is invented here any more: the name, colour and role that other
 * people see are all decided server-side from the session, so a client can
 * neither rename itself into someone else nor promote itself to editor.
 */
function pendingSelf(): Peer {
  return {
    id: 'pending',
    userId: 'pending',
    name: '',
    color: PEER_COLORS[0],
    initials: '',
    role: 'viewer',
    cursor: null,
    selection: [],
    tool: 'select',
    lastSeen: Date.now(),
  }
}

const clampZoom = (z: number) => Math.min(8, Math.max(0.05, z))

// Read and stamp before the first paint, so there is no flash of the wrong theme.
const initialTheme = loadTheme()
applyTheme(initialTheme)

const initialPattern = loadPattern()

export const useStore = create<AppState>()((set, get) => ({
  boardName: 'MRR Q1 Analyses and branches',
  breadcrumb: 'Reports',
  elements: [],
  comments: [],

  camera: { x: -80, y: -60, zoom: 1 },
  viewport: { w: 1440, h: 900 },

  tool: 'select',
  toolLocked: false,
  selection: [],
  editingId: null,
  hoveredId: null,
  bindingCandidate: null,

  style: { ...DEFAULT_STYLE },
  stickyColor: STICKY_COLORS[0],

  canvasPattern: initialPattern,
  lastPattern: initialPattern === 'plain' ? 'grid' : initialPattern,
  showStylePanel: true,
  theme: initialTheme,
  resolvedTheme: resolveTheme(initialTheme),
  rightPanel: 'none',
  activeThreadId: null,

  past: [],
  future: [],

  me: pendingSelf(),
  peers: {},
  role: 'editor',
  connection: 'connecting',
  boardId: null,
  denied: null,
  following: null,

  aiBusy: false,
  aiMessages: [],
  aiAvailable: false,
  aiLock: null,

  /* -------------------------------- viewport ----------------------------- */

  setTool: (tool) =>
    set((s) => ({
      tool,
      // Leaving the select tool drops the marquee selection but keeps editing intact.
      selection: tool === 'select' ? s.selection : [],
      editingId: null,
      showStylePanel: tool === 'hand' ? s.showStylePanel : true,
    })),

  setToolLocked: (toolLocked) => set({ toolLocked }),
  setCamera: (camera) => set({ camera: { ...camera, zoom: clampZoom(camera.zoom) }, following: null }),
  setViewport: (w, h) => set({ viewport: { w, h } }),

  zoomBy: (factor, anchor) => {
    const { camera, viewport } = get()
    const zoom = clampZoom(camera.zoom * factor)
    const px = anchor?.x ?? viewport.w / 2
    const py = anchor?.y ?? viewport.h / 2
    // Keep the world point under the anchor pinned while the scale changes.
    const wx = px / camera.zoom + camera.x
    const wy = py / camera.zoom + camera.y
    set({ camera: { x: wx - px / zoom, y: wy - py / zoom, zoom }, following: null })
  },

  zoomTo: (zoom) => {
    const { camera, viewport } = get()
    const next = clampZoom(zoom)
    const cx = viewport.w / 2 / camera.zoom + camera.x
    const cy = viewport.h / 2 / camera.zoom + camera.y
    set({ camera: { x: cx - viewport.w / 2 / next, y: cy - viewport.h / 2 / next, zoom: next }, following: null })
  },

  zoomToFit: (ids, padding = 120) => {
    const { elements, viewport } = get()
    const pool = ids?.length ? elements.filter((e) => ids.includes(e.id)) : elements
    if (!pool.length) return
    const box = unionBox(pool.map(rotatedBounds))
    if (!box) return
    const zoom = clampZoom(
      Math.min((viewport.w - padding * 2) / box.w, (viewport.h - padding * 2) / box.h, 2),
    )
    set({
      camera: {
        x: box.x + box.w / 2 - viewport.w / 2 / zoom,
        y: box.y + box.h / 2 - viewport.h / 2 / zoom,
        zoom,
      },
      following: null,
    })
  },

  resetView: () => set({ camera: { x: -80, y: -60, zoom: 1 }, following: null }),

  /* -------------------------------- history ------------------------------ */

  pushHistory: (label) =>
    set((s) => ({
      past: [
        ...s.past.slice(-HISTORY_LIMIT + 1),
        {
          id: uid('h'),
          label,
          at: Date.now(),
          authorId: s.me.id,
          elements: s.elements,
        },
      ],
      future: [],
    })),

  undo: () =>
    set((s) => {
      const entry = s.past[s.past.length - 1]
      if (!entry) return s
      return {
        past: s.past.slice(0, -1),
        future: [
          ...s.future,
          { id: uid('h'), label: entry.label, at: Date.now(), authorId: s.me.id, elements: s.elements },
        ],
        elements: entry.elements,
        selection: s.selection.filter((id) => entry.elements.some((e) => e.id === id)),
        editingId: null,
      }
    }),

  redo: () =>
    set((s) => {
      const entry = s.future[s.future.length - 1]
      if (!entry) return s
      return {
        future: s.future.slice(0, -1),
        past: [
          ...s.past,
          { id: uid('h'), label: entry.label, at: Date.now(), authorId: s.me.id, elements: s.elements },
        ],
        elements: entry.elements,
        selection: s.selection.filter((id) => entry.elements.some((e) => e.id === id)),
        editingId: null,
      }
    }),

  restore: (entryId) => {
    const { past } = get()
    const entry = past.find((e) => e.id === entryId)
    if (!entry) return
    get().pushHistory('Restore version')
    set({ elements: entry.elements, selection: [], editingId: null })
  },

  /* ------------------------------- elements ------------------------------ */

  addElements: (els, opts = {}) => {
    if (!els.length) return
    get().pushHistory(opts.label ?? `Add ${els.length} item${els.length > 1 ? 's' : ''}`)
    set((s) => ({
      elements: [...s.elements, ...els],
      selection: opts.select === false ? s.selection : els.map((e) => e.id),
    }))
  },

  updateElement: (id, patch) =>
    set((s) => ({
      elements: s.elements.map((e) =>
        e.id === id ? ({ ...e, ...patch, updatedAt: Date.now(), author: s.me.id } as CanvasElement) : e,
      ),
    })),

  updateElements: (patches) =>
    set((s) => {
      if (!patches.length) return s
      const map = new Map(patches.map((p) => [p.id, p.patch]))
      return {
        elements: s.elements.map((e) => {
          const patch = map.get(e.id)
          return patch ? ({ ...e, ...patch, updatedAt: Date.now(), author: s.me.id } as CanvasElement) : e
        }),
      }
    }),

  replaceElements: (elements) => set({ elements }),

  deleteElements: (ids) => {
    if (!ids.length) return
    get().pushHistory(`Delete ${ids.length} item${ids.length > 1 ? 's' : ''}`)
    set((s) => ({
      elements: s.elements
        .filter((e) => !ids.includes(e.id))
        // Arrows lose their glue when the thing they pointed at disappears.
        .map((e) => {
          if (e.family !== 'shape') return e
          const startBinding = e.startBinding && ids.includes(e.startBinding.elementId) ? null : e.startBinding
          const endBinding = e.endBinding && ids.includes(e.endBinding.elementId) ? null : e.endBinding
          return startBinding === e.startBinding && endBinding === e.endBinding
            ? e
            : { ...e, startBinding, endBinding }
        }),
      selection: s.selection.filter((id) => !ids.includes(id)),
      comments: s.comments.map((c) =>
        c.elementId && ids.includes(c.elementId) ? { ...c, elementId: null } : c,
      ),
      editingId: null,
    }))
  },

  /* ------------------------------ selection ------------------------------ */

  setSelection: (selection) => set({ selection }),

  toggleSelection: (id) =>
    set((s) => ({
      selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id],
    })),

  selectAll: () => set((s) => ({ selection: s.elements.filter((e) => !e.locked).map((e) => e.id) })),
  clearSelection: () => set({ selection: [], editingId: null }),
  setEditing: (editingId) => set({ editingId }),
  setHovered: (hoveredId) => set({ hoveredId }),
  setBindingCandidate: (bindingCandidate) => set({ bindingCandidate }),

  /* ------------------------------- arrange ------------------------------- */

  groupSelection: () => {
    const { selection, elements } = get()
    if (selection.length < 2) return
    get().pushHistory('Group')
    const groupId = uid('group')
    set({
      elements: elements.map((e) => (selection.includes(e.id) ? { ...e, groupId } : e)),
    })
  },

  ungroupSelection: () => {
    const { selection, elements } = get()
    if (!selection.length) return
    get().pushHistory('Ungroup')
    set({ elements: elements.map((e) => (selection.includes(e.id) ? { ...e, groupId: null } : e)) })
  },

  reorder: (dir) => {
    const { selection, elements } = get()
    if (!selection.length) return
    get().pushHistory('Reorder')
    const picked = elements.filter((e) => selection.includes(e.id))
    const rest = elements.filter((e) => !selection.includes(e.id))

    if (dir === 'front') return set({ elements: [...rest, ...picked] })
    if (dir === 'back') return set({ elements: [...picked, ...rest] })

    // Step one slot at a time, walking in the direction of travel so a
    // multi-selection keeps its internal order.
    const next = [...elements]
    const indices = selection
      .map((id) => next.findIndex((e) => e.id === id))
      .sort((a, b) => (dir === 'forward' ? b - a : a - b))
    for (const i of indices) {
      const j = dir === 'forward' ? i + 1 : i - 1
      if (j < 0 || j >= next.length || selection.includes(next[j].id)) continue
      ;[next[i], next[j]] = [next[j], next[i]]
    }
    set({ elements: next })
  },

  duplicateSelection: (offset = 24) => {
    const { selection, elements } = get()
    if (!selection.length) return
    get().pushHistory('Duplicate')
    const groupRemap = new Map<string, string>()
    const clones = elements
      .filter((e) => selection.includes(e.id))
      .map((e) => {
        let groupId = e.groupId
        if (groupId) {
          if (!groupRemap.has(groupId)) groupRemap.set(groupId, uid('group'))
          groupId = groupRemap.get(groupId)!
        }
        return { ...e, id: uid(e.kind), x: e.x + offset, y: e.y + offset, groupId } as CanvasElement
      })
    set((s) => ({ elements: [...s.elements, ...clones], selection: clones.map((c) => c.id) }))
  },

  align: (edge) => {
    const { selection, elements } = get()
    if (selection.length < 2) return
    const picked = elements.filter((e) => selection.includes(e.id))
    const box = unionBox(picked.map(rotatedBounds))
    if (!box) return
    get().pushHistory('Align')
    set({
      elements: elements.map((e) => {
        if (!selection.includes(e.id)) return e
        switch (edge) {
          case 'left':
            return { ...e, x: box.x }
          case 'right':
            return { ...e, x: box.x + box.w - e.w }
          case 'centerX':
            return { ...e, x: box.x + (box.w - e.w) / 2 }
          case 'top':
            return { ...e, y: box.y }
          case 'bottom':
            return { ...e, y: box.y + box.h - e.h }
          case 'centerY':
            return { ...e, y: box.y + (box.h - e.h) / 2 }
        }
      }),
    })
  },

  distribute: (axis) => {
    const { selection, elements } = get()
    if (selection.length < 3) return
    const picked = elements
      .filter((e) => selection.includes(e.id))
      .sort((a, b) => (axis === 'x' ? a.x - b.x : a.y - b.y))
    const first = picked[0]
    const last = picked[picked.length - 1]
    const span =
      axis === 'x' ? last.x + last.w - first.x : last.y + last.h - first.y
    const used = picked.reduce((acc, e) => acc + (axis === 'x' ? e.w : e.h), 0)
    const gap = (span - used) / (picked.length - 1)
    get().pushHistory('Distribute')
    let cursor = axis === 'x' ? first.x : first.y
    const patch = new Map<string, number>()
    for (const e of picked) {
      patch.set(e.id, cursor)
      cursor += (axis === 'x' ? e.w : e.h) + gap
    }
    set({
      elements: elements.map((e) =>
        patch.has(e.id) ? { ...e, [axis]: patch.get(e.id)! } : e,
      ) as CanvasElement[],
    })
  },

  /* --------------------------------- style ------------------------------- */

  setStyle: (patch) => set((s) => ({ style: { ...s.style, ...patch } })),
  setStickyColor: (stickyColor) => set({ stickyColor }),

  applyStyleToSelection: (patch) => {
    const { selection, elements } = get()
    if (!selection.length) return
    get().pushHistory('Change style')
    const styled = elements.map((e) =>
      selection.includes(e.id) && e.family === 'shape' ? { ...e, ...patch } : e,
    ) as CanvasElement[]
    // Switching routing style rebuilds the path itself, not just how it paints.
    set({ elements: patch.arrowType ? rerouteArrows(styled, selection) : styled })
  },

  /* ----------------------------------- ui -------------------------------- */

  setCanvasPattern: (canvasPattern) => {
    savePattern(canvasPattern)
    set(canvasPattern === 'plain' ? { canvasPattern } : { canvasPattern, lastPattern: canvasPattern })
  },

  toggleGrid: () => {
    const s = get()
    s.setCanvasPattern(s.canvasPattern === 'plain' ? s.lastPattern : 'plain')
  },

  setTheme: (theme) => {
    saveTheme(theme)
    applyTheme(theme)
    set({ theme, resolvedTheme: resolveTheme(theme) })
  },

  syncSystemTheme: () =>
    set((s) => {
      if (s.theme !== 'system') return s
      const resolvedTheme = resolveTheme('system')
      return resolvedTheme === s.resolvedTheme ? s : { resolvedTheme }
    }),

  setStylePanel: (showStylePanel) => set({ showStylePanel }),
  setRightPanel: (rightPanel) => set((s) => ({ rightPanel: s.rightPanel === rightPanel ? 'none' : rightPanel })),
  setActiveThread: (activeThreadId) => set({ activeThreadId }),

  /* ------------------------------- comments ------------------------------ */

  addThread: (thread) => set((s) => ({ comments: [...s.comments, thread], activeThreadId: thread.id })),

  addReply: (threadId, body, mentions) =>
    set((s) => ({
      comments: s.comments.map((c) =>
        c.id === threadId
          ? {
              ...c,
              replies: [
                ...c.replies,
                {
                  id: uid('reply'),
                  authorId: s.me.id,
                  authorName: s.me.name,
                  body,
                  at: Date.now(),
                  ...(mentions?.length ? { mentions } : {}),
                },
              ],
            }
          : c,
      ),
    })),

  resolveThread: (threadId, resolved) =>
    set((s) => ({ comments: s.comments.map((c) => (c.id === threadId ? { ...c, resolved } : c)) })),

  deleteThread: (threadId) =>
    set((s) => ({
      comments: s.comments.filter((c) => c.id !== threadId),
      activeThreadId: s.activeThreadId === threadId ? null : s.activeThreadId,
    })),

  /* ----------------------------- collaboration --------------------------- */

  setRole: (role) => set((s) => ({ role, me: { ...s.me, role } })),
  setMe: (patch) => set((s) => ({ me: { ...s.me, ...patch } })),

  /** Mirrors a rename the account store has already persisted. */
  renameMe: (name) =>
    set((s) => {
      const trimmed = name.trim().slice(0, 120) || s.me.name
      return { me: { ...s.me, name: trimmed, initials: initials(trimmed), lastSeen: Date.now() } }
    }),

  setConnection: (connection) => set({ connection }),
  setDenied: (denied) => set({ denied }),
  setFollowing: (following) => set({ following }),
  upsertPeer: (peer) => set((s) => ({ peers: { ...s.peers, [peer.id]: peer } })),
  removePeer: (id) =>
    set((s) => {
      const peers = { ...s.peers }
      delete peers[id]
      return { peers, following: s.following === id ? null : s.following }
    }),

  prunePeers: () =>
    set((s) => {
      const now = Date.now()
      const peers = Object.fromEntries(
        Object.entries(s.peers).filter(([, p]) => now - p.lastSeen < PEER_TIMEOUT),
      )
      if (Object.keys(peers).length === Object.keys(s.peers).length) return s
      return { peers, following: s.following && peers[s.following] ? s.following : null }
    }),

  /* ---------------------------------- ai --------------------------------- */

  setAiBusy: (aiBusy) => set({ aiBusy }),
  setAiAvailable: (aiAvailable) => set({ aiAvailable }),
  setAiLock: (aiLock) => set({ aiLock }),
  pushAiMessage: (msg) => set((s) => ({ aiMessages: [...s.aiMessages, msg].slice(-60) })),

  /* -------------------------------- getters ------------------------------ */

  canEdit: () => get().role === 'editor' || get().role === 'owner',
  canComment: () => get().role !== 'viewer',
  elementById: (id) => get().elements.find((e) => e.id === id),
  selectedElements: () => {
    const { elements, selection } = get()
    return elements.filter((e) => selection.includes(e.id))
  },
}))

// Dev-only handle for debugging and end-to-end tests.
if (import.meta.env.DEV) {
  ;(globalThis as unknown as { __colab?: unknown }).__colab = useStore
}

/** Expand a selection to whole groups — clicking one member selects the set. */
export function expandGroups(elements: CanvasElement[], ids: string[]): string[] {
  const groups = new Set(
    ids.map((id) => elements.find((e) => e.id === id)?.groupId).filter((g): g is string => !!g),
  )
  if (!groups.size) return ids
  const out = new Set(ids)
  for (const el of elements) if (el.groupId && groups.has(el.groupId)) out.add(el.id)
  return [...out]
}
