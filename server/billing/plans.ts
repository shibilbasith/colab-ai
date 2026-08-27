/* ------------------------------------------------------------------ *
 * What each plan is worth.
 *
 * One table, read by the server when it enforces a limit and by the browser
 * when it draws the pricing card — so the wall a person hits and the promise
 * they were sold can never drift apart. Prices here are the fallback shown
 * when Stripe is unreachable; the live figures come from the Price objects.
 * ------------------------------------------------------------------ */

import { Plan } from '@prisma/client'

export type Interval = 'month' | 'year'

export interface PlanLimits {
  /** Boards this person may *own*. Boards shared with them are never counted:
   *  joining a colleague's board is not consuming your own allowance. */
  boards: number | null
  /** Whether the AI command bar works at all. */
  ai: boolean
  /** AI commands per calendar month, once `ai` is true. */
  aiPerMonth: number | null
}

export interface PlanDefinition {
  id: Plan
  name: string
  tagline: string
  limits: PlanLimits
  /** Sold on the pricing card, in the order they matter. */
  features: string[]
  /** Minor units, in `currency` — superseded by Stripe when configured. */
  price: Record<Interval, number>
  currency: string
}

export const FREE: PlanDefinition = {
  id: Plan.free,
  name: 'Free',
  tagline: 'Enough to run a real project with your team.',
  limits: { boards: 5, ai: false, aiPerMonth: 0 },
  features: [
    'Up to 5 boards',
    'Unlimited collaborators on every board',
    'Real-time cursors, comments and presence',
    'All eight starter templates',
    'Share links with viewer, commenter or editor access',
  ],
  price: { month: 0, year: 0 },
  currency: 'usd',
}

export const PRO: PlanDefinition = {
  id: Plan.pro,
  name: 'Premium',
  tagline: 'Unlimited boards, and Claude on every one of them.',
  limits: { boards: null, ai: true, aiPerMonth: 1000 },
  features: [
    'Unlimited boards',
    'Claude-powered AI command bar — build, chart and arrange by asking',
    '1,000 AI commands a month',
    'AI reads the whole canvas for context, not just your selection',
    'Everything in Free, with no board ceiling',
  ],
  price: { month: 1200, year: 11500 },
  currency: 'usd',
}

export const PLANS: Record<Plan, PlanDefinition> = { [Plan.free]: FREE, [Plan.pro]: PRO }

/** Twelve months at the monthly rate, against the yearly rate. */
export const yearlySavingPercent = (price: Record<Interval, number>): number => {
  const full = price.month * 12
  if (!full || !price.year) return 0
  return Math.round(((full - price.year) / full) * 100)
}

/** The current billing period, as AiUsage keys it. UTC, so a person crossing
 *  a timezone does not get a second allowance. */
export const currentPeriod = (now = new Date()): string =>
  `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
