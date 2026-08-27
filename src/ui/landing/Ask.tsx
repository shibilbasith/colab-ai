/* ------------------------------------------------------------------ *
 * The command bar, and the promise underneath it.
 *
 * Every canvas product with an AI in it says roughly the same sentence,
 * so this section spends most of its room on the part that is actually
 * unusual: an operation carries a metric id and a period and never a
 * value, which is why nothing here can invent a figure.
 * ------------------------------------------------------------------ */

import { useEffect, useState } from 'react'
import { arrow, lasso } from '../../lib/sketch'
import { IconChart, IconChevronDown, IconSend, IconSparkle } from '../Icons'
import { Ink, Reveal } from './Ink'
import { Eyebrow, Kpi } from './parts'

const PROMPTS = [
  'Show a report of our monthly recurring revenue for Q1 2024',
  'Create a chart comparing Q1 and Q2',
  'Summarise the important insights from this canvas',
  'Create sticky notes from: pricing, onboarding, churn risk',
  'Organise these items into groups',
]

const HANDOFF = arrow([[8, 26], [70, 12], [138, 34]], { seed: 51, roughness: 1.1 })
const RING = lasso(84, 22, 78, 17, { seed: 606, roughness: 1.2 })

/**
 * Types a phrase out, holds it, takes it back. Someone who has asked for
 * less motion gets the first prompt, sitting still.
 */
function useTyping(phrases: string[]) {
  const [text, setText] = useState('')

  useEffect(() => {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setText(phrases[0])
      return
    }

    let phrase = 0
    let cut = 0
    let erasing = false
    let hold = 0
    let live = true

    const step = () => {
      if (!live) return
      let wait = 34

      if (hold > 0) {
        hold--
        wait = 42
      } else if (erasing) {
        cut -= 2
        wait = 16
        if (cut <= 0) {
          cut = 0
          erasing = false
          phrase = (phrase + 1) % phrases.length
        }
      } else {
        cut++
        if (cut >= phrases[phrase].length) {
          erasing = true
          hold = 46
        }
      }

      setText(phrases[phrase].slice(0, Math.max(0, cut)))
      timer = window.setTimeout(step, wait)
    }

    let timer = window.setTimeout(step, 700)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [phrases])

  return text
}

