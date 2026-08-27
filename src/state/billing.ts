/* ------------------------------------------------------------------ *
 * The plan, and what is left of it.
 *
 * Loaded once per session and re-read after anything that could move a
 * number — creating or deleting a board, running an AI command, coming back
 * from Stripe. The limits are the server's, not this file's: what is here is
 * only enough to draw the meter and to stop a person walking into a wall the
 * API would have put in front of them anyway.
 * ------------------------------------------------------------------ */

import { create } from 'zustand'
import { api, ApiError } from '../lib/api'

export type PlanId = 'free' | 'pro'
export type Interval = 'month' | 'year'

export interface PlanLimits {
  boards: number | null
  ai: boolean
  aiPerMonth: number | null
}

export interface CatalogPlan {
  id: PlanId
  name: string
  tagline: string
  features: string[]
  limits: PlanLimits
}

export interface Price {
  interval: Interval
  /** Minor units — 1200 is $12.00. */
  amount: number
  currency: string
}

export interface BillingSummary {
  plan: PlanId
  /** False when the deployment has no Stripe keys: nothing can be bought. */
  configured: boolean
  intervals: Interval[]
  prices: Price[]
  savingPercent: number
  limits: PlanLimits
  usage: { boards: number; ai: number }
  catalog: { free: CatalogPlan; pro: CatalogPlan }
  subscription: {
    status: string
    interval: string
    currentPeriodEnd: string | null
    cancelAtPeriodEnd: boolean
  } | null
}

interface BillingState {
  summary: BillingSummary | null
  loading: boolean
  /** The reason the upgrade dialog was opened, so it can lead with it. */
  upgradeReason: string | null
  upgradeOpen: boolean
  /** Set while a checkout or portal redirect is being arranged. */
  redirecting: Interval | 'portal' | null
  error: string | null

  load: (quiet?: boolean) => Promise<void>
  openUpgrade: (reason?: string | null) => void
  closeUpgrade: () => void
  checkout: (interval: Interval) => Promise<void>
  portal: () => Promise<void>
}

export const useBilling = create<BillingState>()((set, get) => ({
  summary: null,
  loading: false,
  upgradeReason: null,
  upgradeOpen: false,
  redirecting: null,
  error: null,

  load: async (quiet = false) => {
    if (!quiet) set({ loading: true })
    try {
      const summary = await api<BillingSummary>('/api/billing/summary')
      set({ summary, loading: false })
    } catch {
      // A summary that will not load must not lock anyone out of their own
      // boards: the server is still the one enforcing every limit.
      set({ loading: false })
    }
  },

  openUpgrade: (reason = null) => set({ upgradeOpen: true, upgradeReason: reason, error: null }),
  closeUpgrade: () => set({ upgradeOpen: false, upgradeReason: null, error: null }),

  checkout: async (interval) => {
    if (get().redirecting) return
    set({ redirecting: interval, error: null })
    try {
      const { url } = await api<{ url: string }>('/api/billing/checkout', {
        method: 'POST',
        body: { interval },
      })
      // Stripe's own page, on Stripe's own domain — a full navigation, not a
      // fetch, and the tab does not come back until checkout is settled.
      location.href = url
    } catch (error) {
      set({
        redirecting: null,
        error:
          error instanceof ApiError && error.code === 'billing_unconfigured'
            ? 'Payments are not set up on this deployment yet.'
            : 'Could not start checkout. Please try again.',
      })
    }
  },

  portal: async () => {
    if (get().redirecting) return
    set({ redirecting: 'portal', error: null })
    try {
      const { url } = await api<{ url: string }>('/api/billing/portal', { method: 'POST' })
      location.href = url
    } catch {
      set({ redirecting: null, error: 'Could not open the billing portal.' })
    }
  },
}))

/* ------------------------------- readers -------------------------------- */

/** How many more boards this account may own — null when there is no ceiling. */
export function boardsLeft(summary: BillingSummary | null): number | null {
  if (!summary || summary.limits.boards === null) return null
  return Math.max(0, summary.limits.boards - summary.usage.boards)
}

/** Whether creating one more board would be refused. Optimistic when the
 *  summary has not loaded: the server refuses for real if it should. */
export const atBoardLimit = (summary: BillingSummary | null): boolean => boardsLeft(summary) === 0

export const isPro = (summary: BillingSummary | null): boolean => summary?.plan === 'pro'

/** "$12" / "$115" — trailing zeroes dropped, because prices read better without. */
export function formatPrice(price: Price): string {
  const major = price.amount / 100
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: price.currency.toUpperCase(),
    minimumFractionDigits: 0,
    maximumFractionDigits: Number.isInteger(major) ? 0 : 2,
  }).format(major)
}

/** The monthly-equivalent of a yearly price, for the "$9.58/mo billed yearly" line. */
export function perMonth(price: Price): string {
  return formatPrice({ ...price, amount: Math.round(price.amount / 12) })
}
