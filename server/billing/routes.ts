/* ------------------------------------------------------------------ *
 * Billing: what I am on, how I upgrade, and how Stripe tells us it worked.
 *
 * Three of the four routes need a session; the webhook must not have one —
 * it is Stripe calling, and its signature is the credential. That is why it
 * is registered as its own plugin rather than under the guard below.
 * ------------------------------------------------------------------ */

import type { FastifyInstance } from 'fastify'
import type Stripe from 'stripe'
import { z } from 'zod'
import { requireUser } from '../auth/guard'
import { db } from '../db'
import { env } from '../env'
import { entitlementsFor } from './entitlements'
import { FREE, PLANS, PRO, yearlySavingPercent, type Interval } from './plans'
import { billingConfigured, planPrices, priceIdFor, soldIntervals, stripe } from './stripe'
import { applySubscription, endSubscription, idOf } from './sync'

const checkoutBody = z.object({ interval: z.enum(['month', 'year']).default('month') })

export async function billingRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser)

  const me = (req: { claims?: { sub: string } }) => req.claims!.sub

  /**
   * Everything the home screen needs to draw the plan chip, the usage meter
   * and the pricing card — in one request, because all three appear together.
   */
  app.get('/api/billing/summary', async (req) => {
    const [entitlements, subscription, prices] = await Promise.all([
      entitlementsFor(me(req)),
      db.subscription.findUnique({ where: { userId: me(req) } }),
      planPrices(),
    ])

    return {
      plan: entitlements.plan,
      configured: billingConfigured(),
      intervals: soldIntervals(),
      prices,
      savingPercent: yearlySavingPercent({
        month: prices.find((p) => p.interval === 'month')?.amount ?? PRO.price.month,
        year: prices.find((p) => p.interval === 'year')?.amount ?? PRO.price.year,
      }),
      limits: entitlements.limits,
      usage: {
        boards: entitlements.boardsUsed,
        ai: entitlements.aiUsed,
      },
      catalog: { free: publicPlan(FREE), pro: publicPlan(PRO) },
      // Present only for someone who has ever subscribed — the card reads it
      // to say "renews on", "ends on", or nothing at all.
      subscription: subscription && {
        status: subscription.status,
        interval: subscription.interval,
        currentPeriodEnd: subscription.currentPeriodEnd,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      },
    }
  })

  /** Start a Checkout session. The plan is granted by the webhook, not here. */
  app.post('/api/billing/checkout', async (req, reply) => {
    const api = stripe()
    if (!api) return reply.code(503).send({ error: 'billing_unconfigured' })

    const parsed = checkoutBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })

    const price = priceIdFor(parsed.data.interval as Interval)
    if (!price) return reply.code(400).send({ error: 'interval_unavailable' })

    const entitlements = await entitlementsFor(me(req))
    if (entitlements.plan === 'pro') return reply.code(409).send({ error: 'already_subscribed' })

    const user = await db.user.findUnique({ where: { id: me(req) } })
    if (!user) return reply.code(401).send({ error: 'unauthenticated' })

    try {
      const customer = await customerFor(api, user)

      const session = await api.checkout.sessions.create({
        mode: 'subscription',
        customer,
        line_items: [{ price, quantity: 1 }],
        // Both ends of the round trip come back to the home screen; the
        // banner it shows is decided by this parameter alone.
        success_url: `${env.appOrigin}/?billing=success`,
        cancel_url: `${env.appOrigin}/?billing=cancelled`,
        client_reference_id: user.id,
        // Copied onto the subscription so every later webhook can find the
        // account even if the customer record is somehow re-created.
        subscription_data: { metadata: { userId: user.id } },
        allow_promotion_codes: true,
      })

      if (!session.url) return reply.code(502).send({ error: 'checkout_failed' })
      return { url: session.url }
    } catch (error) {
      req.log.error({ err: error }, 'stripe checkout failed')
      return reply.code(502).send({ error: 'checkout_failed' })
    }
  })

  /** The Stripe-hosted portal: change card, switch interval, cancel. */
  app.post('/api/billing/portal', async (req, reply) => {
    const api = stripe()
    if (!api) return reply.code(503).send({ error: 'billing_unconfigured' })

    const user = await db.user.findUnique({ where: { id: me(req) } })
    if (!user?.stripeCustomerId) return reply.code(404).send({ error: 'no_customer' })

    try {
      const session = await api.billingPortal.sessions.create({
        customer: user.stripeCustomerId,
        return_url: `${env.appOrigin}/?billing=updated`,
      })
      return { url: session.url }
    } catch (error) {
      req.log.error({ err: error }, 'stripe portal failed')
      return reply.code(502).send({ error: 'portal_failed' })
    }
  })
}

