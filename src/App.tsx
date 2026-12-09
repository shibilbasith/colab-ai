import { useEffect, useState } from 'react'
import { probeAi } from './ai/client'
import { applyOps } from './ai/ops'
import { DocPane } from './doc/DocPane'
import { useKeyboard } from './interaction/useKeyboard'
import { pasteTable, usePaste } from './interaction/usePaste'
import { looksTabular } from './lib/csv'
import { emojiFromDataTransfer, hasEmojiDrag } from './lib/emoji'
import { screenToWorld } from './lib/math'
import { currentPath, navigate, useRoute } from './lib/router'
import { watchSystemTheme } from './lib/theme'
import { useAuth } from './state/auth'
import { useBilling } from './state/billing'
import { startCollaboration } from './state/collab'
import { useSession } from './state/session'
import { SourceDialog } from './ui/Sources'
import { PublicBoard } from './ui/PublicBoard'
import { takeArrivalFromUrl } from './state/arrival'
import { useDoc } from './state/doc'
import { EMOJI_SIZE, makeEmoji } from './state/factories'
import { placeImageFile, placeTextContent } from './state/insert'
import { loadSnapshot, startPersistence } from './state/persist'
import { useStore } from './state/store'
import { useTransient } from './state/transient'
import { AiBar } from './ui/AiBar'
import { AuthScreen } from './ui/auth/AuthScreen'
import { ChartPanel } from './ui/ChartPanel'
import { ContextMenu } from './ui/ContextMenu'
import { ExportDialog } from './ui/ExportDialog'
import { FilePickers } from './ui/FilePickers'
import { TablePanel } from './ui/TablePanel'
import { UpgradeDialog } from './ui/billing/UpgradeDialog'
import { Home } from './ui/home/Home'
import { Landing } from './ui/landing/Landing'
import { markOpened } from './ui/home/prefs'
import { RightRail } from './ui/RightRail'
import { Scene } from './ui/Scene'
import { StylePanel } from './ui/StylePanel'
import { Toolbar } from './ui/Toolbar'
import { TopBar } from './ui/TopBar'
import { ZoomBar } from './ui/ZoomBar'
import { FollowFrame, useFollowCamera } from './ui/Follow'
import { PresentOverlay, usePresent } from './ui/Present'
import { CommandPalette } from './ui/CommandPalette'
import { BlankStarter } from './ui/BlankStarter'
import { AiReview } from './ui/AiReview'
import type { BlockKind } from './types'

/* ------------------------------------------------------------------ *
 * The shell: resolve the session, then the route.
 *
 * Nothing below the gate renders for a signed-out visitor, and the canvas in
 * particular only mounts once there is a board to attach it to — the sync
 * socket is opened by the board screen, not here.
 * ------------------------------------------------------------------ */

export default function App() {
  const route = useRoute()
  const status = useAuth((s) => s.status)
  const bootstrap = useAuth((s) => s.bootstrap)

  useEffect(() => {
    void bootstrap()
    return watchSystemTheme(() => useStore.getState().syncSystemTheme())
  }, [bootstrap])

  // Before the gate, and before the session has even been resolved: a public
  // board is for people with no account, and an embed should not wait on one.
  if (route.name === 'public') return <PublicBoard token={route.token} embed={route.embed} />

  if (status === 'loading') return <Splash />

  if (status === 'anon') {
    if (route.name === 'signup') return <AuthScreen mode="signup" next={route.next} />
    if (route.name === 'login') return <AuthScreen mode="login" next={route.next} />
    // Someone who arrived at the root is a visitor, not a locked-out user, so
    // the root is the landing page. Someone deep-linked to a board has an
    // account, or was sent there by /join, so sign-in is the better first
    // offer there. Either screen swaps to the other in one click, carrying
    // `next` with it.
    if (route.name === 'boards') return <Landing />
    return <AuthScreen mode="login" next={currentPath()} />
  }

  switch (route.name) {
    case 'board':
      // Keyed by id so switching boards remounts rather than reuses the socket.
      return <BoardScreen key={route.id} boardId={route.id} />
    case 'login':
    case 'signup':
      return <Redirect to={route.next} />
    case 'boards':
      return <Home />
    default:
      return <Redirect to="/" />
  }
}

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to])
  return <Splash />
}

