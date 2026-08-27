import { useEffect, useRef } from 'react'
import { probeAi } from './ai/client'
import { applyOps, findFreeSpot } from './ai/ops'
import { useKeyboard } from './interaction/useKeyboard'
import { currentPath, navigate, useRoute } from './lib/router'
import { watchSystemTheme } from './lib/theme'
import { useAuth } from './state/auth'
import { useBilling } from './state/billing'
import { startCollaboration } from './state/collab'
import { makeImage } from './state/factories'
import { loadSnapshot, startPersistence } from './state/persist'
import { useStore } from './state/store'
import { AiBar } from './ui/AiBar'
import { AuthScreen } from './ui/auth/AuthScreen'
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
  const fileRef = useRef<HTMLInputElement>(null)
  const dropPoint = useRef<{ x: number; y: number } | null>(null)

  /* --------------------------- boot the board --------------------------- */

  useEffect(() => {
    // Paint the cached copy immediately; `init` replaces it a moment later
    // with whatever the server actually holds.
    const cached = loadSnapshot(boardId)
    useStore.setState({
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

    const pickImage = (e: Event) => {
      const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail
      dropPoint.current = { x, y }
      fileRef.current?.click()
    }

    window.addEventListener('colab:place-block', placeBlock)
    window.addEventListener('colab:pick-image', pickImage)
    return () => {
      window.removeEventListener('colab:place-block', placeBlock)
      window.removeEventListener('colab:pick-image', pickImage)
    }
  }, [])

  /* ------------------------------ drop files ---------------------------- */

  useEffect(() => {
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      const file = e.dataTransfer?.files?.[0]
      if (!file?.type.startsWith('image/')) return
      const { camera } = useStore.getState()
      addImageFile(file, {
        x: e.clientX / camera.zoom + camera.x,
        y: e.clientY / camera.zoom + camera.y,
      })
    }
    const onDragOver = (e: DragEvent) => e.preventDefault()

    window.addEventListener('drop', onDrop)
    window.addEventListener('dragover', onDragOver)
    return () => {
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragover', onDragOver)
    }
  }, [])

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--color-shell)]">
      <Scene />
      <TopBar />
      <Toolbar />
      <StylePanel />
      <ZoomBar />
      <RightRail />
      <AiBar />
      <UpgradeDialog />
      <DeniedNotice />
      <ShortcutHint />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) addImageFile(file, dropPoint.current)
          e.target.value = ''
        }}
      />
    </div>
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

/** Read a dropped or picked image, size it to its natural aspect, and place it. */
function addImageFile(file: File, at: { x: number; y: number } | null) {
  const reader = new FileReader()
  reader.onload = () => {
    const src = String(reader.result)
    const probe = new Image()
    probe.onload = () => {
      const scale = Math.min(1, 420 / Math.max(probe.width, probe.height))
      const w = Math.round(probe.width * scale)
      const h = Math.round(probe.height * scale)
      const spot = at ?? findFreeSpot(w, h)
      const el = makeImage(spot.x - w / 2, spot.y - h / 2, useStore.getState().me.id, src, w, h)
      useStore.getState().addElements([el], { label: 'Add image' })
    }
    probe.src = src
  }
  reader.readAsDataURL(file)
}

/** A one-time nudge toward the two things people miss: space to pan, ⌘/ for AI. */
function ShortcutHint() {
  const elements = useStore((s) => s.elements.length)
  const dismissed = typeof localStorage !== 'undefined' && localStorage.getItem('colab-ai:hint') === '1'
  if (dismissed || !elements) return null

  return (
    <div className="island rise pointer-events-auto absolute top-[68px] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 px-3 py-1.5 text-[11.5px] text-[var(--color-ink-500)]">
      <span>
        Hold <Kbd>Space</Kbd> to pan · <Kbd>⌘</Kbd>
        <Kbd>/</Kbd> for AI · <Kbd>N</Kbd> for a sticky note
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
