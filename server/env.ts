/* Environment, read once and validated, so a missing secret fails at boot
 * rather than on the first request that happens to need it. */

const required = (name: string): string => {
  const value = process.env[name]
  if (!value) {
    throw new Error(
      `${name} is not set. Copy .env.example to .env and fill it in — see the Setup section of the README.`,
    )
  }
  return value
}

export const env = {
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),

  /**
   * A local MySQL on the same machine needs no TLS; a hosted one insists on
   * it. `ca` is the provider's certificate if they hand you one — without it
   * the connection is still encrypted, just unverified. See db.ts.
   */
  database: {
    ssl: process.env.DATABASE_SSL === 'true',
    ca: process.env.DATABASE_CA || null,
  },

  appOrigin: process.env.APP_ORIGIN || 'http://localhost:5173',
  port: Number(process.env.PORT || 3001),
  production: process.env.NODE_ENV === 'production',

  /**
   * Local-only Premium. With DEV_PREMIUM=true every signed-in account is
   * entitled as if it were subscribed, so the paid surfaces can be exercised
   * without Stripe keys or a webhook tunnel. It is ignored outright under
   * NODE_ENV=production: a flag left in a deployed .env must never be able
   * to give the product away.
   */
  devPremium: process.env.DEV_PREMIUM === 'true' && process.env.NODE_ENV !== 'production',

  /** Google sign-in is optional; the email/password form works without it. */
  google:
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET }
      : null,

  /**
   * Billing is optional too: without a secret key and at least one price the
   * app runs on the Free plan for everybody, the upgrade button explains why,
   * and no limit changes. Both prices are wanted — the pricing card offers a
   * monthly and a yearly choice — but one alone is enough to sell.
   *
   * The webhook secret is separate because the webhook is the only route that
   * needs it, and a deployment can legitimately have keys before it has a
   * tunnel to receive deliveries on.
   */
  stripe:
    process.env.STRIPE_SECRET_KEY && (process.env.STRIPE_PRICE_MONTHLY || process.env.STRIPE_PRICE_YEARLY)
      ? {
          secretKey: process.env.STRIPE_SECRET_KEY,
          webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || null,
          prices: {
            month: process.env.STRIPE_PRICE_MONTHLY || null,
            year: process.env.STRIPE_PRICE_YEARLY || null,
          },
          // The Team plan's per-seat prices. Optional: without them teams
          // still work, on the free team limits, and cannot be upgraded.
          teamPrices: {
            month: process.env.STRIPE_TEAM_PRICE_MONTHLY || null,
            year: process.env.STRIPE_TEAM_PRICE_YEARLY || null,
          },
        }
      : null,
}

export const ACCESS_TTL_SECONDS = 15 * 60
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000

export const AT_COOKIE = 'cai_at'
export const RT_COOKIE = 'cai_rt'
/** The refresh cookie is scoped to the only routes that ever read it. */
export const RT_COOKIE_PATH = '/api/auth'

/**
 * A readable marker that a session exists — no claims, no authority, just a
 * flag. It saves an anonymous page load from firing a /me and a /refresh that
 * can only fail, and lets the app render the sign-in screen without a flash.
 */
export const HINT_COOKIE = 'cai_session'
