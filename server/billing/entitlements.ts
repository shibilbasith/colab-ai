/* ------------------------------------------------------------------ *
 * Entitlement: the one place that turns a subscription into permission.
 *
 * Every gate in the app asks a function here rather than comparing plans
 * inline, so "what does a paying customer get" is answerable by reading one
 * file — and so a lapsed subscription closes every door at once.
 * ------------------------------------------------------------------ */

import { Plan, SubscriptionStatus } from '@prisma/client'
import { db } from '../db'
import { currentPeriod, PLANS, type PlanDefinition, type PlanLimits } from './plans'

/**
 * Statuses that still carry the paid plan.
 *
 * `past_due` is deliberately included: Stripe retries a failed card for days,
 * and locking someone out of their boards over a card that expired — while
 * we are still trying to charge it — loses the customer rather than the
 * payment. Stripe moves the subscription to `canceled` or `unpaid` when it
 * gives up, and both of those revoke here.
 */
const PAID_STATUSES: SubscriptionStatus[] = [
  SubscriptionStatus.active,
  SubscriptionStatus.trialing,
  SubscriptionStatus.past_due,
]

export interface Entitlements {
  plan: Plan
  definition: PlanDefinition
  limits: PlanLimits
  /** Boards owned right now, against `limits.boards`. */
  boardsUsed: number
  aiUsed: number
}

/** Resolve from the subscription row rather than User.plan, so a webhook that
 *  was missed or replayed out of order cannot leave a free account paid. */
export async function entitlementsFor(userId: string): Promise<Entitlements> {
  const [subscription, boardsUsed, usage] = await Promise.all([
    db.subscription.findUnique({ where: { userId } }),
    db.board.count({ where: { ownerId: userId } }),
    db.aiUsage.findUnique({ where: { userId_period: { userId, period: currentPeriod() } } }),
  ])

  const paid =
    subscription !== null &&
    PAID_STATUSES.includes(subscription.status) &&
    // A cancelled-at-period-end subscription keeps working until the date it
    // was paid up to, which is exactly what Stripe's own status says.
    (subscription.currentPeriodEnd === null || subscription.currentPeriodEnd.getTime() > Date.now())

  const plan = paid ? Plan.pro : Plan.free
  const definition = PLANS[plan]

  return {
    plan,
    definition,
    limits: definition.limits,
    boardsUsed,
    aiUsed: usage?.count ?? 0,
  }
}

/* ------------------------------- the gates ------------------------------ */

export interface BoardDenial {
  code: 'board_limit'
  message: string
  limit: number
  used: number
}

export type AiDenial =
  | { code: 'ai_locked'; message: string }
  | { code: 'ai_quota'; message: string; limit: number; used: number }

export function boardDenial(entitlements: Entitlements): BoardDenial | null {
  const { boards } = entitlements.limits
  if (boards === null || entitlements.boardsUsed < boards) return null
  return {
    code: 'board_limit',
    message: `The Free plan covers ${boards} boards. Upgrade to Premium for unlimited boards, or delete one you no longer need.`,
    limit: boards,
    used: entitlements.boardsUsed,
  }
}

export function aiDenial(entitlements: Entitlements): AiDenial | null {
  const { ai, aiPerMonth } = entitlements.limits
  if (!ai) {
    return {
      code: 'ai_locked',
      message: 'The AI command bar is a Premium feature. Upgrade to build, chart and arrange by asking.',
    }
  }
  if (aiPerMonth !== null && entitlements.aiUsed >= aiPerMonth) {
    return {
      code: 'ai_quota',
      message: `You have used all ${aiPerMonth.toLocaleString()} AI commands included this month. Your allowance resets on the 1st.`,
      limit: aiPerMonth,
      used: entitlements.aiUsed,
    }
  }
  return null
}

/** Count one AI command against the month. Called only after a successful
 *  reply, so an upstream failure is not billed to the customer's allowance. */
export async function recordAiUse(userId: string): Promise<void> {
  const period = currentPeriod()
  await db.aiUsage.upsert({
    where: { userId_period: { userId, period } },
    create: { userId, period, count: 1 },
    update: { count: { increment: 1 } },
  })
}
