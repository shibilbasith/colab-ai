/* ------------------------------------------------------------------ *
 * A five-route router.
 *
 * Small enough not to warrant a dependency: the app has one real screen and
 * a handful of shells around it. Paths, not hashes, because /join/<token> is
 * a server redirect and a hash would never reach it.
 * ------------------------------------------------------------------ */

import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'boards' }
  | { name: 'login'; next: string }
  | { name: 'signup'; next: string }
  | { name: 'board'; id: string }
  /** The public, read-only view. `embed` drops the chrome for an iframe. */
  | { name: 'public'; token: string; embed: boolean }
  | { name: 'unknown' }

export function parse(url: string): Route {
  const { pathname, searchParams } = new URL(url, location.origin)
  const next = searchParams.get('next') || '/'

  if (pathname === '/') return { name: 'boards' }
  if (pathname === '/login') return { name: 'login', next }
  if (pathname === '/signup') return { name: 'signup', next }

  const publicView = /^\/p\/([\w-]+)\/?$/.exec(pathname)
  if (publicView) return { name: 'public', token: publicView[1], embed: searchParams.get('embed') === '1' }

  const board = /^\/b\/([\w-]+)\/?$/.exec(pathname)
  if (board) return { name: 'board', id: board[1] }

  return { name: 'unknown' }
}

/* ------------------------------- the store ------------------------------ */

const listeners = new Set<() => void>()
let current = typeof location === 'undefined' ? '/' : location.pathname + location.search

const emit = () => {
  current = location.pathname + location.search
  for (const listener of listeners) listener()
}

if (typeof window !== 'undefined') window.addEventListener('popstate', emit)

export function navigate(path: string, { replace = false } = {}) {
  if (path === current) return
  history[replace ? 'replaceState' : 'pushState'](null, '', path)
  // The landing page is the one screen tall enough to be scrolled; arriving
  // at a new route halfway down the last one is never what was meant.
  if (typeof window !== 'undefined') window.scrollTo(0, 0)
  emit()
}

/** A full page load, for the server routes (/join/…) that are not ours. */
export const hardNavigate = (path: string) => {
  location.href = path
}

export function useRoute(): Route {
  const path = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => '/',
  )
  return parse(path)
}

/** The path to come back to after signing in. */
export const currentPath = () => location.pathname + location.search
