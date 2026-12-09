/* ------------------------------------------------------------------ *
 * A board anyone can look at: /p/<token>.
 *
 * The same canvas the app draws, opened read-only with no account — the
 * store is set to the viewer role, so every edit path is already shut the
 * way it is for a viewer on a shared board. Nothing is synced: the page
 * re-reads the board every few seconds and redraws when it has changed,
 * which is live enough for something being watched rather than worked on.
 *
 * `?embed=1` is the same page for an iframe: no header, a small mark in the
 * corner that links back. `?theme=light|dark` pins the look to the host
 * page's, without touching the visitor's own saved preference.
 * ------------------------------------------------------------------ */

import { useEffect, useRef, useState } from 'react'
import { applyTheme, resolveTheme } from '../lib/theme'
import { useStore } from '../state/store'
import type { CanvasElement } from '../types'
import { IconMinus, IconPlus } from './Icons'
import { Scene } from './Scene'

const POLL_MS = 8_000

interface PublicDoc {
  name: string
  version: string
  elements: CanvasElement[]
}

type State = 'loading' | 'ready' | 'gone'

export function PublicBoard({ token, embed }: { token: string; embed: boolean }) {
  const [state, setState] = useState<State>('loading')
  const [name, setName] = useState('')
  const version = useRef<string | null>(null)

  // A pinned theme for this page only. setTheme would also save it as the
  // visitor's preference for the whole app, which an embed has no business doing.
  useEffect(() => {
    const pinned = new URLSearchParams(location.search).get('theme')
    if (pinned !== 'light' && pinned !== 'dark') return
    applyTheme(pinned)
    useStore.setState({ theme: pinned, resolvedTheme: resolveTheme(pinned) })
  }, [])

  useEffect(() => {
    let alive = true
    let timer: number | undefined

    useStore.setState({
      role: 'viewer',
      elements: [],
      comments: [],
      selection: [],
      editingId: null,
      past: [],
      future: [],
      peers: {},
      boardId: null,
      connection: 'online',
    })

    const read = async (first: boolean) => {
      try {
        const since = version.current ? `?since=${version.current}` : ''
        const res = await fetch(`/api/public/${encodeURIComponent(token)}${since}`)
        if (!alive) return
        if (res.status === 404) return setState('gone')
        if (res.status === 204 || !res.ok) return
        const doc = (await res.json()) as PublicDoc
        version.current = doc.version
        setName(doc.name)
        document.title = `${doc.name} · colab.ai`
        // Keep the selection only where it still points at something.
        useStore.setState((s) => ({
          elements: doc.elements,
          selection: s.selection.filter((id) => doc.elements.some((el) => el.id === id)),
          boardName: doc.name,
        }))
        setState('ready')
        if (first) requestAnimationFrame(() => useStore.getState().zoomToFit(undefined, embed ? 40 : 120))
      } catch {
        /* a dropped poll is retried on the next tick */
      }
    }

    void read(true).then(() => {
      timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') void read(false)
      }, POLL_MS)
    })

    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [token, embed])

  if (state === 'gone') {
    return (
      <div className="grid h-full w-full place-items-center bg-[var(--color-shell)] px-6 text-center">
        <div>
          <p className="text-[15px] font-semibold text-[var(--color-ink-900)]">This board is not public any more</p>
          <p className="mt-1.5 text-[13px] text-[var(--color-ink-500)]">
            Its owner turned the link off, or replaced it with a new one.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--color-shell)]">
      {state === 'loading' && (
        <div className="absolute inset-0 z-10 grid place-items-center text-[13px] text-[var(--color-ink-400)]">Loading…</div>
      )}
      <div data-canvas-pane className="absolute inset-0">
        <Scene />
      </div>

      {!embed && (
        <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center gap-3 p-3">
          <div className="island pointer-events-auto flex min-w-0 items-center gap-2.5 px-3 py-2">
            <span className="min-w-0 truncate text-[13.5px] font-semibold text-[var(--color-ink-900)]">{name}</span>
            <span className="shrink-0 rounded-full bg-[var(--color-shell)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--color-ink-500)]">
              View only
            </span>
          </div>
          <a
            href="/"
            className="island pointer-events-auto ml-auto px-3 py-2 text-[12.5px] font-semibold text-[var(--color-ink-700)] hover:text-[var(--color-ink-900)]"
          >
            Made with colab<span className="text-[var(--color-brand-text)]">.ai</span>
          </a>
        </header>
      )}

      <ZoomControls />

      {embed && (
        <a
          href={location.pathname}
          target="_blank"
          rel="noopener"
          title={`Open “${name}” in a new tab`}
          className="island pointer-events-auto absolute right-2.5 bottom-2.5 z-30 px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]"
        >
          colab<span className="text-[var(--color-brand-text)]">.ai</span> ↗
        </a>
      )}
    </div>
  )
}

/** Zoom and fit — the only controls a viewer needs. */
function ZoomControls() {
  const zoom = useStore((s) => s.camera.zoom)
  const zoomBy = useStore((s) => s.zoomBy)
  const zoomToFit = useStore((s) => s.zoomToFit)

  return (
    <div className="island pointer-events-auto absolute bottom-2.5 left-2.5 z-30 flex items-center p-1" data-interactive>
      <button className="tool-btn" title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)}>
        <IconMinus size={15} />
      </button>
      <button
        className="tnum min-w-[48px] rounded-lg px-1 py-1 text-[11.5px] font-semibold text-[var(--color-ink-700)] hover:bg-[var(--color-shell)]"
        title="Fit the whole board"
        onClick={() => zoomToFit(undefined, 60)}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button className="tool-btn" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(1.2)}>
        <IconPlus size={15} />
      </button>
    </div>
  )
}
