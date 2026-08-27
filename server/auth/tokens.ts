/* ------------------------------------------------------------------ *
 * Token issuing, rotation and the two cookies that carry them.
 *
 * The access token is a short-lived JWT the API verifies statelessly. The
 * refresh token is an opaque random string whose sha256 is the primary key of
 * a Session row, so a session can actually be revoked — a stateless refresh
 * JWT could not be. Both live in httpOnly cookies rather than JavaScript:
 * a browser cannot attach an Authorization header to a WebSocket upgrade, and
 * cookie-borne auth is what lets the sync server reject anonymous sockets
 * before the handshake completes.
 * ------------------------------------------------------------------ */

import { createHash, randomBytes } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { db } from '../db'
import {
  ACCESS_TTL_SECONDS,
  AT_COOKIE,
  env,
  HINT_COOKIE,
  REFRESH_TTL_MS,
  RT_COOKIE,
  RT_COOKIE_PATH,
} from '../env'

export interface AccessClaims {
  sub: string
  email: string
  name: string
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export const signAccessToken = (app: FastifyInstance, claims: AccessClaims) =>
  app.jwt.sign(claims, { expiresIn: ACCESS_TTL_SECONDS })

export function verifyAccessToken(app: FastifyInstance, token: string): AccessClaims | null {
  try {
    return app.jwt.verify<AccessClaims>(token)
  } catch {
    return null
  }
}

/* ------------------------------- sessions ------------------------------ */

/** Mint a refresh token and the Session row that backs it. */
export async function issueSession(userId: string, req: FastifyRequest): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      userAgent: req.headers['user-agent']?.slice(0, 255) ?? null,
      ip: req.ip?.slice(0, 45) ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  })
  return token
}

export type RotateResult =
  | { ok: true; userId: string; token: string }
  | { ok: false; reason: 'unknown' | 'expired' | 'reused' }

/**
 * Exchange a refresh token for a fresh one, revoking the old row.
 *
 * Presenting a token that was already rotated means either a stolen cookie or
 * a cloned one; there is no way to tell which, so every session for that user
 * is dropped and they sign in again.
 */
export async function rotateSession(rawToken: string, req: FastifyRequest): Promise<RotateResult> {
  const session = await db.session.findUnique({ where: { tokenHash: sha256(rawToken) } })
  if (!session) return { ok: false, reason: 'unknown' }

  if (session.revokedAt) {
    await db.session.updateMany({
      where: { userId: session.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    return { ok: false, reason: 'reused' }
  }

  if (session.expiresAt.getTime() < Date.now()) return { ok: false, reason: 'expired' }

  await db.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } })
  const token = await issueSession(session.userId, req)
  return { ok: true, userId: session.userId, token }
}

export async function revokeSession(rawToken: string) {
  await db.session.updateMany({
    where: { tokenHash: sha256(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

/* -------------------------------- cookies ------------------------------ */

const base = {
  httpOnly: true,
  sameSite: 'lax',
  secure: env.appOrigin.startsWith('https://'),
} as const

/** Re-mint just the access token — for a rename, where the session stands. */
export function setAccessCookie(
  app: FastifyInstance,
  reply: FastifyReply,
  claims: AccessClaims,
) {
  reply.setCookie(AT_COOKIE, signAccessToken(app, claims), {
    ...base,
    path: '/',
    maxAge: ACCESS_TTL_SECONDS,
  })
}

export function setAuthCookies(
  app: FastifyInstance,
  reply: FastifyReply,
  claims: AccessClaims,
  refreshToken: string,
) {
  setAccessCookie(app, reply, claims)
  reply
    .setCookie(RT_COOKIE, refreshToken, {
      ...base,
      path: RT_COOKIE_PATH,
      maxAge: Math.floor(REFRESH_TTL_MS / 1000),
    })
    .setCookie(HINT_COOKIE, '1', {
      ...base,
      httpOnly: false,
      path: '/',
      maxAge: Math.floor(REFRESH_TTL_MS / 1000),
    })
}

export function clearAuthCookies(reply: FastifyReply) {
  reply
    .clearCookie(AT_COOKIE, { ...base, path: '/' })
    .clearCookie(RT_COOKIE, { ...base, path: RT_COOKIE_PATH })
    .clearCookie(HINT_COOKIE, { ...base, httpOnly: false, path: '/' })
}
