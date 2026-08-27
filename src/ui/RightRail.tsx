import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { relativeTime } from '../lib/format'
import { useAuth } from '../state/auth'
import { reconnectCollaboration } from '../state/collab'
import { clearSnapshot } from '../state/persist'
import { buildSeedBoard } from '../state/seed'
import { useStore } from '../state/store'
import type { Role } from '../types'
import { IconCheck, IconClose, IconEye, IconTrash } from './Icons'

const ROLES: { value: Role; label: string; hint: string }[] = [
  { value: 'viewer', label: 'Viewer', hint: 'Pan, zoom and read. Cannot change anything.' },
  { value: 'commenter', label: 'Commenter', hint: 'Everything a viewer can do, plus leave comments.' },
  { value: 'editor', label: 'Editor', hint: 'Create, edit, draw and rearrange the whole canvas.' },
]

export function RightRail() {
  const panel = useStore((s) => s.rightPanel)
  const setRightPanel = useStore((s) => s.setRightPanel)
  if (panel === 'none') return null

  return (
    <aside
      data-interactive
      className="island rise pointer-events-auto absolute top-[74px] right-3 bottom-[92px] z-20 flex w-[318px] flex-col overflow-hidden"
    >
      <header className="flex items-center justify-between border-b border-[var(--color-line)] px-3.5 py-2.5">
        <h2 className="text-[13px] font-semibold text-[var(--color-ink-900)]">
          {panel === 'comments' ? 'Comments' : panel === 'history' ? 'Activity' : 'Share'}
        </h2>
        <button
          className="grid h-6 w-6 place-items-center rounded-md text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
          onClick={() => setRightPanel(panel)}
        >
          <IconClose size={15} />
        </button>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        {panel === 'comments' && <CommentsPanel />}
        {panel === 'history' && <HistoryPanel />}
        {panel === 'share' && <SharePanel />}
      </div>
    </aside>
  )
}

/* ------------------------------- comments ------------------------------- */

