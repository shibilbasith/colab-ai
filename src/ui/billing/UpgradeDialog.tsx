/* ------------------------------------------------------------------ *
 * The pricing card.
 *
 * Opened by whatever the person just ran into — a sixth board, a locked
 * command bar — and it leads with that, because a dialog that answers the
 * question you actually had converts better than one that recites a price
 * list. Everything it shows comes from /api/billing/summary, so the plan
 * described here and the plan enforced by the API are the same object.
 * ------------------------------------------------------------------ */

import { useEffect, useState } from 'react'
import {
  formatPrice,
  perMonth,
  useBilling,
  type CatalogPlan,
  type Interval,
  type Price,
} from '../../state/billing'
import { IconCheck, IconClose, IconCrown, IconLock } from '../Icons'

export function UpgradeDialog() {
  const open = useBilling((s) => s.upgradeOpen)
  const close = useBilling((s) => s.closeUpgrade)
  const summary = useBilling((s) => s.summary)
  const reason = useBilling((s) => s.upgradeReason)
  const redirecting = useBilling((s) => s.redirecting)
  const error = useBilling((s) => s.error)
  const checkout = useBilling((s) => s.checkout)
  const portal = useBilling((s) => s.portal)

  // Yearly first: it is the better deal, and the toggle makes the monthly
  // option one click away rather than hidden.
  const [interval, setInterval] = useState<Interval>('year')

  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open, close])

  // Fall back to whichever interval this deployment actually sells.
  useEffect(() => {
    if (summary && summary.intervals.length && !summary.intervals.includes(interval)) {
      setInterval(summary.intervals[0])
    }
  }, [summary, interval])

  if (!open) return null

  const pro: CatalogPlan | undefined = summary?.catalog.pro
  const free: CatalogPlan | undefined = summary?.catalog.free
  const price = summary?.prices.find((p) => p.interval === interval) ?? null
  const alreadyPro = summary?.plan === 'pro'

  return (
    <div
      className="scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade to Premium"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="island island-solid rise thin-scroll max-h-[calc(100vh-40px)] w-[min(880px,100%)] overflow-y-auto p-0">
        <div className="grid md:grid-cols-[1.05fr_1fr]">
          {/* ------------------------- the pitch ------------------------- */}
          <section className="premium-wash relative flex flex-col justify-between gap-6 rounded-t-[13px] p-6 text-white md:rounded-tr-none md:rounded-bl-[13px] md:p-7">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-1 text-[11px] font-semibold tracking-wide uppercase">
                <IconCrown size={12} />
                Premium
              </span>

              <h2 className="mt-4 text-[26px] leading-[1.15] font-bold tracking-[-0.02em]">
                {alreadyPro ? 'You are on Premium.' : (pro?.tagline ?? 'Unlimited boards, and Claude on every one of them.')}
              </h2>

              {reason && !alreadyPro && (
                <p className="mt-3 rounded-xl bg-white/15 px-3.5 py-2.5 text-[12.5px] leading-relaxed">
                  {reason}
                </p>
              )}
            </div>

            <ul className="flex flex-col gap-2.5">
              {(pro?.features ?? []).map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-[12.5px] leading-snug">
                  <span className="mt-[1px] grid h-[17px] w-[17px] shrink-0 place-items-center rounded-full bg-white/22">
                    <IconCheck size={11} />
                  </span>
                  {feature}
                </li>
              ))}
            </ul>

            <p className="text-[11px] leading-relaxed text-white/70">
              Cancel any time from the billing portal. Your boards stay yours either way — a
              lapsed plan locks the AI bar and new boards, never the work already on them.
            </p>
          </section>

          {/* ------------------------ the decision ----------------------- */}
          <section className="flex flex-col p-6 md:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[15px] font-semibold text-[var(--color-ink-900)]">
                  {alreadyPro ? 'Your subscription' : 'Go Premium'}
                </p>
                <p className="mt-0.5 text-[12px] text-[var(--color-ink-500)]">
                  {alreadyPro
                    ? 'Change card, switch interval or cancel.'
                    : 'One plan, everything unlocked.'}
                </p>
              </div>
              <button
                onClick={close}
                aria-label="Close"
                className="-mt-1 -mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
              >
                <IconClose size={16} />
              </button>
            </div>

            {alreadyPro ? (
              <CurrentPlan onManage={() => void portal()} busy={redirecting === 'portal'} />
            ) : (
              <>
                {summary && summary.intervals.length > 1 && (
                  <div
                    className="seg-track mt-5"
                    style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}
                  >
                    <button
                      className="seg-tile"
                      data-active={interval === 'month'}
                      aria-pressed={interval === 'month'}
                      onClick={() => setInterval('month')}
                    >
                      Monthly
                    </button>
                    <button
                      className="seg-tile"
                      data-active={interval === 'year'}
                      aria-pressed={interval === 'year'}
                      onClick={() => setInterval('year')}
                    >
                      Yearly{summary.savingPercent > 0 ? ` · save ${summary.savingPercent}%` : ''}
                    </button>
                  </div>
                )}

                <PriceTag price={price} interval={interval} />

                <button
                  onClick={() => void checkout(interval)}
                  disabled={redirecting !== null || summary?.configured === false}
                  className="premium-wash mt-5 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[13.5px] font-semibold text-white shadow-[var(--shadow-card)] transition hover:brightness-[1.06] disabled:opacity-55"
                >
                  <IconCrown size={15} />
                  {redirecting === interval ? 'Opening checkout…' : 'Upgrade to Premium'}
                </button>

                {summary?.configured === false && (
                  <p className="mt-3 rounded-xl bg-[var(--color-shell)] px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--color-ink-500)]">
                    Payments are not configured on this deployment. Set{' '}
                    <code className="text-[var(--color-ink-700)]">STRIPE_SECRET_KEY</code> and a
                    price id in <code className="text-[var(--color-ink-700)]">.env</code> to take
                    subscriptions.
                  </p>
                )}

                <p className="mt-3 text-center text-[11px] text-[var(--color-ink-400)]">
                  Secure checkout by Stripe · cancel any time
                </p>

                {free && <FreeComparison plan={free} used={summary?.usage.boards ?? 0} />}
              </>
            )}

            {error && (
              <p className="mt-4 rounded-xl bg-[color-mix(in_srgb,#f43f5e_10%,transparent)] px-3.5 py-2.5 text-[12px] text-[#e11d48]">
                {error}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------- pieces -------------------------------- */

function PriceTag({ price, interval }: { price: Price | null; interval: Interval }) {
  if (!price) {
    return (
      <p className="mt-6 text-[13px] text-[var(--color-ink-400)]">Loading pricing…</p>
    )
  }

  return (
    <div className="mt-6">
      <p className="flex items-baseline gap-1.5">
        <span className="tnum text-[38px] leading-none font-bold tracking-[-0.03em] text-[var(--color-ink-900)]">
          {formatPrice(price)}
        </span>
        <span className="text-[13px] font-medium text-[var(--color-ink-500)]">
          /{interval === 'year' ? 'year' : 'month'}
        </span>
      </p>
      <p className="mt-1.5 text-[12px] text-[var(--color-ink-500)]">
        {interval === 'year'
          ? `${perMonth(price)} a month, billed yearly`
          : 'Billed monthly, per person'}
      </p>
    </div>
  )
}

function CurrentPlan({ onManage, busy }: { onManage: () => void; busy: boolean }) {
  const subscription = useBilling((s) => s.summary?.subscription ?? null)
  const usage = useBilling((s) => s.summary?.usage ?? null)
  const limits = useBilling((s) => s.summary?.limits ?? null)

  const renews = subscription?.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null

  return (
    <>
      <dl className="mt-5 flex flex-col gap-2.5 rounded-xl border border-[var(--color-line)] p-4">
        <Row label="Plan" value="Premium" />
        {subscription && (
          <Row
            label="Billing"
            value={subscription.interval === 'year' ? 'Yearly' : 'Monthly'}
          />
        )}
        {renews && (
          <Row
            label={subscription?.cancelAtPeriodEnd ? 'Access until' : 'Renews on'}
            value={renews}
          />
        )}
        <Row label="Boards" value={`${usage?.boards ?? 0} · unlimited`} />
        {limits?.aiPerMonth != null && (
          <Row
            label="AI this month"
            value={`${(usage?.ai ?? 0).toLocaleString()} of ${limits.aiPerMonth.toLocaleString()}`}
          />
        )}
      </dl>

      {subscription?.cancelAtPeriodEnd && (
        <p className="mt-3 rounded-xl bg-[var(--color-shell)] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--color-ink-500)]">
          Your subscription is set to end. You keep Premium until then, and you can resume it
          from the portal.
        </p>
      )}

      <button
        onClick={onManage}
        disabled={busy}
        className="mt-5 w-full rounded-xl border border-[var(--color-line-strong)] py-2.5 text-[13px] font-semibold text-[var(--color-ink-900)] transition hover:bg-[var(--color-shell)] disabled:opacity-55"
      >
        {busy ? 'Opening portal…' : 'Manage billing'}
      </button>
    </>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-[12.5px]">
      <dt className="text-[var(--color-ink-500)]">{label}</dt>
      <dd className="font-medium text-[var(--color-ink-900)]">{value}</dd>
    </div>
  )
}

function FreeComparison({ plan, used }: { plan: CatalogPlan; used: number }) {
  return (
    <div className="mt-6 border-t border-[var(--color-line)] pt-4">
      <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--color-ink-500)]">
        <IconLock size={13} />
        On Free you have
      </p>
      <ul className="mt-2.5 flex flex-col gap-1.5">
        {plan.features.slice(0, 3).map((feature) => (
          <li key={feature} className="plan-feature">
            <span className="plan-tick">
              <IconCheck size={10} />
            </span>
            {feature}
          </li>
        ))}
      </ul>
      {plan.limits.boards !== null && (
        <p className="tnum mt-2.5 text-[11.5px] text-[var(--color-ink-400)]">
          Using {used} of {plan.limits.boards} boards.
        </p>
      )}
    </div>
  )
}
