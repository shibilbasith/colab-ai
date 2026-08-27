/* ------------------------------------------------------------------ *
 * The home screen: every board you own or have been let into.
 *
 * The first screen after signing in, and the only place a board is created.
 * Everything reachable from here you are already a member of — a board you
 * have not joined is invisible until someone hands you its link.
 * ------------------------------------------------------------------ */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError } from '../../lib/api'
import { navigate } from '../../lib/router'
import { atBoardLimit, useBilling } from '../../state/billing'
import { UpgradeDialog } from '../billing/UpgradeDialog'
import { BoardsSection, type Layout, type Owner, type Sort } from './BoardsSection'
import { ConfirmDialog } from './ConfirmDialog'
import { HomeHeader } from './HomeHeader'
import { forgetBoard, markOpened, toggleStar, usePrefs } from './prefs'
import { Sidebar, type View } from './Sidebar'
import { Templates, type Template } from './Templates'
import type { BoardSummary } from './types'
import { useAuth } from '../../state/auth'
import { clearSnapshot } from '../../state/persist'
import type { TemplateId } from '../../state/templates'

/** Presence changes without anything on this screen doing so — poll for it. */
const PRESENCE_POLL_MS = 20_000

const LAYOUT_KEY = 'colab-ai:home-layout'

const TITLES: Record<View, string> = {
  home: 'Boards in this team',
  recent: 'Recently opened',
  starred: 'Starred boards',
  shared: 'Shared with me',
}

