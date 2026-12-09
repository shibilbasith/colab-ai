/* ------------------------------------------------------------------ *
 * Two plans, on two sheets from the same pad.
 *
 * The figures and the feature lines below mirror `server/billing/plans.ts`,
 * which is the one place the product defines them — the wall a person hits
 * and the promise they were shown are supposed to be the same table, and a
 * marketing page that quietly rounds a limit up breaks that.
 *
 * The sheets are paper, not cards: the same weight, the same shadow, a
 * strip of tape each, so the free plan is never the lesser one. They arrive
 * stacked and part as the page pans down to them — driven by the scroll
 * clock, never un-parting, and laid out on the very first tick, so nobody
 * ever reads a figure through another sheet. After that the only thing that
 * moves is the arithmetic: choosing Yearly puts the struck monthly total on
 * the sheet beside the price, so "keeps 20% of it" is a sum the visitor can
 * check rather than a claim in the margin.
 * ------------------------------------------------------------------ */

import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { curve, line, underline } from '../../lib/sketch'
import { navigate } from '../../lib/router'
import { IconCheck, IconCrown } from '../Icons'
import { clamp, COARSE, REDUCE, useScrollClock } from './clock'
import { Ink, Reveal } from './Ink'
import { Eyebrow, Frame, Paper } from './parts'

/* -------------------------------- figures ------------------------------- */

/**
 * Dollars a month and dollars a year, as `server/billing/plans.ts` has them
 * (`price.month` 1200 and `price.year` 11500, in cents). The struck total is
 * computed, not typed, so the sheet's arithmetic cannot drift from the bill.
 */
const MONTHLY = 12
const YEARLY = 115
const MONTHLY_TOTAL = MONTHLY * 12

