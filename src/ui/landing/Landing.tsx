/* ------------------------------------------------------------------ *
 * The landing page.
 *
 * What a signed-out visitor gets at `/`. It is assembled from the same
 * tokens, islands and pen as the board, on the theory that the honest way
 * to sell a drawing tool is to draw the page with it.
 *
 * The page is one board and scrolling is panning down it: every section
 * is a window onto that board, and the connectors between the windows are
 * drawn by the scroll. The nav's hand underline is the "you are here";
 * there is no minimap, because chrome about the page is not the product,
 * and the connectors already say where the pan has got to.
 * ------------------------------------------------------------------ */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { navigate } from '../../lib/router'
import { lasso, sketch, underline } from '../../lib/sketch'
import type { Theme } from '../../lib/theme'
import { useStore } from '../../state/store'
import { IconMoon, IconSun, IconSystem } from '../Icons'
import { Ask } from './Ask'
import { ConnectorLayer, type Link } from './Connectors'
import { Hero } from './Hero'
import { Ink, Reveal } from './Ink'
import { DrawSurface } from './parts'
import { Pricing } from './Pricing'
import { Surface } from './Surface'
import { Together } from './Together'
import { Toolkit } from './Toolkit'

/** The five tabs, in the order they are panned past. The ids are the sections'. */
const NAV = [
  { label: 'Canvas', id: 'surface' },
  { label: 'Toolkit', id: 'canvas' },
  { label: 'AI', id: 'ask' },
  { label: 'Together', id: 'together' },
  { label: 'Pricing', id: 'pricing' },
]

const SECTION_IDS = NAV.map((item) => item.id)

/** The pan's trail: each window's bottom edge to the next window's tab. */
const LINKS: Link[] = [
  { from: 'hero-board', to: 'canvas-board', seed: 1200 },
  { from: 'canvas-board', to: 'toolkit-frame', seed: 1201 },
  { from: 'toolkit-frame', to: 'ai-board', seed: 1202, label: 'or just ask' },
  { from: 'ai-board', to: 'together-board', seed: 1203 },
  { from: 'together-board', to: 'pricing-frame', seed: 1204 },
  { from: 'free-cta', to: 'closing-cta', seed: 1205, final: true },
]

export function Landing() {
  return (
    <div id="top" className="min-h-full w-full overflow-x-hidden bg-[var(--color-shell)]">
      <Nav />
      <main className="relative">
        <ConnectorLayer links={LINKS} />
        <Hero />
        <Surface />
        <Toolkit />
        <Ask />
        <Together />
        <Pricing />
        <Closing />
      </main>
      <Footer />
    </div>
  )
}

/* --------------------------------- nav ---------------------------------- */

const THEMES: { value: Theme; icon: typeof IconSun; label: string }[] = [
  { value: 'light', icon: IconSun, label: 'Light' },
  { value: 'dark', icon: IconMoon, label: 'Dark' },
  { value: 'system', icon: IconSystem, label: 'System' },
]

/** The underline that says which tab the pan has reached. */
const HERE = underline(0, 2, 60, { seed: 19 })

/**
 * Which of the sections is under the reader: the one crossing a band a
 * little above the middle of the viewport. One observer for the page's
 * life — it is the one piece of page chrome that has to keep watching.
 */
function useHere(ids: string[]): string | null {
  const [here, setHere] = useState<string | null>(null)

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return
    const crossing = new Map<string, boolean>()
    const observer = new IntersectionObserver(
      (records) => {
        for (const record of records) crossing.set(record.target.id, record.isIntersecting)
        // Two can cross the band at once where sections meet; the earlier
        // one is the one the reader is still leaving.
        setHere(ids.find((id) => crossing.get(id)) ?? null)
      },
      { rootMargin: '-40% 0px -55% 0px', threshold: 0 },
    )
    for (const id of ids) {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [ids])

  return here
}

function Nav() {
  const [scrolled, setScrolled] = useState(false)
  const here = useHere(SECTION_IDS)

  // The bar is transparent over the top of the hero and becomes an island
  // once there is content behind it to sit on.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className="fixed top-3 left-1/2 z-50 w-[min(1160px,calc(100vw-24px))] -translate-x-1/2 sm:top-4">
      <nav
        className={`flex items-center justify-between gap-4 rounded-[16px] px-3 py-2 transition-all duration-300 sm:px-4 ${
          scrolled ? 'island' : 'border border-transparent'
        }`}
      >
        <a href="#top" className="flex shrink-0 items-center gap-2 px-1">
          <span className="text-[18px] font-bold tracking-[-0.025em] text-[var(--color-ink-900)]">
            colab<span className="text-[var(--color-brand-text)]">.ai</span>
          </span>
        </a>

        <ul className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                aria-current={here === item.id ? 'true' : undefined}
                className="nav-here block rounded-lg px-3 py-1.5 text-[13.5px] font-medium text-[var(--color-ink-500)] transition hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-text)] aria-[current=true]:bg-[var(--color-brand-50)] aria-[current=true]:text-[var(--color-brand-text)]"
              >
                {item.label}
                <Ink
                  paths={HERE}
                  width={60}
                  height={10}
                  mode="static"
                  className="ink-here"
                  strokeWidth={1.6}
                  style={{ color: 'var(--landing-ink)' }}
                />
              </a>
            </li>
          ))}
        </ul>

        <div className="flex shrink-0 items-center gap-1.5">
          <ThemeToggle />
          <button
            onClick={() => navigate('/login')}
            className="hidden rounded-lg px-3 py-1.5 text-[13.5px] font-medium text-[var(--color-ink-700)] transition hover:text-[var(--color-ink-900)] sm:block"
          >
            Sign in
          </button>
          <button
            onClick={() => navigate('/signup')}
            className="rounded-xl bg-[var(--color-ink-900)] px-3.5 py-2 text-[13px] font-semibold text-[var(--color-on-ink)] transition hover:bg-[var(--color-brand-500)] hover:text-[var(--color-on-brand)]"
          >
            Start a board
          </button>
        </div>
      </nav>
    </header>
  )
}