function Splash() {
  return (
    <div className="grid h-full w-full place-items-center bg-[var(--color-shell)]">
      <span className="text-[13px] text-[var(--color-ink-400)]">Loading…</span>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * One board.
 * ------------------------------------------------------------------ */

function BoardScreen({ boardId }: { boardId: string }) {
  useKeyboard()
  usePaste()
  useFollowCamera()

  /* --------------------------- boot the board --------------------------- */

  useEffect(() => {
    // Paint the cached copy immediately; `init` replaces it a moment later
    // with whatever the server actually holds.
    const cached = loadSnapshot(boardId)
    useDoc.setState({ blocks: cached?.docBlocks ?? [], focus: null })
    useStore.setState({
      following: null,
      elements: cached?.elements ?? [],
      comments: cached?.comments ?? [],
      boardName: cached?.boardName || 'Untitled board',
      boardId,
      selection: [],
      editingId: null,
      past: [],
      future: [],
      peers: {},
    })

    markOpened(boardId)
    takeArrivalFromUrl()
    const stopPersist = startPersistence(boardId)
    const stopCollab = startCollaboration(boardId)
    // Both are per-account rather than per-board, but the board screen is
    // where they are acted on: one says whether the command bar is live, the
    // other draws the card it offers when it is not.
    void probeAi()
    void useBilling.getState().load(true)

    return () => {
      stopPersist()
      stopCollab()
    }
  }, [boardId])

  /* ---------------------- toolbar-driven placement ---------------------- */

  useEffect(() => {
    const placeBlock = (e: Event) => {
      const { kind, x, y } = (e as CustomEvent<{ kind: BlockKind; x: number; y: number }>).detail
      applyOps(
        [{ op: 'create', kind, metric: defaultMetricFor(kind), x, y }],
        `Add ${kind} block`,
      )
    }

    window.addEventListener('colab:place-block', placeBlock)
    return () => window.removeEventListener('colab:place-block', placeBlock)
  }, [])

  /* --------------------------- drops on the canvas ---------------------- */

  useEffect(() => {
    const onDrop = (e: DragEvent) => {
      const target = e.target
      // Text dropped into the document is the document's to handle. A file
      // is not: left alone, the browser would navigate away to open it.
      if (target instanceof Element && target.closest('[data-doc-pane]')) {
        if (hasFiles(e.dataTransfer)) e.preventDefault()
        return
      }
      e.preventDefault()
      // A drop on the toolbar or a panel is aimed at that panel, not the board.
      if (target instanceof Element && target.closest('[data-interactive]')) return
      // With the document beside it, the canvas no longer starts at the window's edge.
      const pane = document.querySelector('[data-canvas-pane]')
      if (!pane) return
      const origin = pane.getBoundingClientRect()
      const clientX = e.clientX - origin.left
      const clientY = e.clientY - origin.top

      const emoji = emojiFromDataTransfer(e.dataTransfer)
      if (emoji) {
        addEmojiAt(emoji, clientX, clientY)
        return
      }

      const { camera } = useStore.getState()
      const world = {
        x: clientX / camera.zoom + camera.x,
        y: clientY / camera.zoom + camera.y,
      }

      const file = e.dataTransfer?.files?.[0]
      if (file) {
        if (file.type.startsWith('image/')) placeImageFile(file, world)
        else if (isDataFile(file)) {
          // The file is the best title the table is going to get.
          const title = file.name.replace(/\.[^.]+$/, '')
          void file.text().then((text) => dropText(text, world, title))
        }
        return
      }

      // A range dragged straight out of a spreadsheet arrives as text, not
      // as a file.
      const text = e.dataTransfer?.getData('text/plain')
      if (text) dropText(text, world)
    }
    const onDragOver = (e: DragEvent) => {
      if (e.target instanceof Element && e.target.closest('[data-doc-pane]')) {
        if (hasFiles(e.dataTransfer)) {
          e.preventDefault()
          e.dataTransfer!.dropEffect = 'none'
        }
        return
      }
      e.preventDefault()
      // Say "copy" so the cursor promises a new glyph rather than a move.
      if (e.dataTransfer && hasEmojiDrag(e.dataTransfer)) e.dataTransfer.dropEffect = 'copy'
    }

    window.addEventListener('drop', onDrop)
    window.addEventListener('dragover', onDragOver)
    return () => {
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragover', onDragOver)
    }
  }, [])

  const presenting = usePresent((s) => s.index !== null)
  // A show outlives nothing: leaving the board ends it.
  useEffect(() => () => usePresent.getState().stop(), [])

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--color-shell)]">
      <BoardPanes presenting={presenting} />
      {!presenting && <TopBar />}
      {!presenting && <RightRail />}
      <UpgradeDialog />
      <ExportDialog />
      <SourceDialog />
      <ContextMenu />
      <DeniedNotice />
      <Notice />
      {!presenting && <CommandPalette />}

      <FilePickers />
    </div>
  )
}

