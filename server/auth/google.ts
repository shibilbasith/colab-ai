/* ------------------------------------------------------------------ *
 * Google sign-in, authorization-code flow.
 *
 * The exchange happens here, server-side: the client secret never reaches the
 * browser and no Google script is loaded into the page. The browser only ever
 * sees two redirects and, at the end, the same session cookies the password
 * form issues.
 * ------------------------------------------------------------------ */

import type { FastifyInstance } from 'fastify'
import oauth2, { type OAuth2Namespace } from '@fastify/oauth2'
import { db } from '../db'
import { env } from '../env'
import { colorFor, nameFromEmail, type PublicUser } from '../users'
import { issueSession, setAuthCookies } from './tokens'

declare module 'fastify' {
  interface FastifyInstance {
    googleOAuth2: OAuth2Namespace
  }
}

const PROVIDER = 'google'
const NEXT_COOKIE = 'cai_next'

/**
 * Only same-site paths may be returned to. An open redirect here would let a
 * phishing link launder itself through our domain and arrive authenticated.
 */
export function safeNext(value: unknown): string {
  const path = typeof value === 'string' ? value : ''
  if (!path.startsWith('/')) return '/'
  // "//evil.com" and "/\evil.com" are both read as protocol-relative by browsers.
  if (path.startsWith('//') || path.startsWith('/\\')) return '/'
  return path.slice(0, 512)
}

interface GoogleProfile {
  sub: string
  email?: string
  email_verified?: boolean
  name?: string
  picture?: string
}

export async function googleRoutes(app: FastifyInstance) {
  if (!env.google) {
    // Lets the sign-in screen hide the Google button instead of offering a
    // route that can only fail.
    app.get('/api/auth/google', async (_req, reply) =>
      reply.code(503).send({ error: 'google_not_configured' }),
    )
    return
  }

  await app.register(oauth2, {
    name: 'googleOAuth2',
    scope: ['openid', 'email', 'profile'],
    credentials: {
      client: { id: env.google.id, secret: env.google.secret },
      auth: oauth2.GOOGLE_CONFIGURATION,
    },
    // No startRedirectPath: we own the start route so it can remember where
    // the person was heading before being bounced to sign in.
    callbackUri: `${env.appOrigin}/api/auth/google/callback`,
    cookie: { path: '/', sameSite: 'lax', secure: env.appOrigin.startsWith('https://') },
  })

  app.get('/api/auth/google', async (req, reply) => {
    const next = safeNext((req.query as Record<string, unknown>)?.next)
    reply.setCookie(NEXT_COOKIE, next, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.appOrigin.startsWith('https://'),
      path: '/api/auth',
      maxAge: 600,
    })
    return reply.redirect(await app.googleOAuth2.generateAuthorizationUri(req, reply))
  })

  app.get('/api/auth/google/callback', async (req, reply) => {
    const next = safeNext(req.cookies[NEXT_COOKIE])
    reply.clearCookie(NEXT_COOKIE, { path: '/api/auth' })

    let profile: GoogleProfile
    try {
      const { token } = await app.googleOAuth2.getAccessTokenFromAuthorizationCodeFlow(req, reply)
      profile = (await app.googleOAuth2.userinfo(token)) as GoogleProfile
    } catch (error) {
      req.log.error({ err: error }, 'google oauth exchange failed')
      return reply.redirect('/login?error=google_failed')
    }

    if (!profile?.sub) return reply.redirect('/login?error=google_failed')

    const user = await upsertGoogleUser(profile)
    if (!user) return reply.redirect('/login?error=google_no_email')

    setAuthCookies(
      app,
      reply,
      { sub: user.id, email: user.email, name: user.name },
      await issueSession(user.id, req),
    )
    return reply.redirect(next)
  })
}

/**
 * Resolve a Google profile to an account, in three steps:
 *
 *  1. A previously linked provider id — the ordinary returning case.
 *  2. An existing password account with the same *verified* email, which gets
 *     the provider linked to it. Doing this on an unverified email would let
 *     anyone who can create a Google account claim someone else's login.
 *  3. Otherwise a new account, with no password set.
 */
async function upsertGoogleUser(profile: GoogleProfile) {
  const linked = await db.oAuthAccount.findUnique({
    where: { provider_providerUid: { provider: PROVIDER, providerUid: profile.sub } },
    include: { user: true },
  })
  if (linked) return linked.user

  const email = profile.email?.trim().toLowerCase()
  if (!email) return null

  if (profile.email_verified) {
    const existing = await db.user.findUnique({ where: { email } })
    if (existing) {
      await db.oAuthAccount.create({
        data: { userId: existing.id, provider: PROVIDER, providerUid: profile.sub },
      })
      return existing
    }
  }

  return db.user.create({
    data: {
      email,
      name: profile.name?.slice(0, 120) || nameFromEmail(email),
      avatarUrl: profile.picture?.slice(0, 512) ?? null,
      color: colorFor(email),
      emailVerifiedAt: profile.email_verified ? new Date() : null,
      oauthAccounts: { create: { provider: PROVIDER, providerUid: profile.sub } },
    },
  })
}

export type { PublicUser }
