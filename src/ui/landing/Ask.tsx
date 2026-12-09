/* ------------------------------------------------------------------ *
 * The command bar, on a board, and the promise underneath it.
 *
 * Every canvas product with an AI in it says roughly the same sentence.
 * What is unusual here is where the sentence goes: the bar is docked at
 * the bottom of a board, and each request, once typed, puts the thing it
 * asked for on the canvas above it — a KPI, a chart, an insight card,
 * three stickies, then a frame drawn round the three. The bar is inert
 * on purpose; a picture that half-works is worse than one that does not.
 *
 * The other half of the section is the part no competitor can copy by
 * rewording it: an operation carries a metric id and a period and never
 * a value, which is why nothing here can invent a figure.
 * ------------------------------------------------------------------ */

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { arrow, lasso, rect } from '../../lib/sketch'
import { IconChart, IconChevronDown, IconSend, IconSparkle } from '../Icons'
import { REDUCE } from './clock'
import { Ink, Reveal } from './Ink'
import { Bars, Board, Eyebrow, Kpi, Sticky } from './parts'

const PROMPTS = [
  'Show a report of our monthly recurring revenue for Q1 2024',
  'Create a chart comparing Q1 and Q2',
  'Summarise the important insights from this canvas',
  'Create sticky notes from: pricing, onboarding, churn risk',
  'Organise these items into groups',
]

/** The prompt whose result is the three stickies, and the one that frames them. */
const NOTES = 3
const GROUP = 4

/* The stickies are the hero's mind-map nouns: the page is one board. */
const STICKIES: { text: string; paper: string; rotate: number }[] = [
  { text: 'pricing', paper: '#FEF3C7', rotate: -3 },
  { text: 'onboarding', paper: '#DBEAFE', rotate: 2 },
  { text: 'churn risk', paper: '#DCFCE7', rotate: -1 },
]

/* Nothing in the insight card is a number the page does not already show:
   the KPI above it and the Surface donut. */
const INSIGHTS = [
  'Recurring revenue is $63,480, up 12.4% on the quarter',
  'Most of the rise landed in March',
  'Enterprise accounts carry just over half of it',
]

/** How far the group frame stands off the stickies' union box, each side. */
const FRAME_PAD = 18

/* The stickies sit in a row of known size, so the frame round them is a
   literal rather than a measurement. Sketched at the wide size and
   stretched to the box at every width; the stroke does not scale. */
const NOTE_WIDE = 108
const NOTE_NARROW = 88
const NOTE_GAP = 12
const FRAME_W = NOTE_WIDE * 3 + NOTE_GAP * 2 + FRAME_PAD * 2
const FRAME_H = Math.round(NOTE_WIDE * 0.78) + FRAME_PAD * 2
const GROUP_FRAME = rect(2, 2, FRAME_W - 4, FRAME_H - 4, { seed: 707, roughness: 1.2 })

const HANDOFF = arrow([[8, 26], [70, 12], [138, 34]], { seed: 51, roughness: 1.1 })
const RING = lasso(84, 22, 78, 17, { seed: 606, roughness: 1.2 })

/* ------------------------------- typing ------------------------------- */

type Phase = 'typing' | 'hold' | 'erasing'

interface Typing {
  text: string
  phase: Phase
  index: number
}

/**
 * Types a phrase out, holds it, takes it back. The phase is what the board
 * listens to: a result is placed the frame the phrase is complete and
 * withdrawn the frame the erasing starts. Someone who has asked for less
 * motion gets the first prompt, held, and its result at rest.
 */
function useTyping(phrases: string[]): Typing {
  const [state, setState] = useState<Typing>(() =>
    REDUCE ? { text: phrases[0], phase: 'hold', index: 0 } : { text: '', phase: 'typing', index: 0 },
  )

  useEffect(() => {
    if (REDUCE) return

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

      const text = phrases[phrase].slice(0, Math.max(0, cut))
      const phase: Phase = hold > 0 ? 'hold' : erasing ? 'erasing' : 'typing'
      // The hold is forty-odd ticks of nothing changing; only a change renders.
      setState((prev) =>
        prev.text === text && prev.phase === phase && prev.index === phrase
          ? prev
          : { text, phase, index: phrase },
      )
      timer = window.setTimeout(step, wait)
    }

    let timer = window.setTimeout(step, 700)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [phrases])

  return state
}