/** Below this width there is no room for two panes; the split shows the canvas. */
const NARROW = 768

/**
 * The document and the canvas, alone or side by side. The canvas pane is a
 * positioned box of its own, so its floating chrome anchors to it rather
 * than to the window, and everything measuring pointer positions already
 * does so against the surface's own rect.
 */
function BoardPanes({ presenting }: { presenting: boolean }) {
  const stored = useDoc((s) => s.view)
  const split = useDoc((s) => s.split)
  const narrow = useNarrow()
  const view = narrow && stored === 'both' ? 'canvas' : stored

  useEffect(() => {
    // A canvas selection hidden from view should not be deletable by a stray key.
    if (view !== 'doc') return
    const s = useStore.getState()
    s.clearSelection()
    s.setEditing(null)
    useTransient.getState().setContextMenu(null)
  }, [view])

  const docWidth = view === 'doc' ? '100%' : `${split * 100}%`

  return (
    <>
      {view !== 'canvas' && (
        <div
          className={`absolute inset-y-0 left-0 z-[1] ${view === 'both' ? 'border-r border-[var(--color-line)]' : ''}`}
          style={{ width: docWidth }}
        >
          <DocPane />
        </div>
      )}
      {view === 'both' && <SplitHandle at={split} />}
      {view !== 'doc' && (
        <div
          data-canvas-pane
          className="canvas-pane absolute inset-y-0 right-0 overflow-hidden"
          style={{ left: view === 'both' ? docWidth : 0 }}
        >
          <Scene />
          {presenting ? (
            <PresentOverlay />
          ) : (
            <>
              <Toolbar />
              <StylePanel />
              <ZoomBar />
              <ChartPanel />
              <TablePanel />
              <AiBar />
              <AiReview />
              <ShortcutHint />
              <BlankStarter />
            </>
          )}
          <FollowFrame />
        </div>
      )}
    </>
  )
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.innerWidth < NARROW)
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < NARROW)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return narrow
}

function SplitHandle({ at }: { at: number }) {
  const [active, setActive] = useState(false)
  return (
    <div
      className="doc-split-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize document and canvas"
      aria-valuenow={Math.round(at * 100)}
      tabIndex={0}
      data-active={active}
      style={{ left: `${at * 100}%` }}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setActive(true)
      }}
      onPointerMove={(e) => {
        if (!active) return
        useDoc.getState().setSplit(e.clientX / window.innerWidth)
      }}
      onPointerUp={() => setActive(false)}
      onPointerCancel={() => setActive(false)}
      onDoubleClick={() => useDoc.getState().setSplit(0.42)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 0.1 : 0.02
        if (e.key === 'ArrowLeft') useDoc.getState().setSplit(at - step)
        if (e.key === 'ArrowRight') useDoc.getState().setSplit(at + step)
      }}
    />
  )
}

/**
 * The server dropped a write the UI thought was allowed — which means the
 * role changed under us. Saying so beats a change that silently vanishes.
 */
