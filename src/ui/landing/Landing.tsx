/* ------------------------------------------------------------------ *
 * The landing page.
 *
 * What a signed-out visitor gets at `/`. It is assembled from the same
 * tokens, islands and pen as the board, on the theory that the honest way
 * to sell a drawing tool is to draw the page with it.
 * ------------------------------------------------------------------ */

import { useEffect, useState } from 'react'
import { navigate } from '../../lib/router'
import { sketch } from '../../lib/sketch'
import type { Theme } from '../../lib/theme'
import { useStore } from '../../state/store'
import { IconMoon, IconSun, IconSystem } from '../Icons'
import { Ask } from './Ask'
import { Hero } from './Hero'
import { Ink, Reveal } from './Ink'
import { Pricing } from './Pricing'
import { Surface, Toolstrip } from './Surface'
import { Together } from './Together'
import { Toolkit } from './Toolkit'

const NAV = [
  { label: 'Canvas', href: '#surface' },
  { label: 'Toolkit', href: '#canvas' },
  { label: 'AI', href: '#ask' },
  { label: 'Together', href: '#together' },
  { label: 'Pricing', href: '#pricing' },
]

export function Landing() {
  return (
    <div id="top" className="min-h-full w-full overflow-x-hidden bg-[var(--color-shell)]">
      <Nav />
      <main>
        <Hero />
        <Toolstrip />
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

function Nav() {
  const [scrolled, setScrolled] = useState(false)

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
            colab<span className="text-[var(--color-brand-500)]">.ai</span>
          </span>
        </a>

        <ul className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <li key={item.href}>
              <a
                href={item.href}
                className="rounded-lg px-3 py-1.5 text-[13.5px] font-medium text-[var(--color-ink-500)] transition hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-600)]"
              >
                {item.label}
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
            className="rounded-xl bg-[var(--color-ink-900)] px-3.5 py-2 text-[13px] font-semibold text-[var(--color-on-ink)] transition hover:bg-[var(--color-brand-500)] hover:text-white"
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

function Closing() {
  return (
    <section className="relative mx-auto w-full max-w-[1220px] px-6 py-24 lg:py-32">
      <Reveal className="relative mx-auto flex max-w-[640px] flex-col items-center px-6 py-16 text-center sm:px-14">
        <Ink
          paths={FRAME}
          width={640}
          height={240}
          className="absolute inset-0 h-full w-full text-[var(--color-brand-500)]"
          strokeWidth={2.2}
          delay={150}
          stagger={180}
          duration={620}
        />

        <h2 className="display text-[clamp(30px,4.4vw,46px)] text-[var(--color-ink-900)]">
          Open a board.
          <br />
          Draw the first thing.
        </h2>
        <p className="lede mt-5 max-w-[26rem] text-[15.5px] leading-[1.6] text-[var(--color-ink-500)]">
          It takes an email and about nine seconds. The starter board already has something on
          it, so there is nothing to stare at.
        </p>

        <button className="cta mt-8" onClick={() => navigate('/signup')}>
          Start a board
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h13M13 6l6 6-6 6" />
          </svg>
        </button>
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
            colab<span className="text-[var(--color-brand-500)]">.ai</span>
          </span>
          <p className="hand mt-1 text-[18px] leading-none text-[var(--color-ink-400)]">
            an infinite canvas that does arithmetic
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[var(--color-ink-500)]">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className="transition hover:text-[var(--color-ink-900)]">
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