/** True at `sm` and up; the results are sized by it. Read synchronously so a narrow first paint is already narrow. */
function useWide(): boolean {
  const [wide, setWide] = useState(() =>
    typeof matchMedia === 'function' ? matchMedia('(min-width: 640px)').matches : true,
  )
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const query = matchMedia('(min-width: 640px)')
    const update = () => setWide(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return wide
}

/* ------------------------------- results ------------------------------- */

/**
 * One thing the bar has put on the board. Placed like a block; withdrawn
 * as a fade. The fade lives on its own wrapper because the placing is a
 * filled animation, and a filled animation cannot be transitioned away.
 */
function Result({
  withdrawn,
  className = '',
  children,
}: {
  withdrawn: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={`absolute left-1/2 -translate-x-1/2 transition-opacity duration-[160ms] ease-out ${
        withdrawn ? 'opacity-0' : ''
      } ${className}`}
    >
      {children}
    </div>
  )
}

/** A result that is a block: no rotation, a hair of overshoot as it lands. */
function Placed({ children }: { children: ReactNode }) {
  return (
    <div className="place" data-shown="true">
      {children}
    </div>
  )
}

function Results({ typing, wide }: { typing: Typing; wide: boolean }) {
  const { phase, index } = typing
  const held = phase === 'hold'
  const erasing = phase === 'erasing'
  const slot = 'top-[24px] sm:top-[40px]'
  // The group's tab hangs 24px above a frame that stands 18px off the
  // notes, so the notes sit lower than a block would.
  const groupSlot = 'top-[48px] sm:top-[66px]'

  // A block is on the board from the moment its prompt is complete until
  // its prompt has gone; the fade happens while the prompt is erased.
  const block = (i: number) => index === i && (held || erasing)

  // The stickies stay for the next prompt, which is about them.
  const notes = (index === NOTES && (held || erasing)) || index === GROUP
  const framed = index === GROUP && held
  const noteSize = wide ? NOTE_WIDE : NOTE_NARROW
  const noteGap = wide ? NOTE_GAP : 10

  return (
    <>
      {block(0) && (
        <Result key="kpi" withdrawn={erasing} className={slot}>
          <Placed>
            <Kpi
              label="Recurring revenue"
              value="$63,480"
              delta="+12.4%"
              data={[38, 41, 39, 45, 44, 52, 49, 58, 63]}
              width={202}
            />
          </Placed>
        </Result>
      )}

      {block(1) && (
        <Result key="bars" withdrawn={erasing} className={slot}>
          <Placed>
            <div className="block-card p-4">
              <div className="mb-2 text-[11.5px] leading-none font-medium text-[var(--color-ink-500)]">
                Q1 vs Q2
              </div>
              <Bars groups={[[34, 41], [39, 47], [44, 58]]} width={168} height={72} />
            </div>
          </Placed>
        </Result>
      )}

      {block(2) && (
        <Result key="insight" withdrawn={erasing} className={slot}>
          <Placed>
            <div className="block-card w-[280px] p-4">
              <div className="text-[11.5px] leading-none font-medium text-[var(--color-ink-500)]">
                Insights
              </div>
              <ul className="mt-2.5 flex flex-col gap-1.5 text-[13px] leading-[1.4] text-[var(--color-ink-700)]">
                {INSIGHTS.map((line) => (
                  <li key={line} className="flex gap-2">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--color-brand-600)]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Placed>
        </Result>
      )}

      {notes && (
        <Result key="group" withdrawn={index === GROUP && erasing} className={groupSlot}>
          <div className="relative">
            <div className="flex items-start" style={{ gap: noteGap }}>
              {STICKIES.map((note, i) => (
                <Sticky
                  key={note.text}
                  paper={note.paper}
                  rotate={note.rotate}
                  size={noteSize}
                  settleDelay={i * 80}
                >
                  {note.text}
                </Sticky>
              ))}
            </div>

            {framed && (
              <div className="absolute" style={{ inset: -FRAME_PAD }}>
                <Ink
                  paths={GROUP_FRAME}
                  width={FRAME_W}
                  height={FRAME_H}
                  className="absolute inset-0 text-[var(--color-ink-700)]"
                  strokeWidth={2}
                  duration={520}
                  force
                />
                {/* The tab lands as the frame closes, the way the Frame tool names what it drew. */}
                <span
                  className="frame-tab place"
                  data-shown="true"
                  style={{ '--place-delay': '420ms' } as CSSProperties}
                >
                  grouped
                </span>
              </div>
            )}
          </div>
        </Result>
      )}
    </>
  )
}

/* -------------------------------- the bar ------------------------------ */

/** The product's bar, docked where the product docks it. Inert. */
function Bar({ text }: { text: string }) {
  return (
    <div className="island absolute bottom-[14px] left-1/2 flex w-[min(660px,calc(100%-28px))] -translate-x-1/2 items-center gap-2 p-1.5">
      <span className="flex shrink-0 items-center gap-1.5 rounded-[9px] bg-[var(--color-shell)] px-2.5 py-2 text-[12px] font-semibold text-[var(--color-ink-700)]">
        <IconChart size={14} className="text-[var(--color-brand-text)]" />
        <span className="hidden sm:inline">Analytics</span>
        <IconChevronDown size={13} className="text-[var(--color-ink-400)]" />
      </span>

      <span className="min-w-0 flex-1 truncate px-1 text-left text-[13.5px] text-[var(--color-ink-900)]">
        {text}
        <span className="caret ml-px" />
      </span>

      <span className="hidden shrink-0 rounded-full bg-[var(--color-shell)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-ink-500)] sm:block">
        Claude
      </span>
      <span className="ai-btn shrink-0" data-active="true">
        <IconSend size={15} />
      </span>
    </div>
  )
}

/* ------------------------------- the section ---------------------------- */

export function Ask() {
  const typing = useTyping(PROMPTS)
  const wide = useWide()

  return (
    <section id="ask" className="relative z-[1] scroll-mt-24 py-24 lg:py-32">
      <div className="pan-col relative mx-auto w-full max-w-[1220px] px-6">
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

        {/* ------------------------------ the board ----------------------------- */}
        <Reveal kind="settle" delay={100}>
          <Board
            tab="AI"
            anchor="ai-board"
            className="mx-auto mt-12 h-[320px] w-full max-w-[760px] touch-pan-y sm:h-[400px]"
          >
            <p className="sr-only">
              A command bar docked at the bottom of a board; as each request is typed, the thing
              it asked for — a KPI card, a chart, an insight card, three sticky notes, then a
              frame around them — is placed on the board above it.
            </p>
            {/* The pan layer is auto-height; the stage repeats the window's height less its border. */}
            <div aria-hidden className="relative h-[318px] sm:h-[398px]">
              <Results typing={typing} wide={wide} />
              <Bar text={typing.text} />
            </div>
          </Board>
        </Reveal>

        <Reveal delay={160} className="mx-auto max-w-[660px]">
          <p className="mt-4 text-center text-[12.5px] text-[var(--color-ink-500)]">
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
                  className="absolute -top-[15%] left-[-4%] h-[130%] w-[108%] text-[var(--color-brand-text)]"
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
              {/* Code is a block, so the card keeps its block chrome. */}
              <div className="w-full max-w-[252px] rounded-2xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-4 font-mono text-[12.5px] leading-[1.7] text-[var(--color-ink-700)] shadow-[var(--shadow-card)]">
                <div className="mb-2 flex items-center gap-1.5 font-sans text-[11px] leading-none font-medium text-[var(--color-ink-500)]">
                  <IconSparkle size={12} className="text-[var(--color-brand-text)]" />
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
                <span className="hand mt-3 block font-sans text-[17px] leading-none text-[var(--color-brand-text)]">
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
                <p className="mt-2.5 text-center text-[11.5px] text-[var(--color-ink-500)]">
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
  <span className="text-[var(--color-brand-text)]">"{children}"</span>
)
