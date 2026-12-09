/* ------------------------------------------------------------------ *
 * Entitlement: the one place that turns a subscription into permission.
 *
 * Every gate in the app asks a function here rather than comparing plans
 * inline, so "what does a paying customer get" is answerable by reading one
 * file — and so a lapsed subscription closes every door at once.
 * ------------------------------------------------------------------ */

import { Plan, SubscriptionStatus } from '@prisma/client'
import { db } from '../db'
import { env } from '../env'
import { currentPeriod, PLANS, TEAM_LIMITS, type PlanDefinition, type PlanLimits, type TeamLimits } from './plans'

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
  /** True when AI comes from a paid team rather than the person's own plan. */
  aiViaTeam: boolean
  /** Boards owned right now, against `limits.boards`. */
  boardsUsed: number
  aiUsed: number
}

/** Resolve from the subscription row rather than User.plan, so a webhook that
 *  was missed or replayed out of order cannot leave a free account paid. */
export async function entitlementsFor(userId: string): Promise<Entitlements> {
  const [subscription, boardsUsed, usage] = await Promise.all([
    db.subscription.findUnique({ where: { userId } }),
    // Personal boards only: a team board counts against the team's allowance.
    db.board.count({ where: { ownerId: userId, teamId: null } }),
    db.aiUsage.findUnique({ where: { userId_period: { userId, period: currentPeriod() } } }),
  ])

  const paid =
    // Local-only override (DEV_PREMIUM in .env, refused under NODE_ENV=
    // production). Nothing is written to the subscription row, so clearing
    // the flag drops the account straight back to Free.
    env.devPremium ||
    (subscription !== null &&
      PAID_STATUSES.includes(subscription.status) &&
      // A cancelled-at-period-end subscription keeps working until the date
      // it was paid up to, which is exactly what Stripe's own status says.
      (subscription.currentPeriodEnd === null ||
        subscription.currentPeriodEnd.getTime() > Date.now()))

  const plan = paid ? Plan.pro : Plan.free
  const definition = PLANS[plan]
  // A paid team gives each of its members the AI command bar, on top of
  // whatever their own plan says. Boards stay as their own plan has them.
  const viaTeam = !paid && (await inPaidTeam(userId))

  return {
    plan,
    definition,
    limits: viaTeam ? { ...definition.limits, ai: true, aiPerMonth: PLANS.team.limits.aiPerMonth } : definition.limits,
    aiViaTeam: viaTeam,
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
  /** `upgrade` when a bigger allowance is for sale — a Free account's taster. */
  | { code: 'ai_quota'; message: string; limit: number; used: number; upgrade: boolean }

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
    // Free gets a taster; running out of it is the moment Premium is for.
    // A paid allowance running out has nothing left to sell.
    const upgrade = entitlements.plan === Plan.free && !entitlements.aiViaTeam
    return {
      code: 'ai_quota',
      message: upgrade
        ? `You have used the ${aiPerMonth.toLocaleString()} free AI commands for this month. Premium includes ${PLANS.pro.limits.aiPerMonth?.toLocaleString()} a month — or yours reset on the 1st.`
        : `You have used all ${aiPerMonth.toLocaleString()} AI commands included this month. Your allowance resets on the 1st.`,
      limit: aiPerMonth,
      used: entitlements.aiUsed,
      upgrade,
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

/* ------------------------------------------------------------------ *
 * Teams.
 * ------------------------------------------------------------------ */

/** A team's subscription counts under the same rules as a person's. */
export function subscriptionPays(
  subscription: { status: SubscriptionStatus; currentPeriodEnd: Date | null } | null,
): boolean {
  return (
    subscription !== null &&
    PAID_STATUSES.includes(subscription.status) &&
    (subscription.currentPeriodEnd === null || subscription.currentPeriodEnd.getTime() > Date.now())
  )
}

async function inPaidTeam(userId: string): Promise<boolean> {
  if (env.devPremium) return true
  const teams = await db.teamMember.findMany({
    where: { userId },
    select: { team: { select: { subscription: true } } },
  })
  return teams.some((t) => subscriptionPays(t.team.subscription))
}

export interface TeamEntitlements {
  plan: 'free' | 'team'
  limits: TeamLimits
  members: number
  boards: number
}

export async function teamEntitlements(teamId: string): Promise<TeamEntitlements> {
  const [subscription, members, boards] = await Promise.all([
    db.teamSubscription.findUnique({ where: { teamId } }),
    db.teamMember.count({ where: { teamId } }),
    db.board.count({ where: { teamId } }),
  ])
  const plan = env.devPremium || subscriptionPays(subscription) ? 'team' : 'free'
  return { plan, limits: TEAM_LIMITS[plan], members, boards }
}

export interface TeamDenial {
  code: 'team_board_limit' | 'team_member_limit'
  message: string
  limit: number
}

export function teamBoardDenial(t: TeamEntitlements): TeamDenial | null {
  if (t.limits.boards === null || t.boards < t.limits.boards) return null
  return {
    code: 'team_board_limit',
    message: `A free team holds ${t.limits.boards} boards. Upgrade the team to the Team plan for unlimited boards.`,
    limit: t.limits.boards,
  }
}

export function teamMemberDenial(t: TeamEntitlements): TeamDenial | null {
  if (t.limits.members === null || t.members < t.limits.members) return null
  return {
    code: 'team_member_limit',
    message: `A free team has room for ${t.limits.members} people. Upgrade the team to the Team plan to add more.`,
    limit: t.limits.members,
  }
}