const FREE = [
  'Up to 5 boards',
  '10 AI commands a month, to try it',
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

/* ---------------------------------- ink --------------------------------- */

const POINTER = curve([4, 6], [44, 40], [96, 30], { seed: 202, passes: 1, roughness: 1.2 })

/** One pass through the monthly total, tilted a hair: the sum was done. */
const STRIKE = line(0, 8, 84, 6, { seed: 77, passes: 1 })

/** Under "yearly keeps 20% of it" — the claim the struck figure proves. */
const KEEPS = underline(0, 2, 150, { seed: 23 })

/* -------------------------------- the pad ------------------------------- */

/**
 * Where each sheet sits on the pad (p = 0) and where it lies once parted
 * (p = 1): a literal per sheet, read by `.sheet`. Free is the lower sheet
 * and lands a touch more askew; Premium was on top and lands nearer flat.
 */
const PAD = {
  free: { '--sx': '24%', '--sy': '14px', '--r0': '-2.6deg', '--r1': '-0.6deg' } as CSSProperties,
  premium: { '--sx': '-24%', '--sy': '0px', '--r0': '1.8deg', '--r1': '0.4deg' } as CSSProperties,
}

/** The sheets have fully parted once the frame's top has climbed this far up the viewport. */
const PART_OVER = 0.45

/**
 * Part the sheets as the frame climbs into view. One number, `--sheet-p`,
 * written to the sheets themselves — `.sheet` declares the property on its
 * own element, so a value inherited from the frame would be shadowed — and
 * only ever raised: a visitor who scrolls back up finds the table as they
 * left it. The clock's first tick is synchronous, so a section reached by
 * anchor is laid out before its first paint. A finger, a narrow page or a
 * request for less motion gets the parted state and nothing else.
 */
function useSheetParting(grid: RefObject<HTMLDivElement | null>) {
  const frame = useRef<HTMLElement | null>(null)
  const sheets = useRef<HTMLElement[]>([])
  const wide = useRef<MediaQueryList | null>(null)
  // Below zero until the first write: the stylesheet's rest value is 1, so
  // the stacked state has to be written even when the frame is still below
  // the fold, and only a real change is written after that.
  const written = useRef(-1)

  // Declared before the clock hook, so its synchronous first tick already
  // has the frame host (the grid is the section's own element; the frame
  // and the sheets are the foundation's, reached from it once).
  useLayoutEffect(() => {
    const el = grid.current
    frame.current = el?.closest<HTMLElement>('.frame') ?? null
    sheets.current = el ? [...el.querySelectorAll<HTMLElement>('.sheet')] : []
    wide.current = typeof matchMedia === 'function' ? matchMedia('(min-width: 1024px)') : null
  }, [grid])

  useScrollClock(frame, (rect, vh) => {
    if (written.current >= 1) return
    const still = COARSE || REDUCE || !wide.current?.matches
    const p = still ? 1 : Math.max(written.current, clamp((vh - rect.top) / (PART_OVER * vh), 0, 1))
    if (p === written.current) return
    written.current = p
    const value = p.toFixed(4)
    for (const sheet of sheets.current) sheet.style.setProperty('--sheet-p', value)
  })
}

/* -------------------------------- section ------------------------------- */

export function Pricing() {
  const [yearly, setYearly] = useState(false)
  const grid = useRef<HTMLDivElement>(null)
  useSheetParting(grid)

  return (
    <section id="pricing" className="relative z-[1] scroll-mt-24 pb-24 lg:pb-32">
      <div className="pan-col mx-auto w-full max-w-[1220px] px-6">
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
        <Reveal delay={80} className="mt-9 flex flex-wrap items-center gap-x-3 gap-y-3">
          <div className="seg-track" style={{ gridAutoFlow: 'column' }} role="group" aria-label="Billing period">
            <button
              type="button"
              className="seg-tile px-6 text-[13px]"
              data-active={!yearly}
              aria-pressed={!yearly}
              onClick={() => setYearly(false)}
            >
              Monthly
            </button>
            <button
              type="button"
              className="seg-tile px-6 text-[13px]"
              data-active={yearly}
              aria-pressed={yearly}
              onClick={() => setYearly(true)}
            >
              Yearly
            </button>
          </div>
          <span className="hand relative inline-block text-[19px] leading-none text-[var(--color-brand-text)]">
            yearly keeps 20% of it
            {/* Drawn the moment the claim is chosen; gone, not un-drawn, when it is not. */}
            {yearly && (
              <Ink
                paths={KEEPS}
                width={150}
                height={12}
                className="absolute inset-x-0 -bottom-[9px] h-[12px]"
                strokeWidth={1.8}
                duration={320}
                force
              />
            )}
          </span>
        </Reveal>

        {/* ------------------------------- the sheets --------------------------- */}
        <Reveal kind="settle" delay={120}>
          <Frame tab="Pricing" anchor="pricing-frame" className="mt-10 p-5 sm:p-7">
            <div ref={grid} className="grid gap-5 lg:grid-cols-2">
              <Paper
                kind="sheet"
                tape
                tapeRotate={-3}
                rotate={-0.6}
                settle={false}
                aria-hidden={false}
                className="sheet flex h-full flex-col p-6 sm:p-8"
                style={PAD.free}
              >
                <h3 className="text-[15px] font-semibold text-[var(--color-ink-900)]">Free</h3>
                <p className="mt-1 text-[13.5px] text-[var(--color-ink-500)]">
                  Enough to run a real project with your team.
                </p>

                <p className="mt-7 flex items-baseline gap-1.5">
                  <span className="tnum text-[46px] leading-none font-semibold tracking-[-0.03em] text-[var(--color-ink-900)]">
                    $0
                  </span>
                  <span className="text-[13.5px] text-[var(--color-ink-500)]">forever</span>
                </p>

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
                  type="button"
                  data-anchor="free-cta"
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
              </Paper>

              <Paper
                kind="sheet"
                tape
                tapeRotate={2}
                rotate={0.4}
                settle={false}
                aria-hidden={false}
                className="sheet sheet-premium z-[2] flex h-full flex-col"
                style={PAD.premium}
              >
                {/* The header rounds its own corners: the sheet cannot clip, or it would take the tape with it. */}
                <div className="premium-wash flex items-center gap-2 rounded-t-[9px] px-6 py-2.5 sm:px-8">
                  <IconCrown size={14} />
                  <span className="text-[11px] font-semibold tracking-[0.08em] uppercase">Premium</span>
                </div>

                <div className="flex flex-1 flex-col p-6 sm:p-8">
                  <p className="text-[13.5px] text-[var(--color-ink-500)]">
                    Unlimited boards, and Claude on every one of them.
                  </p>

                  {/* The live figure is what is announced; the struck total is the working, shown but not read. */}
                  <p aria-live="polite" className="mt-7 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                    {yearly && (
                      <span
                        aria-hidden
                        className="tnum relative mr-2 text-[26px] leading-none font-medium tracking-[-0.02em] text-[var(--color-ink-400)]"
                      >
                        ${MONTHLY_TOTAL}
                        <Ink
                          paths={STRIKE}
                          width={84}
                          height={14}
                          className="absolute inset-x-0 top-1/2 h-[14px] -translate-y-1/2"
                          strokeWidth={2}
                          style={{ color: 'var(--landing-ink)' }}
                          delay={120}
                          duration={320}
                          force
                        />
                      </span>
                    )}
                    <span className="price-roll tnum text-[46px] leading-none font-semibold tracking-[-0.03em] text-[var(--color-ink-900)]">
                      <span key={yearly ? 'y' : 'm'}>${yearly ? YEARLY : MONTHLY}</span>
                    </span>
                    <span className="whitespace-nowrap text-[13.5px] text-[var(--color-ink-500)]">
                      {yearly ? 'a year' : 'a month'}
                    </span>
                  </p>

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
                    type="button"
                    onClick={() => navigate('/signup')}
                    className="premium-wash mt-8 w-full rounded-xl py-3 text-[14px] font-semibold transition"
                  >
                    Start free, upgrade when it pinches
                  </button>

                  <p className="mt-4 text-[12px] leading-relaxed text-[var(--color-ink-500)]">
                    Cancel from the billing portal at any time. A lapsed subscription drops the
                    command bar back to Free’s ten a month and stops new boards — it never touches
                    the boards you already made.
                  </p>
                </div>
              </Paper>
            </div>
          </Frame>
        </Reveal>
      </div>
    </section>
  )
}
