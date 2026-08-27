/* ------------------------------------------------------------------ *
 * Who is signed in.
 *
 * Kept apart from the document store: the board comes and goes as you move
 * between boards, but the session outlives all of it. Nothing here is
 * persisted client-side — the cookie is the session, and `bootstrap` asks the
 * server who that cookie belongs to on every load.
 * ------------------------------------------------------------------ */

import { create } from 'zustand'
import { api } from '../lib/api'

export interface AuthUser {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  color: string
  initials: string
}

type Status = 'loading' | 'authed' | 'anon'

interface AuthState {
  user: AuthUser | null
  status: Status
  /** Whether the server has Google configured, so the button can be hidden. */
  googleAvailable: boolean

  bootstrap: () => Promise<void>
  signup: (input: { email: string; password: string; name?: string }) => Promise<void>
  login: (input: { email: string; password: string }) => Promise<void>
  logout: () => Promise<void>
  rename: (name: string) => Promise<void>
}

/** Presence of the marker only; its value carries no authority. */
const hasSessionHint = () => document.cookie.split('; ').some((c) => c.startsWith('cai_session='))

export const useAuth = create<AuthState>()((set) => ({
  user: null,
  status: 'loading',
  googleAvailable: false,

  bootstrap: async () => {
    // The server drops a readable marker beside the httpOnly cookies. Without
    // it there is certainly no session, so asking is two requests wasted and a
    // flash of the wrong screen.
    if (hasSessionHint()) {
      try {
        const { user } = await api<{ user: AuthUser }>('/api/auth/me')
        set({ user, status: 'authed' })
      } catch {
        set({ user: null, status: 'anon' })
      }
    } else {
      set({ user: null, status: 'anon' })
    }

    try {
      const config = await api<{ google: boolean }>('/api/auth/config')
      set({ googleAvailable: config.google })
    } catch {
      set({ googleAvailable: false })
    }
  },

  signup: async (input) => {
    const { user } = await api<{ user: AuthUser }>('/api/auth/signup', {
      method: 'POST',
      body: input,
      noRetry: true,
    })
    set({ user, status: 'authed' })
  },

  login: async (input) => {
    const { user } = await api<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: input,
      noRetry: true,
    })
    set({ user, status: 'authed' })
  },

  logout: async () => {
    try {
      await api('/api/auth/logout', { method: 'POST', noRetry: true })
    } finally {
      set({ user: null, status: 'anon' })
    }
  },

  rename: async (name) => {
    const { user } = await api<{ user: AuthUser }>('/api/me', { method: 'PATCH', body: { name } })
    set({ user })
  },
}))
