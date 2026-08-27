/* The authentication boundary for HTTP routes. */

import type { FastifyReply, FastifyRequest } from 'fastify'
import { AT_COOKIE } from '../env'
import { verifyAccessToken, type AccessClaims } from './tokens'

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by requireUser / attachUser; absent means anonymous. */
    claims?: AccessClaims
  }
}

/** Populate req.claims when a valid access cookie is present. Never rejects. */
export async function attachUser(req: FastifyRequest) {
  const token = req.cookies[AT_COOKIE]
  if (!token) return
  const claims = verifyAccessToken(req.server, token)
  if (claims) req.claims = claims
}

/** Reject anything without a valid access cookie. */
export async function requireUser(req: FastifyRequest, reply: FastifyReply) {
  await attachUser(req)
  if (!req.claims) {
    // The client's fetch wrapper reads this to decide whether to try a refresh.
    return reply.code(401).send({ error: 'unauthenticated' })
  }
}
