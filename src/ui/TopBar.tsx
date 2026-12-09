import { useEffect, useRef, useState } from 'react'
import { onColor } from '../lib/colors'
import { summonEveryone } from '../state/collab'
import { useTransient } from '../state/transient'
import { shortcut } from '../lib/platform'
import { navigate } from '../lib/router'
import { useDoc, type DocView } from '../state/doc'
import { useStore } from '../state/store'
import type { Connection } from '../state/store'
import type { Peer, Role } from '../types'
import {
  IconBack,
  IconCanvasView,
  IconChevronDown,
  IconComment,
  IconDocument,
  IconHistory,
  IconShare,
  IconSplitView,
  IconPresent,
  IconSearch,
  IconUsers,
} from './Icons'
import { MainMenu } from './MainMenu'
import { SessionButton, SessionChips } from './Session'
import { usePresent } from './Present'

const ROLE_COPY: Record<Role, { label: string; hint: string }> = {
  viewer: { label: 'Viewer', hint: 'Can pan, zoom and read the board' },
  commenter: { label: 'Commenter', hint: 'Can read and leave comments' },
  editor: { label: 'Editor', hint: 'Full access to create and edit' },
  owner: { label: 'Owner', hint: 'Full access, and controls who else gets in' },
}

export function TopBar() {
  const boardName = useStore((s) => s.boardName)
  const breadcrumb = useStore((s) => s.breadcrumb)
  const me = useStore((s) => s.me)
  const peers = useStore((s) => s.peers)
  const rightPanel = useStore((s) => s.rightPanel)
  const setRightPanel = useStore((s) => s.setRightPanel)
  const comments = useStore((s) => s.comments)
  const connection = useStore((s) => s.connection)
  const canEdit = useStore((s) => s.canEdit())
  const [renaming, setRenaming] = useState(false)

  const others = Object.values(peers)
  const shown = others.slice(0, 3)
  const overflow = others.length - shown.length
  const unresolved = comments.filter((c) => !c.resolved).length

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-[60px] items-center gap-3 px-3 max-sm:gap-1.5 max-sm:px-2">
      <div className="island pointer-events-auto flex items-center gap-1 p-1.5" data-interactive>
        <MainMenu />
        <button className="tool-btn" title="All boards" onClick={() => navigate('/')}>
          <IconBack size={18} />
        </button>
        <button
          className="tool-btn"
          title={`Search and commands — ${shortcut({ mod: true, key: 'K' })}`}
          onClick={() => window.dispatchEvent(new CustomEvent('colab:command-palette'))}
        >
          <IconSearch size={17} />
        </button>
      </div>

      <ViewSwitch />

      {/* Breadcrumb sits centred, like the reference report header. */}
      <div className="pointer-events-none absolute left-1/2 hidden -translate-x-1/2 items-center gap-2 md:flex">
        <span className="pointer-events-auto cursor-pointer text-[13px] text-[var(--color-ink-400)] hover:text-[var(--color-ink-700)]">
          {breadcrumb}
        </span>
        <span className="text-[13px] text-[var(--color-ink-300)]">/</span>
        {renaming ? (
          <input
            data-interactive
            data-typing
            autoFocus
            defaultValue={boardName}
            className="pointer-events-auto rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-[13px] font-semibold outline-none"
            onBlur={(e) => {
              // The store change is what collab picks up and sends on, which
              // is where the new title gets persisted to the board row.
              const next = e.target.value.trim()
              if (next && next !== boardName) useStore.setState({ boardName: next })
              setRenaming(false)
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              const input = e.target as HTMLInputElement
              // Escape backs out: restoring the field first means the commit
              // on blur sees no change.
              if (e.key === 'Escape') input.value = boardName
              if (e.key === 'Enter' || e.key === 'Escape') input.blur()
            }}
          />
        ) : (
          <button
            data-interactive
            className="pointer-events-auto flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] font-semibold text-[var(--color-ink-900)] transition hover:bg-[color-mix(in_srgb,var(--color-surface)_70%,transparent)]"
            onClick={() => canEdit && setRenaming(true)}
          >
            {boardName}
            {canEdit && <IconChevronDown size={14} className="text-[var(--color-ink-400)]" />}
          </button>
        )}
      </div>

      {/* Status under the title: the connection when it is down, and the
          session's timer while it runs. */}
      <div className="pointer-events-none absolute top-[62px] left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {connection !== 'online' && (
          <span
            className={`island rise flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium ${
              connection === 'connecting' ? 'text-amber-700' : 'text-rose-700'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 animate-pulse rounded-full ${
                connection === 'connecting' ? 'bg-amber-500' : 'bg-rose-500'
              }`}
            />
            {connection === 'connecting' ? 'Connecting to the board…' : 'Offline — reconnecting, your edits are kept'}
          </span>
        )}
        <SessionChips />
      </div>

      <div className="ml-auto flex items-center gap-2 max-sm:gap-1.5">
        <div className="island pointer-events-auto flex items-center gap-1 p-1.5" data-interactive>
          <button
            className="tool-btn"
            data-active={rightPanel === 'comments'}
            title="Comments"
            onClick={() => setRightPanel('comments')}
          >
            <IconComment size={17} />
            {unresolved > 0 && (
              <span className="absolute -top-0.5 -right-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-amber-400 px-[3px] text-[8.5px] font-bold text-amber-950">
                {unresolved}
              </span>
            )}
          </button>
          {/* On a phone these three step aside for Share; the search button's
              command menu still reaches every one of them. */}
          <button
            className="tool-btn max-sm:!hidden"
            data-active={rightPanel === 'history'}
            title="Activity & version history"
            onClick={() => setRightPanel('history')}
          >
            <IconHistory size={17} />
          </button>
          <span className="contents max-sm:!hidden">
            <SessionButton />
          </span>
          <button
            className="tool-btn max-sm:!hidden"
            title="Present — frames become slides"
            onClick={() => usePresent.getState().start()}
          >
            <IconPresent size={17} />
          </button>
        </div>

        <div className="island pointer-events-auto flex items-center gap-2 py-1.5 pr-1.5 pl-2.5" data-interactive>
          <AvatarStack me={me} peers={shown} overflow={overflow} connection={connection} />
          <button
            onClick={() => setRightPanel('share')}
            className="flex items-center gap-1.5 rounded-[9px] bg-[var(--color-ink-900)] px-3 py-[7px] text-[12.5px] font-semibold text-[var(--color-on-ink)] transition hover:bg-[var(--color-ink-900)]"
            data-active={rightPanel === 'share'}
            aria-label="Share"
          >
            <IconShare size={14} />
            <span className="max-sm:hidden">Share</span>
          </button>
        </div>
      </div>
    </header>
  )
}

