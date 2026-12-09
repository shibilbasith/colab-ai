/* ------------------------------------------------------------------ *
 * Live data in the interface.
 *
 *  - SourceSection — the "Live data" part of the table and chart panels:
 *    connect a link, see when it last read, change the schedule, refresh,
 *    disconnect.
 *  - SourceDialog — "Table from a link" in the insert menu: the same form,
 *    making a new table instead of filling one.
 *  - LiveBadge — the small mark by a live block's title, so nobody types
 *    into a table that is about to be overwritten without knowing it.
 * ------------------------------------------------------------------ */

import { useEffect, useState } from 'react'
import { describeSource, REFRESH_CHOICES, type DataSource } from '../lib/datasource'
import { relativeTime } from '../lib/format'
import { useAutoFocus } from '../lib/useAutoFocus'
import { serverNow } from '../state/session'
import {
  connectSource,
  placeLiveTable,
  previewSource,
  refreshNow,
  updateSource,
  useSources,
  type Preview,
} from '../state/sources'
import { useStore } from '../state/store'
import type { ChartElement, TableElement } from '../types'
import { IconClose, IconLink } from './Icons'

const DEFAULT_EVERY = REFRESH_CHOICES[2].every

const KIND_LABEL = { sheet: 'Google Sheet', csv: 'CSV', json: 'JSON' } as const

/** Keep the board's shortcut layer and pointer machine off the form. */
const typingProps = {
  'data-typing': true,
  onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
}

/** Re-render every half minute, so "2m ago" does not sit still. */
function useMinuteClock() {
  const [, tick] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 30_000)
    return () => window.clearInterval(id)
  }, [])
}

/* ------------------------------- the form -------------------------------- */

function LinkForm({
  target,
  onConnect,
  onCancel,
}: {
  /** What connecting will overwrite, if anything — shapes the warning and the check. */
  target: 'table' | 'chart' | 'new'
  onConnect: (url: string, preview: Preview, path: string | undefined, every: number | null) => void
  onCancel: () => void
}) {
  const [url, setUrl] = useState('')
  const [path, setPath] = useState('')
  const [every, setEvery] = useState<number | null>(DEFAULT_EVERY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ for: string; data: Preview } | null>(null)
  const inputRef = useAutoFocus<HTMLInputElement>()

  // A preview belongs to the link and path it was taken of.
  const key = `${url.trim()}\n${path.trim()}`
  const current = preview?.for === key ? preview.data : null
  const showPath = !!path || current?.kind === 'json' || /json|path/i.test(error ?? '')

  const read = async () => {
    if (!url.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const data = await previewSource(url.trim(), path.trim())
      if (target === 'chart' && !data.numeric.length) {
        setError('None of its columns are numbers, so there is nothing to chart.')
      } else setPreview({ for: key, data })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        className="field w-full"
        value={url}
        placeholder="Google Sheet, CSV or JSON link"
        onChange={(e) => setUrl(e.target.value)}
        {...typingProps}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') void (current ? onConnect(url, current, path, every) : read())
          if (e.key === 'Escape') onCancel()
        }}
      />

      {showPath && (
        <input
          className="field w-full"
          value={path}
          placeholder="Where the rows are, e.g. data.items"
          title="A dotted path into the JSON. Left empty, the first list in the response is used."
          onChange={(e) => setPath(e.target.value)}
          {...typingProps}
        />
      )}

      <select
        className="field w-full"
        value={String(every)}
        onChange={(e) => setEvery(e.target.value === 'null' ? null : Number(e.target.value))}
        {...typingProps}
      >
        {REFRESH_CHOICES.map((c) => (
          <option key={c.label} value={String(c.every)}>
            Refresh: {c.label.toLowerCase()}
          </option>
        ))}
      </select>

      {error && <p className="text-[11.5px] leading-snug text-rose-600">{error}</p>}

      {current && (
        <div className="rounded-lg bg-[var(--color-shell)] px-2.5 py-2 text-[11.5px] leading-snug text-[var(--color-ink-700)]">
          <b>{KIND_LABEL[current.kind]}</b> · {current.rows.length} rows × {current.columns.length} columns
          <span className="mt-0.5 block truncate text-[var(--color-ink-500)]">{current.columns.join(' · ')}</span>
          {(current.dropped.rows > 0 || current.dropped.columns > 0) && (
            <span className="mt-0.5 block text-[var(--color-ink-500)]">
              The first {current.rows.length} rows and {current.columns.length} columns fit on a board; the rest is left out.
            </span>
          )}
          {target !== 'new' && (
            <span className="mt-0.5 block text-[var(--color-ink-500)]">
              Replaces this {target}’s {target === 'table' ? 'rows' : 'readings'}.
            </span>
          )}
        </div>
      )}

      <div className="flex gap-1.5">
        {current ? (
          <button className="panel-btn flex-1" onClick={() => onConnect(url, current, path, every)}>
            Connect
          </button>
        ) : (
          <button className="panel-btn flex-1" disabled={!url.trim() || busy} onClick={() => void read()}>
            {busy ? 'Reading…' : 'Preview'}
          </button>
        )}
        <button className="ghost-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>

      <p className="text-[10.5px] leading-snug text-[var(--color-ink-400)]">
        The link must be public. For a Google Sheet, share it as “Anyone with the link can view”.
      </p>
    </div>
  )
}

