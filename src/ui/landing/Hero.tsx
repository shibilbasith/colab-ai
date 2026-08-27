/* ------------------------------------------------------------------ *
 * The hero.
 *
 * The claim is that two kinds of thinking share one surface, so the hero
 * shows them sharing one: a KPI card with real arithmetic in it, an arrow
 * drawn by hand, and a note asking the question the number provokes. The
 * annotations on the headline are drawn by the board's own pen.
 * ------------------------------------------------------------------ */

import { arrow, lasso, sparkle, underline } from '../../lib/sketch'
import { navigate } from '../../lib/router'
import { Ink, Reveal } from './Ink'
import { Kpi, LiveSurface, PeerCursor, Sticky } from './parts'

const UNDER = underline(2, 4, 196, { seed: 31 })
const LASSO = lasso(100, 30, 97, 25, { seed: 12 })
const LINK = arrow([[14, 16], [64, 74], [126, 96]], { seed: 88, roughness: 1.1 })
const POINTER = arrow([[6, 4], [30, 20], [48, 40]], { seed: 5, roughness: 1.2 })
const BURST = sparkle(20, 20, 15, { seed: 61 })

export function Hero() {
  return (
    <section className="relative mx-auto w-full max-w-[1220px] px-6 pt-[132px] pb-20 sm:pt-[164px] lg:pb-28">
      <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,1.16fr)_minmax(0,0.94fr)] lg:gap-8">
        {/* ------------------------------ the claim ----------------------------- */}
        <div className="relative">
          <Reveal>
            <p className="hand flex items-center gap-2 text-[21px] leading-none text-[var(--color-brand-500)]">
              <Ink paths={BURST} width={40} height={40} className="h-[18px] w-[18px]" strokeWidth={1.6} delay={400} stagger={70} duration={280} />
              for teams who think out loud
            </p>
          </Reveal>

          <Reveal delay={70}>
            <h1 className="display mt-5 text-[clamp(40px,6vw,64px)] text-[var(--color-ink-900)]">
              Think in{' '}
              <span className="relative inline-block">
                ink
                <Ink
                  paths={UNDER}
                  width={200}
                  height={20}
                  className="absolute -bottom-[0.1em] left-[-2%] h-[0.24em] w-[104%] text-[var(--color-ink-900)]"
                  strokeWidth={2.4}
                  delay={620}
                  stagger={130}
                />
              </span>
              .
              <br />
              Decide on{' '}
              <span className="relative inline-block">
                numbers
                <Ink
                  paths={LASSO}
                  width={200}
                  height={60}
                  className="absolute top-[-6%] left-[-3%] h-[114%] w-[106%] text-[var(--color-brand-500)]"
                  strokeWidth={2.2}
                  delay={1080}
                  duration={880}
                />
              </span>
              .
            </h1>
          </Reveal>

          <Reveal delay={140}>
            <p className="lede mt-7 max-w-[30rem] text-[17px] leading-[1.62] text-[var(--color-ink-500)]">
              An infinite canvas where a revenue chart, a hand-drawn arrow and a sticky note are
              the same kind of object. Sketch the argument, drop the real figures in beside it,
              and settle it in one place.
            </p>
          </Reveal>

          <Reveal delay={210}>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <button className="cta" onClick={() => navigate('/signup')}>
                Start a board
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h13M13 6l6 6-6 6" />
                </svg>
              </button>
              <a className="cta-ghost" href="#surface">
                See what a board holds
              </a>
            </div>
          </Reveal>

          <Reveal delay={280}>
            <p className="mt-6 text-[13px] text-[var(--color-ink-400)]">
              Free for five boards. No card. <span className="kbd mx-0.5">⌘</span>
              <span className="kbd">/</span> opens the AI,{' '}
              <span className="kbd mx-0.5">⌥⇧D</span> flips the lights.
            </p>
          </Reveal>
        </div>

        {/* ------------------------------ the board ----------------------------- */}
        <Reveal delay={180} className="relative">
          <BoardSlice />
        </Reveal>
      </div>
    </section>
  )
}

/**
 * A corner of a real board, tilted the way a sheet of paper lands. Nothing
 * here is a screenshot: the card computes its own sparkline, the arrow is
 * drawn by the pen, the note is the note, and pointing at any of it puts
 * you on the board beside Mira and Ravi.
 */
function BoardSlice() {
  return (
    <LiveSurface
      name="You"
      hint="just arrived"
      className="relative mx-auto h-[400px] w-full max-w-[540px] sm:h-[440px]"
    >
      <div
        className="absolute inset-0 overflow-hidden rounded-[22px] border border-[var(--color-line)] bg-[var(--color-canvas)] shadow-[var(--shadow-lift)]"
        style={{ transform: 'rotate(-1.1deg)' }}
      >
        <div className="lattice absolute inset-0 opacity-70" />
      </div>

      {/* The card the conversation is about. */}
      <div className="absolute top-[42px] left-[6%] sm:left-[8%]" style={{ transform: 'rotate(-1.1deg)' }}>
        <Kpi
          label="Recurring revenue"
          value="$63,480"
          delta="+12.4%"
          data={[38, 41, 39, 45, 44, 52, 49, 58, 63]}
          width={228}
          className="shadow-[var(--shadow-card)]"
        />
      </div>

      {/* Hand-drawn glue between the number and the question. */}
      <Ink
        paths={LINK}
        width={140}
        height={110}
        className="absolute top-[166px] right-[36%] left-[38%] h-[112px] text-[var(--color-ink-700)]"
        strokeWidth={2}
        delay={1500}
        stagger={140}
        duration={560}
      />

      <div className="absolute right-[4%] bottom-[42px]">
        <Sticky paper="#FEF3C7" rotate={4.5} size={158}>
          why did April jump?
        </Sticky>
      </div>

      {/* Someone else is in here. */}
      <PeerCursor
        name="Mira"
        color="#0EA5E9"
        hint="commenting"
        className="drift-a"
        style={{ top: 96, right: 46 }}
      />
      <PeerCursor
        name="Ravi"
        color="#F43F5E"
        className="drift-b"
        style={{ bottom: 128, left: 40 }}
      />

      {/* A note in the margin, pointing back at the people it is about. */}
      <div className="absolute -top-9 right-[12%] hidden items-start gap-1 sm:flex">
        <span className="hand mt-1 text-[19px] leading-none text-[var(--color-ink-400)]">
          live, both of us
        </span>
        <Ink
          paths={POINTER}
          width={64}
          height={52}
          className="h-[32px] w-[38px] text-[var(--color-ink-300)]"
          strokeWidth={1.7}
          delay={1900}
          stagger={120}
        />
      </div>
    </LiveSurface>
  )
}
