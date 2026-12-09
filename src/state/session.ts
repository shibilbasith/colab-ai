/* ------------------------------------------------------------------ *
 * The session as this browser sees it: the shared timer.
 *
 * Read-only from here. Every change is an intent sent to the room, which
 * applies it (see facilitation.ts) and sends back a fresh view — so there
 * is no local copy to drift, and a refused intent simply never shows up.
 * ------------------------------------------------------------------ */

import { create } from 'zustand'
import type { FacilitationAction, FacilitationView } from './facilitation'

interface SessionState {
  view: FacilitationView | null
  /** Server clock minus ours, so a countdown ends at the same moment for everyone. */
  skew: number
  receive: (view: FacilitationView) => void
  reset: () => void
}

export const useSession = create<SessionState>()((set) => ({
  view: null,
  skew: 0,
  receive: (view) => set({ view, skew: view.now - Date.now() }),
  reset: () => set({ view: null, skew: 0 }),
}))

/** Now, on the server's clock. */
export const serverNow = () => Date.now() + useSession.getState().skew

let sender: ((action: FacilitationAction) => boolean) | null = null

/** Collab registers the open socket here; null while disconnected. */
export const setSessionSender = (next: typeof sender) => {
  sender = next
}

/** Send an intent. False when there is no connection to send it on. */
export const act = (action: FacilitationAction): boolean => sender?.(action) ?? false
