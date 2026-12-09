/* ------------------------------------------------------------------ *
 * The Stripe client, and the price lookup the pricing card is drawn from.
 *
 * Constructed lazily: an install with no keys never loads the SDK, and the
 * rest of the app is written so that is an ordinary state rather than a
 * broken one.
 * ------------------------------------------------------------------ */

import Stripe from 'stripe'
import { env } from '../env'
import { PRO, type Interval } from './plans'

declare module 'fastify' {
  interface FastifyRequest {
    /** The unparsed body, kept by the JSON parser in server/index.ts. Only
     *  the Stripe webhook reads it — a signature covers the exact bytes sent,
     *  which a re-serialised object would no longer match. */
    rawBody?: string
  }
}

let client: Stripe | null = null

/** Null when billing is not configured — callers answer 503 rather than throw. */
export function stripe(): Stripe | null {
  if (!env.stripe) return null
  client ??= new Stripe(env.stripe.secretKey, {
    // Failed calls are retried by the SDK; a network blip should not cost a
    // customer their checkout session.
    maxNetworkRetries: 2,
    appInfo: { name: 'colab.ai' },
  })
  return client
}

export const billingConfigured = () => Boolean(env.stripe)

/** The price id backing an interval, or null if that interval is not sold. */
export const priceIdFor = (interval: Interval): string | null =>
  env.stripe?.prices[interval] ?? null

/** The per-seat Team price for an interval, or null if the Team plan is not sold. */
export const teamPriceIdFor = (interval: Interval): string | null =>
  env.stripe?.teamPrices[interval] ?? null

export const teamIntervals = (): Interval[] =>
  (['month', 'year'] as const).filter((interval) => teamPriceIdFor(interval) !== null)

/** Which of the two intervals this deployment actually offers. */
export const soldIntervals = (): Interval[] =>
  (['month', 'year'] as const).filter((interval) => priceIdFor(interval) !== null)

/* ------------------------------- prices -------------------------------- */

export interface PublicPrice {
  interval: Interval
  /** Minor units — 1200 is $12.00. */
  amount: number
  currency: string
}

/** Prices change rarely and are read on every home screen load. */
const CACHE_MS = 10 * 60 * 1000
let cache: { at: number; prices: PublicPrice[] } | null = null

/**
 * What the plan costs, from Stripe when it can be reached.
 *
 * The catalog's own figures are the fallback, so the card still renders a
 * price during an outage — and so the numbers a developer sees before they
 * have created any Price objects are at least plausible.
 */
export async function planPrices(): Promise<PublicPrice[]> {
  const fallback = (): PublicPrice[] =>
    soldIntervals().map((interval) => ({
      interval,
      amount: PRO.price[interval],
      currency: PRO.currency,
    }))

  const api = stripe()
  if (!api) return fallback()
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.prices

  try {
    const prices = await Promise.all(
      soldIntervals().map(async (interval) => {
        const price = await api.prices.retrieve(priceIdFor(interval)!)
        return {
          interval,
          amount: price.unit_amount ?? PRO.price[interval],
          currency: price.currency ?? PRO.currency,
        }
      }),
    )
    cache = { at: Date.now(), prices }
    return prices
  } catch {
    return fallback()
  }
}