const VIEWS: { view: DocView; label: string; icon: React.ReactNode; wide?: boolean }[] = [
  { view: 'doc', label: 'Document', icon: <IconDocument size={16} /> },
  { view: 'both', label: 'Both', icon: <IconSplitView size={16} />, wide: true },
  { view: 'canvas', label: 'Canvas', icon: <IconCanvasView size={16} /> },
]

/** Document, canvas, or the two side by side — each person picks their own. */
function ViewSwitch() {
  const view = useDoc((s) => s.view)
  const setView = useDoc((s) => s.setView)

  return (
    <div
      className="island pointer-events-auto flex items-center gap-0.5 p-1"
      role="radiogroup"
      aria-label="Board view"
      data-interactive
    >
      {VIEWS.map((v) => (
        <button
          key={v.view}
          role="radio"
          aria-checked={view === v.view}
          data-active={view === v.view}
          title={v.label}
          // Side by side needs room; on a phone the split falls back to the canvas.
          className={`tool-btn !h-[30px] !w-auto gap-1.5 px-2 text-[12px] font-medium ${v.wide ? 'max-md:!hidden' : ''}`}
          style={{ display: 'flex' }}
          onClick={() => setView(v.view)}
        >
          {v.icon}
          <span className="hidden lg:inline">{v.label}</span>
        </button>
      ))}
    </div>
  )
}

function AvatarStack({
  me,
  peers,
  overflow,
  connection,
}: {
  me: Peer
  peers: Peer[]
  overflow: number
  connection: Connection
}) {
  const following = useStore((s) => s.following)
  const setFollowing = useStore((s) => s.setFollowing)
  const canEdit = useStore((s) => s.canEdit())
  const [menu, setMenu] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [menu])

  return (
    <div ref={ref} className="relative flex items-center">
      <div className="flex -space-x-1.5">
        <Avatar peer={me} self connection={connection} onClick={() => setMenu((v) => !v)} />
        {peers.map((p) => (
          <Avatar
            key={p.id}
            peer={p}
            following={following === p.id}
            onClick={() => setFollowing(following === p.id ? null : p.id)}
          />
        ))}
      </div>
      {overflow > 0 && (
        <span className="ml-1.5 rounded-full bg-[var(--color-shell)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink-500)]">
          +{overflow}
        </span>
      )}
      {menu && (
        <div className="island island-solid rise absolute top-[40px] right-0 w-[236px] p-1.5" role="menu" data-interactive>
          <button
            className="menu-row rounded-lg text-[12.5px] disabled:opacity-40"
            role="menuitem"
            disabled={!canEdit || peers.length === 0 || connection !== 'online'}
            onClick={() => {
              if (summonEveryone()) useTransient.getState().setNotice('Everyone on the board is now following you.')
              setMenu(false)
            }}
          >
            <IconUsers size={16} />
            <span className="flex-1 text-left">Bring everyone to me</span>
          </button>
          <p className="px-2 pt-1 pb-1 text-[11px] leading-snug text-[var(--color-ink-400)]">
            {!canEdit
              ? 'Only editors can move the room.'
              : peers.length === 0
                ? 'Nobody else is here yet.'
                : 'Their view tracks yours until they move the canvas. Click a face to follow someone.'}
          </p>
        </div>
      )}
    </div>
  )
}

function Avatar({
  peer,
  self,
  connection,
  following,
  onClick,
}: {
  peer: Peer
  self?: boolean
  connection?: Connection
  following?: boolean
  onClick?: () => void
}) {
  const dot = self
    ? connection === 'online'
      ? 'bg-emerald-500'
      : connection === 'connecting'
        ? 'bg-amber-500'
        : 'bg-rose-500'
    : 'bg-emerald-500'

  const action = self ? '' : following ? ' · click to stop following' : ' · click to follow'

  return (
    <button
      type="button"
      title={`${peer.name}${self ? ' (you)' : ''} · ${ROLE_COPY[peer.role].label}${
        self && connection !== 'online' ? ` · ${connection}` : ''
      }${action}`}
      aria-pressed={self ? undefined : !!following}
      onClick={onClick}
      className="relative grid h-7 w-7 place-items-center rounded-full text-[10px] font-bold transition hover:z-10 hover:scale-110"
      style={{
        background: peer.color,
        color: onColor(peer.color),
        boxShadow: following
          ? `0 0 0 2px var(--color-surface), 0 0 0 4px ${peer.color}`
          : '0 0 0 2px var(--color-surface)',
      }}
    >
      {peer.initials}
      <span className={`absolute -right-0 -bottom-0 h-2 w-2 rounded-full ring-[1.5px] ring-[var(--color-surface)] ${dot}`} />
    </button>
  )
}
