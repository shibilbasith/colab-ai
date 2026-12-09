/* ------------------------------------------------------------------ *
 * The API and collaboration server.
 *
 * In development Vite serves the app on :5173 and proxies /api and
 * /colab-sync here, so the browser only ever sees one origin and the session
 * cookies need no CORS relaxation. In production this process serves the
 * built app as well, and the arrangement is the same by construction.
 * ------------------------------------------------------------------ */

import { join } from 'node:path'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import jwt from '@fastify/jwt'
import rateLimit from '@fastify/rate-limit'
import { aiRoutes } from './ai/routes'
import { sourceRoutes } from './sources/routes'
import { teamJoinRoute, teamRoutes } from './teams/routes'
import { publicBoardRoutes } from './boards/public'
import { searchRoutes } from './boards/search'
import { notificationRoutes } from './notifications/routes'
import { googleRoutes } from './auth/google'
import { authRoutes } from './auth/routes'
import { billingRoutes, billingWebhook } from './billing/routes'
import { boardRoutes, joinRoute } from './boards/routes'
import { db } from './db'
import { env } from './env'
import { createSyncServer } from './sync/server'

const app = Fastify({
  logger: env.production
    ? true
    : { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } },
  // In development the only thing in front is Vite on loopback, and a request
  // arriving straight off the network has no proxy at all — so trusting
  // X-Forwarded-* generally would let anyone forge the host the origin check
  // reads. In production there is exactly one proxy in front, the platform's
  // load balancer, and it is not loopback: refusing to trust it would hand
  // every visitor the same req.ip and collapse the rate limit into one bucket.
  // Trusting only the first hop — the peer we are actually connected to —
  // takes the client address the balancer appended and ignores any
  // X-Forwarded-For a client wrote for itself.
  trustProxy: env.production ? (_address: string, hop: number) => hop === 0 : 'loopback',
})

async function main() {
  await app.register(cookie)
  await app.register(jwt, {
    secret: env.jwtSecret,
    // The guard reads the cookie itself; this keeps @fastify/jwt from also
    // trying to, and from ever looking at an Authorization header.
    cookie: undefined,
  })
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' })

  // Refresh and logout are POSTs that carry nothing. Fastify's default JSON
  // parser rejects an empty body outright, which turns a perfectly ordinary
  // request into a 400 for any client that sets the header anyway.
  //
  // The unparsed text is kept beside the parsed object as well: a Stripe
  // webhook signature covers the exact bytes that were sent, and re-encoding
  // the parsed object would not reproduce them byte for byte.
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (req, body: string, done) => {
      req.rawBody = body
      if (!body) return done(null, {})
      try {
        done(null, JSON.parse(body))
      } catch (error) {
        ;(error as Error & { statusCode?: number }).statusCode = 400
        done(error as Error, undefined)
      }
    },
  )

  if (env.production) {
    await app.register(helmet, {
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // React writes positions as style attributes, which style-src gates.
          styleSrc: ["'self'", "'unsafe-inline'"],
          // Dropped and pasted images become data: URIs on the canvas.
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })

    // The one page that may be framed: the public viewer, so a board can be
    // embedded anywhere. Everything else keeps frame-ancestors 'none' — a
    // signed-in screen inside someone else's page is a clickjacking target.
    app.addHook('onSend', async (req, reply, payload) => {
      if (!req.url.startsWith('/p/')) return payload
      const csp = reply.getHeader('content-security-policy')
      if (typeof csp === 'string') {
        reply.header('content-security-policy', csp.replace("frame-ancestors 'none'", 'frame-ancestors *'))
      }
      reply.removeHeader('x-frame-options')
      return payload
    })
  }

  /* --------------------------- CSRF, the cheap way --------------------------
   * SameSite=Lax already keeps the cookies off cross-site subrequests. This
   * closes the remaining gap: a browser always sends Origin on a cross-origin
   * write, so a mismatch is never a legitimate request. A missing Origin means
   * a non-browser client, which cannot be a CSRF victim.
   *
   * The comparison is against the host the request was actually addressed to,
   * not a configured name. Same-origin is the property that matters, and this
   * app is opened by whatever address a teammate was given — localhost here,
   * the LAN address there. Pinning one hostname would reject the others.
   * ------------------------------------------------------------------------ */
  app.addHook('onRequest', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return
    const origin = req.headers.origin
    if (!origin) return

    let sender: string
    try {
      sender = new URL(origin).host
    } catch {
      return reply.code(403).send({ error: 'bad_origin' })
    }

    // req.host resolves to X-Forwarded-Host when a trusted proxy set one, and
    // to the real Host otherwise — so this holds behind Vite in development,
    // serving directly, and behind a load balancer in production.
    if (sender === req.host) return
    if (origin === env.appOrigin) return

    req.log.warn({ origin, host: req.headers.host }, 'cross-origin write refused')
    return reply.code(403).send({ error: 'bad_origin' })
  })

  await app.register(authRoutes)
  await app.register(googleRoutes)
  await app.register(boardRoutes)
  await app.register(joinRoute)
  await app.register(aiRoutes)
  await app.register(sourceRoutes)
  await app.register(teamRoutes)
  await app.register(teamJoinRoute)
  // No session on this one: it is the public view.
  await app.register(publicBoardRoutes)
  await app.register(searchRoutes)
  await app.register(notificationRoutes)
  await app.register(billingRoutes)
  // Registered apart from the rest: Stripe has no session cookie, and its
  // signature is what stands in for one.
  await app.register(billingWebhook)

  if (env.production) {
    const dist = join(process.cwd(), 'dist')
    await app.register(import('@fastify/static'), { root: dist })
    // Client-side routes (/login, /b/:id) are not files; hand them the shell.
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not_found' })
      return reply.sendFile('index.html')
    })
  }

  const sync = createSyncServer(app)

  await app.listen({ port: env.port, host: '0.0.0.0' })
  app.log.info(`google sign-in ${env.google ? 'enabled' : 'not configured'}`)
  app.log.info(
    env.stripe
      ? `billing enabled${env.stripe.webhookSecret ? '' : ' — STRIPE_WEBHOOK_SECRET unset, subscriptions will not activate'}`
      : 'billing not configured — everyone is on the Free plan',
  )
  if (env.devPremium) {
    app.log.warn('DEV_PREMIUM=true — every account is entitled to Premium. Local use only.')
  }

  const stop = async (signal: string) => {
    app.log.info(`${signal} — flushing boards`)
    await sync.shutdown()
    await app.close()
    await db.$disconnect()
    process.exit(0)
  }
  process.on('SIGINT', () => void stop('SIGINT'))
  process.on('SIGTERM', () => void stop('SIGTERM'))
}

main().catch((error) => {
  app.log.error(error)
  process.exit(1)
})
