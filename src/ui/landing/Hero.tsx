/* ------------------------------------------------------------------ *
 * The hero.
 *
 * The claim is that two kinds of thinking share one surface, so the hero
 * is the surface: the headline's annotations are drawn by the board's
 * own pen, and beside it a board called "Q2 planning" is used in front
 * of the visitor — a card placed from the bar, a note dropped, an arrow
 * drawn by a colleague to bind the two — before it is handed over for
 * them to drag. The board's right edge sits on the page's own column, level
 * with the nav above it and every section below it.
 * ------------------------------------------------------------------ */

import { useRef } from 'react'
import { lasso, sparkle, underline } from '../../lib/sketch'
import { navigate } from '../../lib/router'
import { Ink, Reveal } from './Ink'
import { BoardScene } from './Scene'

const UNDER = underline(2, 4, 196, { seed: 31 })
const LASSO = lasso(100, 30, 97, 25, { seed: 12 })
const BURST = sparkle(20, 20, 15, { seed: 61 })

export function Hero() {
  // The board's clock watches this: fully out of view is what ends the scene early.
  const section = useRef<HTMLElement>(null)

  return (
    <section
      id="hero"
      ref={section}
      className="pan-col relative z-[1] mx-auto w-full max-w-[1220px] px-6 pt-[132px] pb-20 sm:pt-[152px] sm:pb-24 lg:pt-[120px] lg:pb-32"
    >
      {/* Between 1024 and 1279 the board is shorter than the copy, and a board
          centred against it would send the connector that leaves its bottom
          edge straight through the small print; bottom-aligned, the line
          leaves below both. From 1280 the two are level and centred. */}
      <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:items-end lg:gap-8 xl:items-center">
        {/* ------------------------------ the claim ----------------------------- */}
        <div className="relative">
          <Reveal>
            <p className="hand flex items-center gap-2 text-[21px] leading-none text-[var(--color-brand-text)]">
              <Ink paths={BURST} width={40} height={40} className="h-[18px] w-[18px]" strokeWidth={1.6} delay={400} stagger={70} duration={280} />
              for teams who think out loud
            </p>
          </Reveal>

          <Reveal delay={70}>
            {/* 4.55vw, not 5.2: "Decide on numbers." runs 9.1px per font-px, and
                the column is 572px wide until 1360, so 64px there is three lines. */}
            <h1 className="display mt-5 text-[clamp(40px,4.55vw,64px)] text-[var(--color-ink-900)]">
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
                  className="absolute top-[-6%] left-[-3%] h-[114%] w-[106%]"
                  style={{ color: 'var(--landing-ink)' }}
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
              <button type="button" className="cta" onClick={() => navigate('/signup')}>
                Start a board
              </button>
              <a className="cta-ghost" href="#surface">
                See what a board holds
              </a>
            </div>
          </Reveal>

          <Reveal delay={280}>
            <p className="mt-6 text-[13px] text-[var(--color-ink-500)]">
              Free for five boards. No card. <span className="kbd mx-0.5">⌘</span>
              <span className="kbd">/</span> opens the AI,{' '}
              <span className="kbd mx-0.5">⌥⇧D</span> flips the lights.
            </p>
          </Reveal>
        </div>

        {/* ------------------------------ the board ----------------------------- */}
        <Reveal kind="settle" delay={180} className="relative">
          <BoardScene host={section} />
        </Reveal>
      </div>
    </section>
  )
}