/* ------------------------------ in a panel ------------------------------- */

export function SourceSection({ el }: { el: TableElement | ChartElement }) {
  const [connecting, setConnecting] = useState(false)
  const pending = useSources((s) => !!s.pending[el.id])
  const online = useStore((s) => s.connection === 'online')
  useMinuteClock()

  const live = () => {
    const found = useStore.getState().elements.find((e) => e.id === el.id)
    return found && found.family === 'block' && (found.kind === 'table' || found.kind === 'chart') ? found : el
  }

  const source = el.source

  if (!source) {
    return connecting ? (
      <LinkForm
        target={el.kind}
        onCancel={() => setConnecting(false)}
        onConnect={(url, preview, path, every) => {
          connectSource(live(), url, preview, path, every)
          setConnecting(false)
        }}
      />
    ) : (
      <button className="panel-btn w-full" onClick={() => setConnecting(true)} title="Read the data from a Google Sheet, CSV or JSON link">
        <IconLink size={14} />
        Connect a live source
      </button>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${source.error ? 'bg-rose-500' : 'bg-emerald-500'}`} />
        <a
          href={source.url}
          target="_blank"
          rel="noreferrer noopener"
          className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--color-ink-900)] hover:underline"
          title={source.url}
        >
          {describeSource(source)}
        </a>
        <span className="shrink-0 text-[11px] text-[var(--color-ink-400)]">{KIND_LABEL[source.kind]}</span>
      </div>

      <p className={`text-[11.5px] leading-snug ${source.error ? 'text-rose-600' : 'text-[var(--color-ink-500)]'}`}>
        {pending
          ? 'Reading the link…'
          : source.error
            ? `Last read failed${source.fetchedAt ? ` ${relativeTime(source.fetchedAt, serverNow())}` : ''}: ${source.error}`
            : source.fetchedAt
              ? `Updated ${relativeTime(source.fetchedAt, serverNow())}`
              : 'Not read yet'}
      </p>

      <select
        className="field w-full"
        value={String(source.every)}
        onChange={(e) => updateSource(live(), { every: e.target.value === 'null' ? null : Number(e.target.value) })}
        {...typingProps}
      >
        {REFRESH_CHOICES.map((c) => (
          <option key={c.label} value={String(c.every)}>
            Refresh: {c.label.toLowerCase()}
          </option>
        ))}
      </select>

      <div className="flex gap-1.5">
        <button
          className="panel-btn flex-1"
          disabled={pending || !online}
          title={online ? 'Read the link again now' : 'Reconnecting — refresh comes back with the connection'}
          onClick={() => refreshNow(el.id)}
        >
          {pending ? 'Refreshing…' : 'Refresh now'}
        </button>
        <button className="ghost-btn" title="Stop reading the link and keep the data as it is" onClick={() => updateSource(live(), null)}>
          Disconnect
        </button>
      </div>

      {el.kind === 'table' && (
        <p className="text-[10.5px] leading-snug text-[var(--color-ink-400)]">
          Cells typed here are replaced at the next refresh. Disconnect to edit the data by hand.
        </p>
      )}
    </div>
  )
}

/* ---------------------------- a new live table --------------------------- */

/** "Table from a link", opened from the insert menu. */
export function SourceDialog() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener('colab:table-from-link', show)
    return () => window.removeEventListener('colab:table-from-link', show)
  }, [])

  if (!open) return null

  return (
    <div
      data-interactive
      className="island island-solid rise pointer-events-auto absolute top-[74px] left-1/2 z-40 w-[360px] -translate-x-1/2 p-3.5"
      role="dialog"
      aria-label="Table from a link"
    >
      <header className="mb-2.5 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--color-ink-900)]">
          <IconLink size={14} /> Table from a link
        </h2>
        <button
          className="grid h-6 w-6 place-items-center rounded-md text-[var(--color-ink-400)] hover:bg-[var(--color-shell)]"
          onClick={() => setOpen(false)}
          title="Close"
        >
          <IconClose size={15} />
        </button>
      </header>
      <LinkForm
        target="new"
        onCancel={() => setOpen(false)}
        onConnect={(url, preview, path, every) => {
          const el = placeLiveTable(url, preview, path, every)
          if (el) useStore.getState().setSelection([el.id])
          setOpen(false)
        }}
      />
    </div>
  )
}

/* -------------------------------- the badge ------------------------------ */

/** By a live block's title: green while it reads cleanly, red once it has not. */
export function LiveBadge({ source }: { source?: DataSource }) {
  useMinuteClock()
  if (!source) return null
  const when = source.fetchedAt ? relativeTime(source.fetchedAt, serverNow()) : 'not yet'
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-[1px] font-sans text-[10px] font-semibold not-italic ${
        source.error ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'
      }`}
      title={source.error ? `Last read failed: ${source.error}` : `Live from ${describeSource(source)} · updated ${when}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${source.error ? 'bg-rose-500' : 'bg-emerald-500'}`} />
      {source.error ? 'Stale' : 'Live'}
    </span>
  )
}
