/* ------------------------------------------------------------------ *
 * Per-person board preferences: which boards are starred, and when this
 * browser last opened each one.
 *
 * Both are properties of the viewer rather than of the board, and neither is
 * worth a round trip on a screen that already renders before the list
 * arrives — so they live in localStorage and are read synchronously. The
 * consequence is honest and small: star a board here and it is starred on
 * this machine.
 * ------------------------------------------------------------------ */

import { useSyncExternalStore } from 'react'

const STARRED_KEY = 'colab-ai:starred'
const OPENED_KEY = 'colab-ai:last-opened'

interface Prefs {
  starred: string[]
  opened: Record<string, number>
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode — the choice simply will not outlive the tab */
  }
}

let state: Prefs = {
  starred: typeof localStorage === 'undefined' ? [] : read<string[]>(STARRED_KEY, []),
  opened: typeof localStorage === 'undefined' ? {} : read<Record<string, number>>(OPENED_KEY, {}),
}

const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The whole preference object, replaced (never mutated) on every change. */
export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, () => state, () => state)
}

export function toggleStar(boardId: string) {
  const starred = state.starred.includes(boardId)
    ? state.starred.filter((id) => id !== boardId)
    : [...state.starred, boardId]
  state = { ...state, starred }
  write(STARRED_KEY, starred)
  emit()
}

/** Drop everything remembered about a board — for one that was deleted. */
export function forgetBoard(boardId: string) {
  const starred = state.starred.filter((id) => id !== boardId)
  const opened = { ...state.opened }
  delete opened[boardId]
  state = { starred, opened }
  write(STARRED_KEY, starred)
  write(OPENED_KEY, opened)
  emit()
}

/** Called as a board is opened, which is what the "Last opened" column reads. */
export function markOpened(boardId: string) {
  const opened = { ...state.opened, [boardId]: Date.now() }
  state = { ...state, opened }
  write(OPENED_KEY, opened)
  emit()
}
