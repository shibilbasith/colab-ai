/** The board list as /api/boards hands it over, plus the labels the rows use. */

import type { SearchHit } from '../../lib/searchtext'
import type { Role } from '../../types'

export interface Person {
  id?: string
  userId?: string
  name: string
  initials: string
  color: string
  avatarUrl?: string | null
}

export interface BoardSummary {
  id: string
  name: string
  role: Role
  memberCount: number
  updatedAt: string
  createdAt: string
  joinedAt: string
  /** The team it belongs to, or null for a personal board. */
  teamId: string | null
  /** Its folder within that team, if filed. */
  folderId: string | null
  owner: Person
  online: Person[]
}

/** Where a search matched inside a board — see server/boards/search.ts. */
export interface BoardMatch {
  nameMatch: boolean
  hits: SearchHit[]
  /** Every match on the board, of which `hits` are the first few. */
  total: number
}

/** "Today" / "Yesterday" / "12 Mar" — the granularity a board list reads at. */
export function dayLabel(ts: number | null | undefined): string {
  if (!ts) return '—'
  const then = new Date(ts)
  const today = new Date()
  const days = Math.round(
    (startOfDay(today).getTime() - startOfDay(then).getTime()) / 86_400_000,
  )
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return then.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: then.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  })
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
