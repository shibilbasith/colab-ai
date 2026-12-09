/* ------------------------------------------------------------------ *
 * Projecting a Stripe subscription onto our own tables.
 *
 * Every write here starts from a Subscription object that came from Stripe —
 * either in a webhook or retrieved by id — never from anything a browser
 * said. That is the whole reason the checkout flow does not grant the plan
 * itself: a person who closes the tab at the right moment must still end up
 * with what they paid for, and a person who never paid must not.
 * ------------------------------------------------------------------ */

import { Plan, SubscriptionStatus } from '@prisma/client'
import type Stripe from 'stripe'
import { db } from '../db'
import type { Interval } from './plans'

/** Stripe's status strings map one-to-one onto the enum; anything unknown is
 *  treated as unpaid rather than silently granting the plan. */
const statusOf = (status: Stripe.Subscription.Status): SubscriptionStatus =>
  status in SubscriptionStatus
    ? SubscriptionStatus[status as keyof typeof SubscriptionStatus]
    : SubscriptionStatus.unpaid

const PAID: SubscriptionStatus[] = [
  SubscriptionStatus.active,
  SubscriptionStatus.trialing,
  SubscriptionStatus.past_due,
]

/** The id, whether the field was expanded or not. */
export const idOf = (value: string | { id: string } | null | undefined): string | null =>
  typeof value === 'string' ? value : (value?.id ?? null)

/**
 * Since the Basil API the billing period lives on the subscription's items
 * rather than the subscription. A subscription of ours has exactly one item,
 * but take the latest date so a multi-item subscription created by hand still
 * reports the date access actually runs to.
 */
function periodEnd(subscription: Stripe.Subscription): Date | null {
  const ends = subscription.items.data
    .map((item) => item.current_period_end)
    .filter((seconds): seconds is number => typeof seconds === 'number')
  if (!ends.length) return null
  return new Date(Math.max(...ends) * 1000)
}

const intervalOf = (subscription: Stripe.Subscription): Interval =>
  subscription.items.data[0]?.price?.recurring?.interval === 'year' ? 'year' : 'month'

/**
 * Write a subscription through to the user it belongs to.
 *
 * Resolved by our own id from the subscription's metadata first — that is set
 * at checkout and survives everything — and by the Stripe customer id second,
 * which covers subscriptions created from the Stripe dashboard.
 */
export async function applySubscription(subscription: Stripe.Subscription): Promise<string | null> {
  // A team's subscription is the team's: it must never reach the personal
  // path below, which would hand the buyer Premium by their customer id.
  if (await teamOf(subscription)) return applyTeamSubscription(subscription)
  const customerId = idOf(subscription.customer)
  const userId = await resolveUser(subscription.metadata?.userId, customerId)
  if (!userId) return null

  const status = statusOf(subscription.status)
  const paid = PAID.includes(status)

  const row = {
    stripeSubscriptionId: subscription.id,
    stripePriceId: subscription.items.data[0]?.price?.id ?? '',
    status,
    interval: intervalOf(subscription),
    currentPeriodEnd: periodEnd(subscription),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  }

  await db.$transaction([
    db.subscription.upsert({
      where: { userId },
      create: { userId, ...row },
      update: row,
    }),
    db.user.update({
      where: { id: userId },
      data: {
        plan: paid ? Plan.pro : Plan.free,
        // Bind the customer to the account the first time we see it, so the
        // billing portal and every later webhook find their way home.
        ...(customerId ? { stripeCustomerId: customerId } : {}),
      },
    }),
  ])

  return userId
}

/** A subscription that ended: keep the row for the history, drop the plan. */
export async function endSubscription(subscription: Stripe.Subscription): Promise<string | null> {
  if (await teamOf(subscription)) return endTeamSubscription(subscription)
  const userId = await resolveUser(subscription.metadata?.userId, idOf(subscription.customer))
  if (!userId) return null

  await db.$transaction([
    db.subscription.updateMany({
      where: { userId, stripeSubscriptionId: subscription.id },
      data: { status: SubscriptionStatus.canceled, cancelAtPeriodEnd: false },
    }),
    db.user.update({ where: { id: userId }, data: { plan: Plan.free } }),
  ])

  return userId
}

async function resolveUser(
  metadataUserId: string | undefined,
  customerId: string | null,
): Promise<string | null> {
  if (metadataUserId) {
    const byMetadata = await db.user.findUnique({
      where: { id: metadataUserId },
      select: { id: true },
    })
    if (byMetadata) return byMetadata.id
  }
  if (!customerId) return null
  const byCustomer = await db.user.findUnique({
    where: { stripeCustomerId: customerId },
    select: { id: true },
  })
  return byCustomer?.id ?? null
}

/* ------------------------------------------------------------------ *
 * Team subscriptions — the same projection, onto the team instead.
 * ------------------------------------------------------------------ */

/**
 * The team a subscription belongs to: by the id checkout wrote into its
 * metadata, else by the team's own Stripe customer. Null means it is a
 * person's subscription.
 */
export async function teamOf(subscription: Stripe.Subscription): Promise<string | null> {
  const metadataTeamId = subscription.metadata?.teamId
  if (metadataTeamId) {
    const team = await db.team.findUnique({ where: { id: metadataTeamId }, select: { id: true } })
    if (team) return team.id
  }
  const customerId = idOf(subscription.customer)
  if (!customerId) return null
  const team = await db.team.findUnique({ where: { stripeCustomerId: customerId }, select: { id: true } })
  return team?.id ?? null
}

async function applyTeamSubscription(subscription: Stripe.Subscription): Promise<string | null> {
  const teamId = await teamOf(subscription)
  if (!teamId) return null

  const status = statusOf(subscription.status)
  const row = {
    stripeSubscriptionId: subscription.id,
    stripePriceId: subscription.items.data[0]?.price?.id ?? '',
    status,
    interval: intervalOf(subscription),
    seats: subscription.items.data[0]?.quantity ?? 1,
    currentPeriodEnd: periodEnd(subscription),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  }
  const customerId = idOf(subscription.customer)

  await db.$transaction([
    db.teamSubscription.upsert({ where: { teamId }, create: { teamId, ...row }, update: row }),
    db.team.update({
      where: { id: teamId },
      data: { plan: PAID.includes(status) ? Plan.team : Plan.free, ...(customerId ? { stripeCustomerId: customerId } : {}) },
    }),
  ])
  return teamId
}

async function endTeamSubscription(subscription: Stripe.Subscription): Promise<string | null> {
  const teamId = await teamOf(subscription)
  if (!teamId) return null
  await db.$transaction([
    db.teamSubscription.updateMany({
      where: { teamId, stripeSubscriptionId: subscription.id },
      data: { status: SubscriptionStatus.canceled, cancelAtPeriodEnd: false },
    }),
    db.team.update({ where: { id: teamId }, data: { plan: Plan.free } }),
  ])
  return teamId
}
