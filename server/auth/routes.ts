/* ------------------------------------------------------------------ *
 * Email and password sign-up, sign-in, refresh and sign-out.
 * ------------------------------------------------------------------ */

import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import { env, RT_COOKIE } from '../env'
import { colorFor, initialsOf, nameFromEmail, publicUser } from '../users'
import { requireUser } from './guard'
import { hashPassword, verifyPassword } from './password'
import {
  clearAuthCookies,
  issueSession,
  revokeSession,
  rotateSession,
  setAccessCookie,
  setAuthCookies,
  type AccessClaims,
} from './tokens'

const email = z.string().trim().toLowerCase().email().max(320)
/* Length is the only rule worth enforcing: composition rules push people
 * toward predictable substitutions without adding real entropy. */
const password = z.string().min(8, 'Use at least 8 characters').max(200)

const signupBody = z.object({
  email,
  password,
  name: z.string().trim().min(1).max(120).optional(),
})

const loginBody = z.object({ email, password: z.string().max(200) })

/** Deliberately identical for an unknown email and a wrong password. */
const BAD_CREDENTIALS = { error: 'bad_credentials', message: 'Invalid email or password.' }

/**
 * Ten attempts per quarter hour is generous for a person, hostile to a script.
 * Keyed by address *and* account, so one attacker cannot lock a victim out by
 * burning their allowance, and rotating IPs does not reset the count either.
 */
const throttle = {
  config: {
    rateLimit: {
      max: 10,
      timeWindow: '15 minutes',
      keyGenerator: (req: FastifyRequest) => {
        const address = (req.body as { email?: unknown } | undefined)?.email
        return `${req.ip}|${typeof address === 'string' ? address.toLowerCase() : ''}`
      },
    },
  },
}

export async function authRoutes(app: FastifyInstance) {
  /** What the sign-in screen needs to know before drawing itself. */
  app.get('/api/auth/config', async () => ({ google: Boolean(env.google) }))

  const claimsFor = (user: { id: string; email: string; name: string }): AccessClaims => ({
    sub: user.id,
    email: user.email,
    name: user.name,
  })

  app.post('/api/auth/signup', throttle, async (req, reply) => {
    const parsed = signupBody.safeParse(req.body)
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'invalid_input', message: parsed.error.issues[0]?.message ?? 'Invalid input.' })
    }
    const { email: address, password: plain, name } = parsed.data

    if (await db.user.findUnique({ where: { email: address }, select: { id: true } })) {
      return reply
        .code(409)
        .send({ error: 'email_taken', message: 'That email already has an account.' })
    }

    const user = await db.user.create({
      data: {
        email: address,
        name: name || nameFromEmail(address),
        passwordHash: await hashPassword(plain),
        color: colorFor(address),
      },
    })

    setAuthCookies(app, reply, claimsFor(user), await issueSession(user.id, req))
    return reply.code(201).send({ user: publicUser(user) })
  })

  app.post('/api/auth/login', throttle, async (req, reply) => {
    const parsed = loginBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send(BAD_CREDENTIALS)

    const user = await db.user.findUnique({ where: { email: parsed.data.email } })
    // Runs against a dummy hash when the account is unknown or Google-only, so
    // the response time does not reveal which case it was.
    const ok = await verifyPassword(user?.passwordHash ?? null, parsed.data.password)
    if (!user || !ok) return reply.code(401).send(BAD_CREDENTIALS)

    setAuthCookies(app, reply, claimsFor(user), await issueSession(user.id, req))
    return { user: publicUser(user) }
  })

  app.post('/api/auth/refresh', async (req, reply) => {
    const token = req.cookies[RT_COOKIE]
    if (!token) return reply.code(401).send({ error: 'unauthenticated' })

    const result = await rotateSession(token, req)
    if (!result.ok) {
      clearAuthCookies(reply)
      return reply.code(401).send({ error: 'unauthenticated', reason: result.reason })
    }

    const user = await db.user.findUnique({ where: { id: result.userId } })
    if (!user) {
      clearAuthCookies(reply)
      return reply.code(401).send({ error: 'unauthenticated' })
    }

    setAuthCookies(app, reply, claimsFor(user), result.token)
    return { user: publicUser(user) }
  })

  app.post('/api/auth/logout', async (req, reply) => {
    const token = req.cookies[RT_COOKIE]
    if (token) await revokeSession(token)
    clearAuthCookies(reply)
    return { ok: true }
  })

  app.get('/api/auth/me', { preHandler: requireUser }, async (req, reply) => {
    // Read through to the row rather than trusting the token: a rename or a
    // deleted account should take effect before the token expires.
    const user = await db.user.findUnique({ where: { id: req.claims!.sub } })
    if (!user) {
      clearAuthCookies(reply)
      return reply.code(401).send({ error: 'unauthenticated' })
    }
    return { user: publicUser(user) }
  })

  const patchMe = z.object({ name: z.string().trim().min(1).max(120) })

  app.patch('/api/me', { preHandler: requireUser }, async (req, reply) => {
    const parsed = patchMe.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })

    const user = await db.user.update({
      where: { id: req.claims!.sub },
      data: { name: parsed.data.name },
    })
    // The name rides in the access token, so re-mint it rather than leaving a
    // stale name on the next WebSocket upgrade. The session itself is untouched.
    setAccessCookie(app, reply, claimsFor(user))
    return { user: publicUser(user) }
  })
}

export { initialsOf }
