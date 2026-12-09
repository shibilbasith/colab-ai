/* ------------------------------------------------------------------ *
 * The inbox: where an @mention waits for the person it names.
 *
 * Read on open, on focus, and once a minute while the home screen is up.
 * Opening an item lands on the board with its thread open, through the
 * same `?find=` arrival a search result uses.
 * ------------------------------------------------------------------ */

import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { relativeTime } from '../../lib/format'
import { navigate } from '../../lib/router'
import { IconBell } from '../Icons'
import { MenuPanel, useDismiss } from './Menu'

interface Item {
  id: string
  kind: string
  boardId: string
  boardName: string
  threadId: string
  actorName: string
  body: string
  read: boolean
  at: number
}

const POLL_MS = 60_000

export function Inbox() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  const [unread, setUnread] = useState(0)
  const ref = useDismiss(open, () => setOpen(false))

  const load = useCallback(async () => {
    try {
      const r = await api<{ items: Item[]; unread: number }>('/api/notifications')
      setItems(r.items)
      setUnread(r.unread)
    } catch {
      // An inbox that cannot load is an empty one; the next poll tries again.
    }
  }, [])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), POLL_MS)
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [load])

  const markAll = async () => {
    setItems((list) => list.map((i) => ({ ...i, read: true })))
    setUnread(0)
    await api('/api/notifications/read', { method: 'POST', body: {} }).catch(() => {})
  }

  const openItem = (item: Item) => {
    if (!item.read) void api('/api/notifications/read', { method: 'POST', body: { ids: [item.id] } }).catch(() => {})
    navigate(`/b/${item.boardId}?find=comment:${encodeURIComponent(item.threadId)}`)
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => {
          setOpen((v) => !v)
          if (!open) void load()
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        title="Notifications"
        className="relative grid h-[34px] w-[34px] place-items-center rounded-xl text-[var(--color-ink-700)] transition hover:bg-[var(--color-shell)]"
      >
        <IconBell size={18} />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--color-brand-500)] px-1 text-[9.5px] font-bold text-[var(--color-on-brand)] ring-2 ring-[var(--color-surface)]">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <MenuPanel align="right" width={320}>
          <div className="flex items-center justify-between px-2 pt-1 pb-2">
            <span className="text-[12.5px] font-semibold text-[var(--color-ink-900)]">Notifications</span>
            {unread > 0 && (
              <button
                className="rounded px-1.5 py-0.5 text-[11.5px] font-medium text-[var(--color-ink-500)] hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
                onClick={() => void markAll()}
              >
                Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="px-2 pt-2 pb-4 text-[12px] leading-snug text-[var(--color-ink-400)]">
              Nothing yet. When someone @mentions you in a comment, it lands here.
            </p>
          ) : (
            <ul className="thin-scroll max-h-[380px] overflow-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    role="menuitem"
                    className="flex w-full gap-2.5 rounded-lg px-2 py-2 text-left transition hover:bg-[var(--color-brand-50)]"
                    onClick={() => openItem(item)}
                  >
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read ? 'bg-transparent' : 'bg-[var(--color-brand-500)]'}`}
                      aria-label={item.read ? undefined : 'Unread'}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] leading-snug text-[var(--color-ink-700)]">
                        <b className="font-semibold text-[var(--color-ink-900)]">{item.actorName}</b> mentioned you on{' '}
                        <b className="font-semibold text-[var(--color-ink-900)]">{item.boardName}</b>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[11.5px] text-[var(--color-ink-500)]">
                        {item.body}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] text-[var(--color-ink-400)]">
                        {relativeTime(item.at)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </MenuPanel>
      )}
    </div>
  )
}