/** The same three-way choice the app's appearance menu offers. */
function ThemeToggle() {
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const next = THEMES[(THEMES.findIndex((t) => t.value === theme) + 1) % THEMES.length]
  const Icon = THEMES.find((t) => t.value === theme)?.icon ?? IconSystem

  return (
    <button
      onClick={() => setTheme(next.value)}
      title={`Appearance: ${theme} — switch to ${next.label.toLowerCase()}`}
      aria-label={`Appearance: ${theme}. Switch to ${next.label.toLowerCase()}.`}
      className="tool-btn"
    >
      <Icon size={16} />
    </button>
  )
}

/* ------------------------------- the close ------------------------------ */

/* Drawn as ten points rather than four: at this size a rectangle with only
   corners in it reads as a border, and the whole idea is that it does not. */
const FRAME = sketch(
  [
    [5, 6], [215, 3], [425, 7], [635, 4],
    [633, 122], [636, 234],
    [426, 237], [216, 233], [6, 236],
    [3, 121],
  ],
  { closed: true, roughness: 1.2, seed: 808 },
)

/** How far the closing loop stands off the button, each side. */
const LOOP_X = 14
const LOOP_Y = 10

/**
 * The last thing on the page is the headline's lasso — the same seed, the
 * same loop that went round "numbers" — closing round the button. Wide
 * pages get it as the tail of the final connector; below that there is no
 * connector, so the button carries its own, sized to the button rather
 * than guessed, because the loop has to close at every width.
 */
function LassoedCta() {
  const button = useRef<HTMLButtonElement>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)

  useLayoutEffect(() => {
    const el = button.current
    if (!el || typeof ResizeObserver !== 'function') return
    const read = () => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      setBox((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }))
    }
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const loop = useMemo(() => {
    if (!box) return null
    const w = box.w + LOOP_X * 2
    const h = box.h + LOOP_Y * 2
    return { w, h, paths: lasso(w / 2, h / 2, box.w / 2 + LOOP_X, box.h / 2 + LOOP_Y, { seed: 12 }) }
  }, [box])

  return (
    <span className="relative mt-8 inline-block">
      <button ref={button} className="cta" data-anchor="closing-cta" onClick={() => navigate('/signup')}>
        Start a board
      </button>
      {loop && (
        <Ink
          paths={loop.paths}
          width={loop.w}
          height={loop.h}
          className="absolute top-[-10px] right-[-14px] bottom-[-10px] left-[-14px] lg:hidden"
          strokeWidth={2}
          style={{ color: 'var(--landing-ink)' }}
          delay={700}
          duration={880}
        />
      )}
    </span>
  )
}

function Closing() {
  return (
    <section className="pan-col relative z-[1] mx-auto w-full max-w-[1220px] px-6 py-24 lg:py-32">
      <Reveal kind="settle" className="relative mx-auto max-w-[640px]">
        {/* The visitor draws inside the frame: the surface is the frame. */}
        <DrawSurface className="relative flex flex-col items-center px-6 py-16 text-center sm:px-14">
          <Ink
            paths={FRAME}
            width={640}
            height={240}
            className="absolute inset-0 h-full w-full text-[var(--color-ink-700)]"
            strokeWidth={2.2}
            delay={150}
            stagger={180}
            duration={620}
          />
          <span className="frame-tab" aria-hidden>
            new board
          </span>

          <h2 className="display text-[clamp(30px,4.4vw,46px)] text-[var(--color-ink-900)]">
            Open a board.
            <br />
            Draw the first thing.
          </h2>
          <p className="lede mt-5 max-w-[26rem] text-[15.5px] leading-[1.6] text-[var(--color-ink-500)]">
            It takes an email and about nine seconds. The starter board already has something on
            it, so there is nothing to stare at.
          </p>

          <LassoedCta />
        </DrawSurface>
      </Reveal>
    </section>
  )
}

/* -------------------------------- footer -------------------------------- */

function Footer() {
  return (
    <footer className="border-t border-[var(--color-line)] bg-[var(--color-surface)]">
      <div className="mx-auto flex w-full max-w-[1220px] flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-[17px] font-bold tracking-[-0.025em] text-[var(--color-ink-900)]">
            colab<span className="text-[var(--color-brand-text)]">.ai</span>
          </span>
          <p className="hand mt-1 text-[18px] leading-none text-[var(--color-ink-500)]">
            an infinite canvas that does arithmetic
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[var(--color-ink-500)]">
          {NAV.map((item) => (
            <a key={item.id} href={`#${item.id}`} className="transition hover:text-[var(--color-ink-900)]">
              {item.label}
            </a>
          ))}
          <button onClick={() => navigate('/login')} className="transition hover:text-[var(--color-ink-900)]">
            Sign in
          </button>
        </div>
      </div>
    </footer>
  )
}