/* ------------------------------------------------------------------ *
 * The webhook.
 * ------------------------------------------------------------------ */

export async function billingWebhook(app: FastifyInstance) {
  app.post(
    '/api/billing/webhook',
    {
      // Stripe retries in bursts after an outage, and a 429 to Stripe is a
      // delivery we have to wait for it to send again.
      config: { rateLimit: { max: 2000, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const api = stripe()
      if (!api || !env.stripe?.webhookSecret) {
        return reply.code(503).send({ error: 'billing_unconfigured' })
      }

      const signature = req.headers['stripe-signature']
      if (typeof signature !== 'string' || req.rawBody === undefined) {
        return reply.code(400).send({ error: 'bad_signature' })
      }

      let event: Stripe.Event
      try {
        // The async form: it uses WebCrypto, which does not block the loop
        // while a burst of deliveries is verified.
        event = await api.webhooks.constructEventAsync(
          req.rawBody,
          signature,
          env.stripe.webhookSecret,
        )
      } catch (error) {
        req.log.warn({ err: error }, 'stripe webhook signature rejected')
        return reply.code(400).send({ error: 'bad_signature' })
      }

      // Idempotency: the insert is the claim. A retry of a delivery already
      // applied loses the race on the primary key and returns 200 without
      // touching anything — which is what Stripe wants to hear either way.
      try {
        await db.stripeEvent.create({ data: { id: event.id, type: event.type } })
      } catch {
        req.log.info({ event: event.id }, 'stripe webhook replayed — ignored')
        return { received: true }
      }

      try {
        await handle(app, api, event)
      } catch (error) {
        // Drop the claim so Stripe's retry is actually allowed to do the work.
        await db.stripeEvent.delete({ where: { id: event.id } }).catch(() => {})
        req.log.error({ err: error, event: event.type }, 'stripe webhook failed')
        return reply.code(500).send({ error: 'handler_failed' })
      }

      return { received: true }
    },
  )
}

async function handle(app: FastifyInstance, api: Stripe, event: Stripe.Event) {
  switch (event.type) {
    /* The customer finished paying. The session carries the subscription id
     * but not the subscription, so retrieve it and go through the one path
     * that ever grants a plan. */
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      const subscriptionId = idOf(session.subscription)
      if (!subscriptionId) return

      const customerId = idOf(session.customer)
      // First contact for a customer created by Checkout itself: bind it to
      // the account before the subscription is applied, so resolution works
      // even if the metadata is missing.
      if (customerId && session.client_reference_id) {
        await db.user
          .update({
            where: { id: session.client_reference_id },
            data: { stripeCustomerId: customerId },
          })
          .catch(() => {})
      }

      const subscription = await api.subscriptions.retrieve(subscriptionId)
      const userId = await applySubscription(subscription)
      app.log.info({ userId, subscriptionId }, 'subscription started')
      return
    }

    /* Renewals, cancellations scheduled, interval switches, dunning — every
     * change to a live subscription lands here. */
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed': {
      const userId = await applySubscription(event.data.object as Stripe.Subscription)
      app.log.info({ userId, type: event.type }, 'subscription updated')
      return
    }

    case 'customer.subscription.deleted': {
      const userId = await endSubscription(event.data.object as Stripe.Subscription)
      app.log.info({ userId }, 'subscription ended')
      return
    }

    /* Nothing else changes what anyone is entitled to. Recording the event
     * row is still worth it — it is the log of what Stripe actually sent. */
    default:
      return
  }
}

/* ------------------------------- helpers -------------------------------- */

/** The Stripe customer for this account, created once and reused after. */
async function customerFor(
  api: Stripe,
  user: { id: string; email: string; name: string; stripeCustomerId: string | null },
): Promise<string> {
  if (user.stripeCustomerId) return user.stripeCustomerId

  const customer = await api.customers.create({
    email: user.email,
    name: user.name,
    metadata: { userId: user.id },
  })
  await db.user.update({ where: { id: user.id }, data: { stripeCustomerId: customer.id } })
  return customer.id
}

/** The catalog as the pricing card wants it — no server-only fields. */
const publicPlan = (plan: (typeof PLANS)[keyof typeof PLANS]) => ({
  id: plan.id,
  name: plan.name,
  tagline: plan.tagline,
  features: plan.features,
  limits: plan.limits,
})
