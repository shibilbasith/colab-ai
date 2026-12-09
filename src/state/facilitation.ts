/* ------------------------------------------------------------------ *
 * Running a session: a shared timer, and dot voting.
 *
 * It cannot ride the element deltas — it is not an element, and everyone
 * must see the same clock. So the room holds this state, clients send
 * intents, and the server applies them one at a time through `reduce`
 * below and sends the result to everyone.
 *
 * Pure on purpose: the server runs it, and nothing here may reach for the
 * browser's store.
 * ------------------------------------------------------------------ */

import type { Role } from '../types'

export interface TimerState {
  /** Server clock, ms, when it reaches zero. Null while paused. */
  endsAt: number | null
  /** What was left when it was paused. Null while running. */
  remaining: number | null
  /** What it was set to, for the progress ring. Grows with "+1 min". */
  duration: number
  startedBy: string
}

/**
 * A round of dot voting. Ballots are secret while it is open — each person
 * sees only their own dots and how many have been cast — and the tally is
 * shown to everyone once an editor reveals it.
 */
export interface VoteState {
  phase: 'open' | 'revealed'
  /** Dots each person has to spend. */
  per: number
  startedBy: string
  /** Per account, one entry per dot: two dots on one note is two entries. */
  ballots: Record<string, string[]>
}

/** The room's copy. Never saved: a timer does not outlive the room. */
export interface Facilitation {
  timer: TimerState | null
  vote: VoteState | null
}

export type FacilitationAction =
  | { a: 'timer.start'; ms: number }
  | { a: 'timer.pause' }
  | { a: 'timer.resume' }
  | { a: 'timer.add'; ms: number }
  | { a: 'timer.stop' }
  | { a: 'vote.start'; per: number }
  | { a: 'vote.cast'; id: string }
  | { a: 'vote.retract'; id: string }
  | { a: 'vote.reveal' }
  | { a: 'vote.end' }

/** One person's view of the round: their own dots, and the tally once shown. */
export interface VoteView {
  phase: 'open' | 'revealed'
  per: number
  startedBy: string
  mine: string[]
  /** People who have spent at least one dot. */
  voters: number
  /** Dots spent across the room. */
  cast: number
  /** Element id to dots — only once revealed. */
  tally: Record<string, number> | null
}

/** What the room is shown. */
export interface FacilitationView {
  timer: TimerState | null
  vote: VoteView | null
  /** The server's clock when this was sent, so a client can correct its own. */
  now: number
}

export const TIMER_MIN = 10_000
export const TIMER_MAX = 2 * 60 * 60_000
export const TIMER_PRESETS = [1, 3, 5, 10, 15] as const

export const VOTE_PRESETS = [3, 5, 10] as const
const VOTE_MAX = 20

export const emptyFacilitation = (): Facilitation => ({ timer: null, vote: null })

const RANK: Record<Role, number> = { viewer: 0, commenter: 1, editor: 2, owner: 3 }

export interface Actor {
  userId: string
  name: string
  role: Role
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Remaining time on a timer at `now`, whether running or paused. */
export function timeLeft(timer: TimerState, now: number): number {
  return timer.endsAt === null ? (timer.remaining ?? 0) : Math.max(0, timer.endsAt - now)
}

/**
 * Apply one intent. Returns the next state, or null when the actor may not
 * do it or it would change nothing — the caller then sends nothing out.
 *
 * Running the clock and the vote is the editors' job; anyone who may
 * comment may vote.
 */
export function reduce(state: Facilitation, action: FacilitationAction, actor: Actor, now: number): Facilitation | null {
  const balloting = action?.a === 'vote.cast' || action?.a === 'vote.retract'
  if (RANK[actor.role] < (balloting ? RANK.commenter : RANK.editor)) return null
  const { timer, vote } = state

  switch (action?.a) {
    case 'timer.start': {
      const ms = clamp(Math.round(Number(action.ms) || 0), TIMER_MIN, TIMER_MAX)
      return { ...state, timer: { endsAt: now + ms, remaining: null, duration: ms, startedBy: actor.name } }
    }

    case 'timer.pause':
      if (!timer || timer.endsAt === null) return null
      return { ...state, timer: { ...timer, endsAt: null, remaining: timeLeft(timer, now) } }

    case 'timer.resume':
      if (!timer || timer.endsAt !== null || !timer.remaining) return null
      return { ...state, timer: { ...timer, endsAt: now + timer.remaining, remaining: null } }

    case 'timer.add': {
      if (!timer) return null
      const ms = clamp(Math.round(Number(action.ms) || 0), 1_000, 10 * 60_000)
      const left = Math.min(TIMER_MAX, timeLeft(timer, now) + ms)
      // A finished timer given another minute starts running again.
      const next: TimerState =
        timer.endsAt === null && timer.remaining
          ? { ...timer, remaining: left }
          : { ...timer, endsAt: now + left, remaining: null }
      return { ...state, timer: { ...next, duration: Math.max(timer.duration, left) } }
    }

    case 'timer.stop':
      if (!timer) return null
      return { ...state, timer: null }

    case 'vote.start': {
      const per = clamp(Math.round(Number(action.per) || 0), 1, VOTE_MAX)
      return { ...state, vote: { phase: 'open', per, startedBy: actor.name, ballots: {} } }
    }

    case 'vote.cast': {
      if (!vote || vote.phase !== 'open' || typeof action.id !== 'string' || !action.id) return null
      const mine = vote.ballots[actor.userId] ?? []
      if (mine.length >= vote.per) return null
      const ballots = { ...vote.ballots, [actor.userId]: [...mine, action.id.slice(0, 64)] }
      return { ...state, vote: { ...vote, ballots } }
    }

    case 'vote.retract': {
      if (!vote || vote.phase !== 'open') return null
      const mine = vote.ballots[actor.userId] ?? []
      const at = mine.lastIndexOf(action.id)
      if (at < 0) return null
      const ballots = { ...vote.ballots, [actor.userId]: mine.filter((_, i) => i !== at) }
      return { ...state, vote: { ...vote, ballots } }
    }

    case 'vote.reveal':
      if (!vote || vote.phase !== 'open') return null
      return { ...state, vote: { ...vote, phase: 'revealed' } }

    case 'vote.end':
      if (!vote) return null
      return { ...state, vote: null }

    default:
      return null
  }
}

/** The room's state as one member is shown it: their own ballot, nobody else's. */
export function viewFor(state: Facilitation, now: number, userId: string): FacilitationView {
  return { timer: state.timer, vote: voteView(state.vote, userId), now }
}

function voteView(vote: VoteState | null, userId: string): VoteView | null {
  if (!vote) return null
  const all = Object.values(vote.ballots)
  let tally: Record<string, number> | null = null
  if (vote.phase === 'revealed') {
    tally = {}
    for (const ballot of all) for (const id of ballot) tally[id] = (tally[id] ?? 0) + 1
  }
  return {
    phase: vote.phase,
    per: vote.per,
    startedBy: vote.startedBy,
    mine: vote.ballots[userId] ?? [],
    voters: all.filter((b) => b.length > 0).length,
    cast: all.reduce((n, b) => n + b.length, 0),
    tally,
  }
}