export function Home() {
  const me = useAuth((s) => s.user)
  const prefs = usePrefs()
  const summary = useBilling((s) => s.summary)
  const loadBilling = useBilling((s) => s.load)
  const openUpgrade = useBilling((s) => s.openUpgrade)

  const [boards, setBoards] = useState<BoardSummary[] | null>(null)
  const [error, setError] = useState<string | null>(linkError())
  const [notice, setNotice] = useState<string | null>(null)
  const [creating, setCreating] = useState<TemplateId | null>(null)
  const [pendingDelete, setPendingDelete] = useState<BoardSummary | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [view, setView] = useState<View>('home')
  const [query, setQuery] = useState('')
  const [owner, setOwner] = useState<Owner>('anyone')
  const [sort, setSort] = useState<Sort>('opened')
  const [layout, setLayout] = useState<Layout>(loadLayout)

  /* ------------------------------- loading ------------------------------ */

  const load = useCallback(async (quiet = false) => {
    try {
      const data = await api<{ boards: BoardSummary[] }>('/api/boards')
      setBoards(data.boards)
    } catch {
      if (!quiet) {
        setError('Could not load your boards.')
        setBoards([])
      }
    }
  }, [])

  useEffect(() => {
    void load()
    void loadBilling()
  }, [load, loadBilling])

  /* Back from Stripe. The plan itself is granted by the webhook, which may
   * land a moment after the redirect does — so the summary is re-read a
   * couple of times rather than once, and the banner says "activating" until
   * it actually reports Premium. */
  useEffect(() => {
    const outcome = new URLSearchParams(location.search).get('billing')
    if (!outcome) return
    history.replaceState(null, '', location.pathname)

    if (outcome === 'cancelled') return setNotice('Checkout cancelled — you are still on the Free plan.')
    if (outcome === 'updated') {
      void loadBilling(true)
      return setNotice('Billing updated.')
    }

    setNotice('Payment received — activating Premium…')
    let tries = 0
    const timer = window.setInterval(() => {
      void loadBilling(true).then(() => {
        if (useBilling.getState().summary?.plan === 'pro') {
          window.clearInterval(timer)
          setNotice('Premium is active. Unlimited boards, and the AI bar is unlocked.')
        } else if (++tries >= 6) {
          window.clearInterval(timer)
          setNotice('Payment received. Premium will appear here shortly.')
        }
      })
    }, 2000)
    return () => window.clearInterval(timer)
  }, [loadBilling])

  // Only while the tab is in front: a backgrounded home screen has nobody
  // reading its avatars.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true)
    }, PRESENCE_POLL_MS)
    return () => window.clearInterval(timer)
  }, [load])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  /* ------------------------------- actions ------------------------------ */

  const create = async (template: TemplateId, name: string) => {
    if (creating) return

    // Caught here so the sixth board opens the pricing card instead of a
    // failed request. The server refuses it too — this is only the kinder
    // version of the same rule.
    if (atBoardLimit(summary)) {
      return openUpgrade(
        `You are using all ${summary?.limits.boards} boards on the Free plan. Premium removes the limit.`,
      )
    }

    setCreating(template)
    try {
      const { board } = await api<{ board: { id: string } }>('/api/boards', {
        method: 'POST',
        body: { name, template },
      })
      markOpened(board.id)
      navigate(`/b/${board.id}`)
    } catch (err) {
      setCreating(null)
      // 402: the limit moved under us, or another tab spent the last board.
      if (err instanceof ApiError && err.status === 402) {
        void loadBilling(true)
        return openUpgrade(err.message)
      }
      setError('Could not create a board.')
    }
  }

  const open = (board: BoardSummary) => {
    markOpened(board.id)
    navigate(`/b/${board.id}`)
  }

  const rename = async (board: BoardSummary) => {
    const name = window.prompt('Rename board', board.name)?.trim()
    if (!name || name === board.name) return
    // Paint the new name first; the request only confirms it.
    setBoards((list) => list?.map((b) => (b.id === board.id ? { ...b, name } : b)) ?? list)
    try {
      await api(`/api/boards/${board.id}`, { method: 'PATCH', body: { name } })
    } catch {
      setError('Could not rename that board.')
      void load()
    }
  }

  const remove = async (board: BoardSummary) => {
    setDeleting(true)
    try {
      await api(`/api/boards/${board.id}`, { method: 'DELETE' })
      setBoards((list) => list?.filter((b) => b.id !== board.id) ?? list)
      // Nothing local should outlive the board: the cached document, the
      // star, and its place in "Last opened" all go with it.
      clearSnapshot(board.id)
      forgetBoard(board.id)
      // A deleted board gives an allowance back — the meter should say so
      // before the person goes looking for the New board button.
      void loadBilling(true)
      setNotice(`“${board.name}” was deleted.`)
      setPendingDelete(null)
    } catch {
      setError('Could not delete that board. Only its owner can.')
      setPendingDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  const copyLink = async (board: BoardSummary) => {
    const url = `${location.origin}/b/${board.id}`
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Board link copied. Only members can open it — share from inside the board to invite.')
    } catch {
      setError(url)
    }
  }

  /* ------------------------------ the list ------------------------------ */

  const visible = useMemo(() => {
    if (!boards) return []
    const needle = query.trim().toLowerCase()

    return boards
      .filter((board) => {
        if (needle && !board.name.toLowerCase().includes(needle)) return false
        if (owner === 'me' && board.owner.id !== me?.id) return false
        if (owner === 'others' && board.owner.id === me?.id) return false
        if (view === 'starred' && !prefs.starred.includes(board.id)) return false
        if (view === 'shared' && board.role === 'owner') return false
        if (view === 'recent' && !prefs.opened[board.id]) return false
        return true
      })
      .sort((a, b) => {
        if (sort === 'name') return a.name.localeCompare(b.name)
        if (sort === 'modified') return +new Date(b.updatedAt) - +new Date(a.updatedAt)
        // "Last opened" falls back to when the board last changed, so a board
        // this browser has never opened still sorts somewhere sensible.
        const at = prefs.opened[a.id] ?? +new Date(a.updatedAt)
        const bt = prefs.opened[b.id] ?? +new Date(b.updatedAt)
        return bt - at
      })
  }, [boards, query, owner, view, sort, prefs, me?.id])

  const counts = useMemo<Record<View, number>>(
    () => ({
      home: boards?.length ?? 0,
      recent: boards?.filter((b) => prefs.opened[b.id]).length ?? 0,
      starred: boards?.filter((b) => prefs.starred.includes(b.id)).length ?? 0,
      shared: boards?.filter((b) => b.role !== 'owner').length ?? 0,
    }),
    [boards, prefs],
  )

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--color-shell)]">
      <Sidebar
        view={view}
        onView={setView}
        query={query}
        onQuery={setQuery}
        counts={counts}
        onCreate={() => void create('blank', 'Untitled')}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <HomeHeader
          creating={creating !== null}
          onCreate={() => void create('blank', 'Untitled')}
        />

        <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-6 py-6 lg:px-9">
          <div className="mx-auto max-w-[1180px]">
            {error && (
              <p className="mb-5 flex items-center justify-between gap-4 rounded-xl bg-[color-mix(in_srgb,#f43f5e_10%,transparent)] px-4 py-2.5 text-[13px] text-[#e11d48]">
                {error}
                <button onClick={() => setError(null)} className="text-[12px] font-medium underline">
                  Dismiss
                </button>
              </p>
            )}

            <Templates
              busy={creating}
              onPick={(template: Template) => void create(template.id, template.boardName)}
            />

            <BoardsSection
              title={TITLES[view]}
              boards={visible}
              total={boards?.length ?? 0}
              loading={boards === null}
              starred={prefs.starred}
              openedAt={prefs.opened}
              owner={owner}
              onOwner={setOwner}
              sort={sort}
              onSort={setSort}
              layout={layout}
              onLayout={(next) => {
                setLayout(next)
                saveLayout(next)
              }}
              onCreate={() => void create('blank', 'Untitled')}
              onOpen={open}
              onStar={(board) => toggleStar(board.id)}
              onRename={(board) => void rename(board)}
              onCopyLink={(board) => void copyLink(board)}
              onDelete={setPendingDelete}
            />
          </div>
        </main>
      </div>

      {pendingDelete && (
        <ConfirmDialog
          title={`Delete “${pendingDelete.name}”?`}
          confirmLabel="Delete board"
          busy={deleting}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => void remove(pendingDelete)}
          body={
            <>
              This deletes the board for everyone —{' '}
              {pendingDelete.memberCount === 1
                ? 'you are its only member'
                : `all ${pendingDelete.memberCount} members`}
              , including anyone on it right now. The document goes with it and cannot be
              restored.
            </>
          }
        />
      )}

      {notice && (
        <div className="island rise pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 px-4 py-2.5 text-[12.5px] text-[var(--color-ink-700)]">
          {notice}
        </div>
      )}

      <UpgradeDialog />
    </div>
  )
}

/* ------------------------------- helpers -------------------------------- */

/** A join link that did not work redirects back here with a reason. */
function linkError(): string | null {
  const reason = new URLSearchParams(location.search).get('error')
  if (reason === 'bad_link') return 'That link is not valid — it may have been rotated.'
  if (reason === 'link_disabled') return 'Sharing is turned off for that board.'
  if (reason === 'deleted') return 'That board was deleted by its owner.'
  return null
}

function loadLayout(): Layout {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

function saveLayout(layout: Layout) {
  try {
    localStorage.setItem(LAYOUT_KEY, layout)
  } catch {
    /* the preference just will not outlive the tab */
  }
}