export function Ask() {
  const typed = useTyping(PROMPTS)

  return (
    <section id="ask" className="relative scroll-mt-24 overflow-hidden bg-[var(--color-surface)] py-24 lg:py-32">
      <div className="lattice lattice-fade absolute inset-0 opacity-70" />

      <div className="relative mx-auto w-full max-w-[1220px] px-6">
        <Reveal className="mx-auto max-w-[40rem] text-center">
          <Eyebrow className="text-center">press ⌘ /</Eyebrow>
          <h2 className="display mt-4 text-[clamp(32px,4.6vw,50px)] text-[var(--color-ink-900)]">
            Ask for it in a sentence.
          </h2>
          <p className="lede mx-auto mt-5 max-w-[34rem] text-[16.5px] leading-[1.65] text-[var(--color-ink-500)]">
            The bar sits at the bottom of the board and puts what it makes onto the canvas, next
            to whatever you were already looking at.
          </p>
        </Reveal>

        {/* ----------------------------- the replica ---------------------------- */}
        <Reveal delay={100} className="mx-auto mt-12 w-full max-w-[660px]">
          <div className="island flex items-center gap-2 p-1.5 shadow-[var(--shadow-lift)]">
            <span className="flex shrink-0 items-center gap-1.5 rounded-[9px] bg-[var(--color-shell)] px-2.5 py-2 text-[12px] font-semibold text-[var(--color-ink-700)]">
              <IconChart size={14} className="text-[var(--color-brand-500)]" />
              <span className="hidden sm:inline">Analytics</span>
              <IconChevronDown size={13} className="text-[var(--color-ink-400)]" />
            </span>

            <span className="min-w-0 flex-1 truncate px-1 text-left text-[13.5px] text-[var(--color-ink-900)]">
              {typed}
              <span className="caret ml-px" />
            </span>

            <span className="hidden shrink-0 rounded-full bg-[var(--color-shell)] px-2 py-0.5 text-[9.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase sm:block">
              Claude
            </span>
            <span className="ai-btn shrink-0" data-active="true">
              <IconSend size={15} />
            </span>
          </div>

          <p className="mt-3 text-center text-[12.5px] text-[var(--color-ink-400)]">
            With no API key the same sentences are handled by a real intent parser and labelled{' '}
            <b className="font-semibold text-[var(--color-ink-500)]">BUILT-IN</b>. With one, they go
            to Claude — and the key never leaves the server.
          </p>
        </Reveal>

        {/* ------------------------------ the pledge ---------------------------- */}
        <div className="mt-24 grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
          <Reveal>
            <h3 className="display text-[clamp(27px,3.5vw,40px)] leading-[1.14] text-[var(--color-ink-900)]">
              No engine can put a
              <br />
              <span className="relative inline-block">
                made-up number
                <Ink
                  paths={RING}
                  width={168}
                  height={44}
                  className="absolute -top-[15%] left-[-4%] h-[130%] w-[108%] text-[var(--color-brand-500)]"
                  strokeWidth={2.2}
                  delay={300}
                  duration={860}
                />
              </span>
              <br />
              on the canvas.
            </h3>

            <p className="lede mt-7 text-[16px] leading-[1.68] text-[var(--color-ink-500)]">
              Canvas operations carry a metric id and a period — never a value.{' '}
              <code className="rounded bg-[var(--color-shell)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--color-ink-700)]">
                "mrr"
              </code>{' '}
              and{' '}
              <code className="rounded bg-[var(--color-shell)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--color-ink-700)]">
                "Q1 2024"
              </code>
              , not <span className="line-through decoration-[1.5px]">"$63,480"</span>. The browser
              resolves those against the warehouse and works the figure out itself, so the card,
              the chart, the insight bullets and the reply in the thread always agree. A
              hallucinated revenue figure is structurally impossible here rather than merely
              unlikely.
            </p>
          </Reveal>

          {/* op in, arithmetic out */}
          <Reveal delay={110}>
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-center sm:gap-2">
              <div className="w-full max-w-[252px] rounded-2xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-4 font-mono text-[12.5px] leading-[1.7] text-[var(--color-ink-700)] shadow-[var(--shadow-card)]">
                <div className="mb-2 flex items-center gap-1.5 font-sans text-[10px] font-semibold tracking-[0.08em] text-[var(--color-ink-400)] uppercase">
                  <IconSparkle size={12} className="text-[var(--color-brand-500)]" />
                  what the model returns
                </div>
                {'{'}
                <br />
                &nbsp;&nbsp;op: <Str>create</Str>,
                <br />
                &nbsp;&nbsp;kind: <Str>kpi</Str>,
                <br />
                &nbsp;&nbsp;metric: <Str>mrr</Str>,
                <br />
                &nbsp;&nbsp;period: <Str>Q1 2024</Str>
                <br />
                {'}'}
                <span className="hand mt-3 block font-sans text-[17px] leading-none text-[var(--color-brand-500)]">
                  ↑ no figure anywhere in here
                </span>
              </div>

              <Ink
                paths={HANDOFF}
                width={148}
                height={48}
                className="h-[42px] w-[74px] shrink-0 rotate-90 text-[var(--color-ink-400)] sm:rotate-0"
                strokeWidth={2.2}
                delay={520}
                stagger={150}
              />

              <div className="shrink-0">
                <Kpi
                  label="Recurring revenue"
                  value="$63,480"
                  delta="+12.4%"
                  data={[38, 41, 39, 45, 44, 52, 49, 58, 63]}
                  width={202}
                />
                <p className="mt-2.5 text-center text-[11.5px] text-[var(--color-ink-400)]">
                  computed in your browser, from your data
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}

const Str = ({ children }: { children: string }) => (
  <span className="text-[var(--color-brand-600)]">"{children}"</span>
)