function DeniedNotice() {
  const denied = useStore((s) => s.denied)
  const setDenied = useStore((s) => s.setDenied)

  useEffect(() => {
    if (!denied) return
    const timer = window.setTimeout(() => setDenied(null), 5000)
    return () => window.clearTimeout(timer)
  }, [denied, setDenied])

  if (!denied) return null

  return (
    <div className="island rise pointer-events-auto absolute bottom-[92px] left-1/2 z-30 -translate-x-1/2 px-3.5 py-2 text-[12px] text-[var(--color-ink-700)]">
      {denied === 'read_only'
        ? 'Your access to this board is read-only, so that change was not saved.'
        : 'You do not have permission to comment on this board.'}
    </div>
  )
}

function defaultMetricFor(kind: BlockKind): string | undefined {
  if (kind === 'kpi' || kind === 'chart' || kind === 'revenue' || kind === 'table') return 'mrr'
  return undefined
}

/**
 * Place a dragged glyph where it was dropped. The recents list lives in the
 * toolbar, so the drop announces what it used rather than reaching for it.
 */
function addEmojiAt(char: string, x: number, y: number) {
  const s = useStore.getState()
  if (!s.canEdit()) return
  const world = screenToWorld({ x, y }, s.camera)
  const el = makeEmoji(world.x - EMOJI_SIZE / 2, world.y - EMOJI_SIZE / 2, s.me.id, char)
  s.addElements([el], { label: 'Add emoji' })
  useStore.getState().setSelection([el.id])
  // The drag placed it, so the armed tool has done its job.
  if (!s.toolLocked) s.setTool('select')
  window.dispatchEvent(new CustomEvent('colab:emoji-used', { detail: { char } }))
}

const hasFiles = (data: DataTransfer | null) => !!data && Array.from(data.types).includes('Files')

/** Files worth opening as data rather than refusing outright. */
function isDataFile(file: File): boolean {
  return (
    /\.(csv|tsv|txt)$/i.test(file.name) ||
    file.type === 'text/csv' ||
    file.type === 'text/tab-separated-values' ||
    file.type === 'text/plain'
  )
}

/** Imported or dropped text: a grid becomes a table, anything else writing. */
function dropText(text: string, at: { x: number; y: number } | null, title?: string) {
  if (looksTabular(text)) pasteTable(text, at, { title, verb: title ? 'Imported' : 'Pasted' })
  else placeTextContent(text, at)
}

/**
 * What just happened, when the board cannot show it: how much of a paste
 * landed, how big an export came out. Says its piece and goes.
 */
function Notice() {
  const notice = useTransient((s) => s.notice)
  const setNotice = useTransient((s) => s.setNotice)

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4200)
    return () => window.clearTimeout(timer)
  }, [notice, setNotice])

  if (!notice) return null

  return (
    <div className="island rise pointer-events-auto absolute bottom-[92px] left-1/2 z-30 -translate-x-1/2 px-3.5 py-2 text-[12px] text-[var(--color-ink-700)]">
      {notice}
    </div>
  )
}

/** A one-time nudge toward the things people miss: space to pan, ⌘K, ⌘/ for AI. */
function ShortcutHint() {
  const elements = useStore((s) => s.elements.length)
  // A running timer shows its status in this same spot, and matters more.
  const session = useSession((s) => !!s.view?.timer)
  const dismissed = typeof localStorage !== 'undefined' && localStorage.getItem('colab-ai:hint') === '1'
  if (dismissed || !elements || session) return null

  return (
    <div className="shortcut-hint island rise pointer-events-auto absolute top-[68px] left-1/2 z-20 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 px-3 py-1.5 text-[11.5px] text-[var(--color-ink-500)]">
      <span>
        Hold <Kbd>Space</Kbd> to pan · <Kbd>⌘</Kbd>
        <Kbd>K</Kbd> for any command · <Kbd>⌘</Kbd>
        <Kbd>/</Kbd> for AI
      </span>
      <button
        className="rounded px-1 text-[var(--color-ink-400)] hover:text-[var(--color-ink-900)]"
        onClick={(e) => {
          localStorage.setItem('colab-ai:hint', '1')
          ;(e.currentTarget.closest('div') as HTMLElement).style.display = 'none'
        }}
      >
        Got it
      </button>
    </div>
  )
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mx-[1px] rounded border border-[var(--color-line)] bg-[var(--color-surface)] px-1 py-[1px] font-sans text-[10px] font-semibold text-[var(--color-ink-700)]">
      {children}
    </kbd>
  )
}
