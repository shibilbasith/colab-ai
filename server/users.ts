import type { User } from '@prisma/client'
import { PEER_COLORS } from '../src/lib/colors'

/** The only shape of a user that ever reaches a browser. */
export interface PublicUser {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  color: string
  initials: string
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?'

export const publicUser = (user: User): PublicUser => ({
  id: user.id,
  email: user.email,
  name: user.name,
  avatarUrl: user.avatarUrl,
  color: user.color,
  initials: initialsOf(user.name),
})

/**
 * A colour picked from the email rather than at random, so the same person is
 * the same colour on every board and after every reinstall.
 */
export function colorFor(email: string): string {
  let hash = 0
  for (let i = 0; i < email.length; i++) hash = (hash * 31 + email.charCodeAt(i)) | 0
  return PEER_COLORS[Math.abs(hash) % PEER_COLORS.length]
}

/** "ada@example.com" -> "Ada", as a starting display name. */
export const nameFromEmail = (email: string) => {
  const local = email.split('@')[0].replace(/[._-]+/g, ' ').trim()
  return local.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 120) || 'Someone'
}