function CommentsPanel() {
  const comments = useStore((s) => s.comments)
  const setActiveThread = useStore((s) => s.setActiveThread)
  const resolveThread = useStore((s) => s.resolveThread)
  const zoomToFit = useStore((s) => s.zoomToFit)
  const elements = useStore((s) => s.elements)
  const [showResolved, setShowResolved] = useState(false)

  const visible = comments.filter((c) => showResolved || !c.resolved)

  return (
    <div className="p-3">
      <label className="mb-2.5 flex cursor-pointer items-center gap-2 text-[11.5px] text-[var(--color-ink-500)]">
        <input
          type="checkbox"
          checked={showResolved}
          onChange={(e) => setShowResolved(e.target.checked)}
          className="accent-[var(--color-brand-500)]"
        />
        Show resolved
      </label>

      {visible.length === 0 && (
        <p className="py-8 text-center text-[12.5px] text-[var(--color-ink-400)]">
          No comments yet. Pick the comment tool (C) and click anything on the canvas.
        </p>
      )}

      <div className="space-y-2">
        {visible.map((thread) => {
          const anchor = thread.elementId ? elements.find((e) => e.id === thread.elementId) : null
          const first = thread.replies[0]
          return (
            <button
              key={thread.id}
              className="w-full rounded-xl border border-[var(--color-line)] p-2.5 text-left transition hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)]"
              onClick={() => {
                setActiveThread(thread.id)
                if (anchor) zoomToFit([anchor.id], 240)
              }}
            >
              <div className="mb-1 flex items-center gap-1.5">
                <span className="truncate text-[11.5px] font-semibold text-[var(--color-ink-900)]">
                  {first?.authorName ?? 'New thread'}
                </span>
                <span className="ml-auto shrink-0 text-[10px] text-[var(--color-ink-400)]">
                  {relativeTime(thread.createdAt)}
                </span>
                <span
                  role="button"
                  tabIndex={0}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded text-[var(--color-ink-400)] hover:bg-[var(--color-surface)] hover:text-emerald-600"
                  onClick={(e) => {
                    e.stopPropagation()
                    resolveThread(thread.id, !thread.resolved)
                  }}
                  title={thread.resolved ? 'Reopen' : 'Resolve'}
                >
                  <IconCheck size={13} />
                </span>
              </div>
              <p className="line-clamp-2 text-[12px] text-[var(--color-ink-700)]">
                {first?.body ?? 'Empty thread — click to add the first note.'}
              </p>
              {anchor && (
                <p className="mt-1 truncate text-[10.5px] text-[var(--color-ink-400)]">
                  on {anchor.family === 'block' ? anchor.kind : `${anchor.kind} shape`}
                </p>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* -------------------------------- history ------------------------------- */

function HistoryPanel() {
  const past = useStore((s) => s.past)
  const restore = useStore((s) => s.restore)
  const me = useStore((s) => s.me)
  const peers = useStore((s) => s.peers)

  const nameOf = (id: string) => (id === me.id ? 'You' : (peers[id]?.name ?? 'A collaborator'))
  const entries = [...past].reverse().slice(0, 40)

  return (
    <div className="p-3">
      {entries.length === 0 && (
        <p className="py-8 text-center text-[12.5px] text-[var(--color-ink-400)]">
          Every change you make lands here. Restore any point without losing what came after.
        </p>
      )}
      <ol className="relative space-y-0.5 pl-4">
        <span className="absolute top-2 bottom-2 left-[5px] w-px bg-[var(--color-line)]" />
        {entries.map((entry, i) => (
          <li key={entry.id} className="group relative flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--color-shell)]">
            <span
              className={`absolute -left-[15px] h-[9px] w-[9px] rounded-full ring-2 ring-[var(--color-surface)] ${
                i === 0 ? 'bg-[var(--color-brand-500)]' : 'bg-[var(--color-line-strong)]'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12px] font-medium text-[var(--color-ink-900)]">{entry.label}</div>
              <div className="truncate text-[10.5px] text-[var(--color-ink-400)]">
                {nameOf(entry.authorId)} · {relativeTime(entry.at)}
              </div>
            </div>
            <button
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-brand-600)] opacity-0 transition group-hover:opacity-100 hover:bg-[var(--color-brand-100)]"
              onClick={() => restore(entry.id)}
            >
              Restore
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}

/* --------------------------------- share -------------------------------- */

interface BoardMemberView {
  id: string
  name: string
  email: string | null
  color: string
  initials: string
  role: Role
}

interface BoardView {
  id: string
  name: string
  role: Role
  shareRole: Role
  shareEnabled: boolean
  /** Only the owner is told the token, since only the owner can revoke it. */
  shareUrl: string | null
  members: BoardMemberView[]
}

function SharePanel() {
  const role = useStore((s) => s.role)
  const boardId = useStore((s) => s.boardId)
  const peers = useStore((s) => s.peers)
  const me = useStore((s) => s.me)
  const canEdit = useStore((s) => s.canEdit)
  const renameMe = useStore((s) => s.renameMe)
  const connection = useStore((s) => s.connection)
  const rename = useAuth((s) => s.rename)

  const [board, setBoard] = useState<BoardView | null>(null)
  const [copied, setCopied] = useState(false)
  const [name, setName] = useState(me.name)
  const [busy, setBusy] = useState(false)

  useEffect(() => setName(me.name), [me.name])

  useEffect(() => {
    if (!boardId) return
    let live = true
    void api<{ board: BoardView }>(`/api/boards/${boardId}`)
      .then((data) => live && setBoard(data.board))
      .catch(() => live && setBoard(null))
    return () => {
      live = false
    }
  }, [boardId])

  const isOwner = board?.role === 'owner'
  const shareLink = board?.shareUrl ? `${location.origin}${board.shareUrl}` : null

  const copy = async () => {
    if (!shareLink) return
    await navigator.clipboard?.writeText(shareLink).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  /** Patch the board and fold the reply back in, so the panel never drifts. */
  const patch = async (body: Record<string, unknown>) => {
    if (!boardId || busy) return
    setBusy(true)
    try {
      const data = await api<{ board: Partial<BoardView> }>(`/api/boards/${boardId}`, {
        method: 'PATCH',
        body,
      })
      setBoard((prev) => (prev ? { ...prev, ...data.board } : prev))
    } catch {
      /* the panel keeps showing the server's last known answer */
    } finally {
      setBusy(false)
    }
  }

  const rotate = async () => {
    if (!boardId || busy) return
    if (!confirm('Replace the share link? Anyone holding the old one can no longer use it.')) return
    setBusy(true)
    try {
      const data = await api<{ shareUrl: string }>(`/api/boards/${boardId}/share/rotate`, {
        method: 'POST',
      })
      setBoard((prev) => (prev ? { ...prev, shareUrl: data.shareUrl } : prev))
    } finally {
      setBusy(false)
    }
  }

  const commitName = async () => {
    const trimmed = name.trim()
    if (!trimmed || trimmed === me.name) return
    try {
      await rename(trimmed)
      renameMe(trimmed)
      // The peer name is stamped from the account at upgrade, so the room only
      // learns about a rename on the next handshake.
      reconnectCollaboration()
    } catch {
      setName(me.name)
    }
  }

  const livePeerIds = new Set(Object.values(peers).map((p) => p.userId))

  return (
    <div className="space-y-4 p-3.5">
      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <h3 className="text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
            Share link
          </h3>
          <ConnectionPill connection={connection} />
        </div>

        {!isOwner && (
          <p className="rounded-lg bg-[var(--color-shell)] px-2.5 py-2 text-[11.5px] leading-snug text-[var(--color-ink-500)]">
            {board
              ? `You joined this board as ${board.role}. Only its owner can hand out the link.`
              : 'Loading…'}
          </p>
        )}

        {isOwner && shareLink && (
          <>
            <div className="flex gap-1.5">
              <input
                readOnly
                value={shareLink}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 truncate rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[12px] text-[var(--color-ink-900)]"
              />
              <button
                className="shrink-0 rounded-lg bg-[var(--color-ink-900)] px-2.5 text-[11.5px] font-semibold text-[var(--color-on-ink)]"
                onClick={copy}
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <label className="mt-2 flex items-center gap-2 text-[11.5px] text-[var(--color-ink-700)]">
              <input
                type="checkbox"
                checked={board.shareEnabled}
                disabled={busy}
                onChange={(e) => void patch({ shareEnabled: e.target.checked })}
                className="accent-[var(--color-brand-500)]"
              />
              Anyone signed in with this link can join
            </label>

            <p className="mt-2 text-[11px] leading-snug text-[var(--color-ink-400)]">
              Opening the link asks people to sign in first — the board is never readable to
              someone without an account.
            </p>

            <button
              onClick={rotate}
              disabled={busy}
              className="mt-2 text-[11px] font-medium text-[var(--color-ink-500)] underline decoration-dotted underline-offset-2 hover:text-[var(--color-ink-900)] disabled:opacity-50"
            >
              Replace the link
            </button>
          </>
        )}
      </section>

      {isOwner && board && (
        <section>
          <h3 className="mb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
            People who join get
          </h3>
          <div className="space-y-1">
            {ROLES.map((r) => (
              <button
                key={r.value}
                disabled={busy}
                onClick={() => void patch({ shareRole: r.value })}
                className={`flex w-full items-start gap-2 rounded-xl border p-2.5 text-left transition disabled:opacity-60 ${
                  board.shareRole === r.value
                    ? 'border-[var(--color-brand-400)] bg-[var(--color-brand-50)]'
                    : 'border-[var(--color-line)] hover:bg-[var(--color-shell)]'
                }`}
              >
                <span
                  className={`mt-[3px] grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border-2 ${
                    board.shareRole === r.value
                      ? 'border-[var(--color-brand-500)]'
                      : 'border-[var(--color-line-strong)]'
                  }`}
                >
                  {board.shareRole === r.value && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-brand-500)]" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-semibold text-[var(--color-ink-900)]">
                    {r.label}
                  </span>
                  <span className="block text-[11px] leading-snug text-[var(--color-ink-400)]">
                    {r.hint}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[10.5px] leading-snug text-[var(--color-ink-400)]">
            Applies to people joining from now on. Change someone already here in the list below.
          </p>
        </section>
      )}

      <section>
        <h3 className="mb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
          Your name
        </h3>
        <input
          data-typing
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void commitName()}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          placeholder="How you appear to others"
          className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[12.5px] outline-none focus:border-[var(--color-brand-400)]"
        />
      </section>

      <section>
        <h3 className="mb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
          On this board · {board?.members.length ?? 1}
        </h3>
        <div className="space-y-1.5">
          {(board?.members ?? []).map((member) => (
            <PersonRow
              key={member.id}
              name={member.id === me.userId ? `${member.name} (you)` : member.name}
              color={member.color}
              initials={member.initials}
              note={member.role}
              live={livePeerIds.has(member.id) || member.id === me.userId}
            />
          ))}
          {!board && (
            <PersonRow name={`${me.name} (you)`} color={me.color} initials={me.initials} note={role} live />
          )}
        </div>
      </section>

      {canEdit() && (
        <section className="border-t border-[var(--color-line)] pt-3">
          <button
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--color-line)] py-2 text-[12px] font-medium text-rose-600 transition hover:bg-rose-50"
            onClick={() => {
              if (!confirm('Reset the board for everyone connected? This cannot be undone.')) return
              useStore.getState().pushHistory('Reset canvas')
              useStore.setState({ elements: buildSeedBoard().elements, comments: [], selection: [] })
              if (boardId) clearSnapshot(boardId)
            }}
          >
            <IconTrash size={14} />
            Reset canvas
          </button>
        </section>
      )}
    </div>
  )
}

function ConnectionPill({ connection }: { connection: 'connecting' | 'online' | 'offline' }) {
  const copy = {
    online: { label: 'Live', tone: 'text-emerald-700 bg-emerald-50', dot: 'bg-emerald-500' },
    connecting: { label: 'Connecting', tone: 'text-amber-700 bg-amber-50', dot: 'bg-amber-500' },
    offline: { label: 'Offline', tone: 'text-rose-700 bg-rose-50', dot: 'bg-rose-500' },
  }[connection]

  return (
    <span className={`flex items-center gap-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${copy.tone}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${copy.dot} ${connection === 'online' ? '' : 'animate-pulse'}`} />
      {copy.label}
    </span>
  )
}

function PersonRow({
  name,
  color,
  initials,
  note,
  live,
}: {
  name: string
  color: string
  initials: string
  note: string
  /** Membership is durable; presence is not. The dot marks who is here now. */
  live?: boolean
}) {
  return (
    <div className="flex items-center gap-2">
      <span
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[9.5px] font-bold text-white"
        style={{ background: color }}
      >
        {initials}
      </span>
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--color-ink-900)]">{name}</span>
      {live && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" title="Here now" />}
      <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-[var(--color-ink-400)]">
        {note === 'viewer' && <IconEye size={11} />}
        {note}
      </span>
    </div>
  )
}
