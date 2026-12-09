/* ------------------------------------------------------------------ *
 * Live tables and charts, from the browser's side.
 *
 * Connecting happens here: the link is previewed through the server (which
 * does the fetching — see server/sources), and the rows it returns go onto
 * the block together with the source, as one undoable change. From then on
 * the board's room keeps it fresh; this only asks it to hurry.
 * ------------------------------------------------------------------ */

import { create } from 'zustand'
import type { TableData } from '../lib/csv'
import { api, ApiError } from '../lib/api'
import { patchFor, type DataSource, type SourceKind } from '../lib/datasource'
import { tableHeight } from '../lib/table'
import type { CanvasElement, ChartElement, TableElement } from '../types'
import { makeTable } from './factories'
import { findFreeSpot } from '../ai/ops'
import { serverNow } from './session'
import { useStore } from './store'

export interface Preview extends TableData {
  kind: SourceKind
}

/** Read a link through the server. Throws with a sentence a person can act on. */
export async function previewSource(url: string, path?: string): Promise<Preview> {
  try {
    return await api<Preview>('/api/sources/preview', { method: 'POST', body: { url, path: path || undefined } })
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) {
      throw new Error('Too many links read in the last minute. Wait a moment and try again.')
    }
    throw new Error(error instanceof Error ? error.message : 'The link could not be read.')
  }
}

const sourceOf = (url: string, preview: Preview, path: string | undefined, every: number | null): DataSource => ({
  url: url.trim(),
  kind: preview.kind,
  ...(path?.trim() ? { path: path.trim() } : {}),
  every,
  fetchedAt: serverNow(),
  error: null,
})

/** Put a previewed link's rows on an existing table or chart, and keep it live. */
export function connectSource(
  el: TableElement | ChartElement,
  url: string,
  preview: Preview,
  path: string | undefined,
  every: number | null,
): void {
  const s = useStore.getState()
  s.pushHistory('Connect data source')
  s.updateElement(el.id, {
    ...patchFor(el, preview, { first: true }),
    source: sourceOf(url, preview, path, every),
  } as Partial<CanvasElement>)
}

/** A new table, placed in view, reading from a link. */
export function placeLiveTable(url: string, preview: Preview, path: string | undefined, every: number | null): TableElement | null {
  const s = useStore.getState()
  if (!s.canEdit()) return null
  const w = Math.round(Math.min(1000, Math.max(360, preview.columns.length * 150)))
  const h = tableHeight(preview.rows.length)
  const spot = findFreeSpot(w, h)
  const el = makeTable(spot.x, spot.y, s.me.id, {
    title: titleFor(url, preview.kind),
    columns: preview.columns,
    rows: preview.rows,
    numeric: preview.numeric,
    w,
    h,
  })
  el.source = sourceOf(url, preview, path, every)
  s.addElements([el], { label: 'Add live table' })
  s.zoomToFit([el.id], 200)
  return el
}

function titleFor(url: string, kind: SourceKind): string {
  if (kind === 'sheet') return 'Google Sheet'
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop()
    return last ? decodeURIComponent(last).replace(/\.(csv|json|tsv)$/i, '') : new URL(url).hostname
  } catch {
    return 'Live data'
  }
}

/** Change how often it refreshes, or stop it being live and keep the rows. */
export function updateSource(el: TableElement | ChartElement, patch: Partial<DataSource> | null): void {
  const s = useStore.getState()
  s.pushHistory(patch ? 'Change refresh' : 'Disconnect data source')
  s.updateElement(el.id, { source: patch && el.source ? { ...el.source, ...patch } : undefined } as Partial<CanvasElement>)
}

/* ------------------------------ refresh now ------------------------------ */

interface SourcesState {
  /** Blocks this tab asked to refresh and is waiting to hear back about. */
  pending: Record<string, true>
  settle: (id: string) => void
}

export const useSources = create<SourcesState>()((set) => ({
  pending: {},
  settle: (id) =>
    set((s) => {
      if (!s.pending[id]) return s
      const pending = { ...s.pending }
      delete pending[id]
      return { pending }
    }),
}))

let sender: ((id: string) => boolean) | null = null
export const setSourceSender = (next: typeof sender) => {
  sender = next
}

/** Ask the room to re-read a block now. False when offline. */
export function refreshNow(id: string): boolean {
  if (!sender?.(id)) return false
  useSources.setState((s) => ({ pending: { ...s.pending, [id]: true } }))
  // The room always answers, but a dropped socket would leave the spinner up.
  window.setTimeout(() => useSources.getState().settle(id), 20_000)
  return true
}
