/* ------------------------------------------------------------------ *
 * Two plans.
 *
 * The figures and the feature lines below mirror `server/billing/plans.ts`,
 * which is the one place the product defines them — the wall a person hits
 * and the promise they were shown are supposed to be the same table, and a
 * marketing page that quietly rounds a limit up breaks that.
 * ------------------------------------------------------------------ */

import { useState } from 'react'
import { curve } from '../../lib/sketch'
import { navigate } from '../../lib/router'
import { IconCheck, IconCrown } from '../Icons'
import { Ink, Reveal } from './Ink'
import { Eyebrow } from './parts'

const POINTER = curve([4, 6], [44, 40], [96, 30], { seed: 202, passes: 1, roughness: 1.2 })

const FREE = [
  'Up to 5 boards',
  'Unlimited collaborators on every board',
  'Real-time cursors, comments and presence',
  'All eight starter templates',
  'Share links with viewer, commenter or editor access',
]

const PREMIUM = [
  'Unlimited boards',
  'Claude-powered AI command bar — build, chart and arrange by asking',
  '1,000 AI commands a month',
  'AI reads the whole canvas for context, not just your selection',
  'Everything in Free, with no board ceiling',
]

export function Pricing() {
  const [yearly, setYearly] = useState(false)

  return (
    <section id="pricing" className="relative scroll-mt-24 bg-[var(--color-surface)] py-24 lg:py-32">
      <div className="mx-auto w-full max-w-[1220px] px-6">
        <Reveal className="max-w-[36rem]">
          <Eyebrow>what it costs</Eyebrow>
          <h2 className="display mt-4 text-[clamp(32px,4.6vw,50px)] text-[var(--color-ink-900)]">
            Free until you outgrow it.
          </h2>
          <p className="lede mt-5 text-[16.5px] leading-[1.65] text-[var(--color-ink-500)]">
            Five boards is enough to run a real project. The paid plan is mostly a way of buying
            the command bar.
          </p>
        </Reveal>

        {/* ------------------------------ the switch ---------------------------- */}
        <Reveal delay={80} className="mt-9 flex items-center gap-3">
          <div className="seg-track" style={{ gridAutoFlow: 'column' }}>
            <button className="seg-tile px-6 text-[13px]" data-active={!yearly} onClick={() => setYearly(false)}>
              Monthly
            </button>
            <button className="seg-tile px-6 text-[13px]" data-active={yearly} onClick={() => setYearly(true)}>
              Yearly
            </button>
          </div>
          <span className="hand text-[19px] leading-none text-[var(--color-brand-500)]">
            yearly keeps 20% of it
          </span>
        </Reveal>

        {/* ------------------------------- the cards ---------------------------- */}
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <Reveal delay={120}>
            <div className="flex h-full flex-col rounded-[22px] border border-[var(--color-line)] bg-[var(--color-canvas)] p-8">
              <h3 className="text-[15px] font-semibold text-[var(--color-ink-900)]">Free</h3>
              <p className="mt-1 text-[13.5px] text-[var(--color-ink-500)]">
                Enough to run a real project with your team.
              </p>

              <div className="mt-7 flex items-baseline gap-1.5">
                <span className="tnum text-[46px] leading-none font-semibold tracking-[-0.03em] text-[var(--color-ink-900)]">
                  $0
                </span>
                <span className="text-[13.5px] text-[var(--color-ink-400)]">forever</span>
              </div>

              <ul className="mt-8 flex-1 space-y-3">
                {FREE.map((feature) => (
                  <li key={feature} className="plan-feature">
                    <span className="plan-tick">
                      <IconCheck size={11} />
                    </span>
                    {feature}
                  </li>
                ))}
              </ul>

              <button
                onClick={() => navigate('/signup')}
                className="mt-8 w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] py-3 text-[14px] font-semibold text-[var(--color-ink-900)] transition hover:bg-[var(--color-shell)]"
              >
                Start a board
              </button>

              {/* The line people are most often surprised by. */}
              <div className="mt-5 flex items-start gap-1.5">
                <Ink
                  paths={POINTER}
                  width={100}
                  height={46}
                  className="mt-1 h-[26px] w-[54px] shrink-0 text-[var(--color-ink-300)]"
                  strokeWidth={1.7}
                  delay={400}
                />
                <span className="hand text-[18px] leading-tight text-[var(--color-ink-500)]">
                  boards shared with you never count against the five
                </span>
              </div>
            </div>
          </Reveal>

          <Reveal delay={180}>
            <div className="relative flex h-full flex-col overflow-hidden rounded-[22px] border border-[var(--color-brand-500)]/40 bg-[var(--color-surface)] shadow-[var(--shadow-lift)]">
              <div className="premium-wash flex items-center gap-2 px-8 py-2.5">
                <IconCrown size={14} />
                <span className="text-[11px] font-semibold tracking-[0.08em] uppercase">Premium</span>
              </div>

              <div className="flex flex-1 flex-col p-8">
                <p className="text-[13.5px] text-[var(--color-ink-500)]">
                  Unlimited boards, and Claude on every one of them.
                </p>

                <div className="mt-7 flex items-baseline gap-1.5">
                  <span className="tnum text-[46px] leading-none font-semibold tracking-[-0.03em] text-[var(--color-ink-900)]">
                    {yearly ? '$115' : '$12'}
                  </span>
                  <span className="text-[13.5px] text-[var(--color-ink-400)]">
                    {yearly ? 'a year' : 'a month'}
                  </span>
                </div>

                <ul className="mt-8 flex-1 space-y-3">
                  {PREMIUM.map((feature) => (
                    <li key={feature} className="plan-feature">
                      <span className="plan-tick">
                        <IconCheck size={11} />
                      </span>
                      {feature}
                    </li>
                  ))}
                </ul>

                <button
                  onClick={() => navigate('/signup')}
                  className="premium-wash mt-8 w-full rounded-xl py-3 text-[14px] font-semibold transition"
                >
                  Start free, upgrade when it pinches
                </button>

                <p className="mt-4 text-[12px] leading-relaxed text-[var(--color-ink-400)]">
                  Cancel from the billing portal at any time. A lapsed subscription closes the
                  command bar and stops new boards — it never touches the boards you already made.
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
