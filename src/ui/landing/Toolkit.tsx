/* ------------------------------------------------------------------ *
 * What is actually in the box.
 *
 * A feature list is a bad way to describe a drawing tool, so each tile
 * here runs the thing it is claiming: the sloppiness tile redraws its
 * rectangle at each level, the ink tile tapers a real pressure stroke,
 * and the theme tile shows both themes at once.
 * ------------------------------------------------------------------ */

import { rect, ribbon, samples, sketch } from '../../lib/sketch'
import { Ink, Reveal, useInView } from './Ink'
import { Bars, Donut, Eyebrow, PAPERS, Spark, useCycle } from './parts'
import { Sticky } from './parts'

/* ------------------------------ sloppiness ------------------------------ */

const LEVELS = [
  { label: 'Clean', roughness: 0 },
  { label: 'Hand', roughness: 1 },
  { label: 'Loose', roughness: 2 },
]

/** The same shape at each setting, so the difference is the only variable. */
const SHAPES = LEVELS.map(({ roughness }, i) => [
  ...rect(4, 4, 132, 84, { roughness, seed: 140 + i * 7 }),
  ...sketch(
    [[26, 60], [46, 30], [68, 66], [92, 26], [116, 52]],
    { roughness, seed: 220 + i * 7, passes: 1 },
  ),
])

function Sloppiness() {
  const level = useCycle(3, 2200)
  const { ref, seen } = useInView<HTMLDivElement>()

  return (
    <article className="tile col-span-12 flex flex-col justify-between gap-6 p-7 lg:col-span-7">
      <div>
        <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--color-ink-900)]">
          A hand you can dial in
        </h3>
        <p className="mt-2 max-w-[30rem] text-[14px] leading-[1.6] text-[var(--color-ink-500)]">
          Every shape is drawn twice by a seeded pen, so a wobble is the same wobble on your
          screen, on your colleague's, and after an undo. Three settings, from ruler-clean to
          properly loose.
        </p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-6">
        <div ref={ref} className="relative h-[100px] w-[150px] shrink-0">
          {/* Keyed on the level so the pen visibly redraws the shape. */}
          <Ink
            key={level}
            paths={SHAPES[level]}
            width={140}
            height={92}
            className="h-full w-full text-[var(--color-ink-900)]"
            strokeWidth={2}
            stagger={70}
            duration={420}
            force={seen}
          />
        </div>

        <div className="seg-track shrink-0" style={{ gridAutoFlow: 'column' }}>
          {LEVELS.map((l, i) => (
            <span key={l.label} className="seg-tile px-4" data-active={i === level}>
              {l.label}
            </span>
          ))}
        </div>
      </div>
    </article>
  )
}

/* --------------------------------- paper -------------------------------- */

function Papers() {
  return (
    <article className="tile col-span-12 flex flex-col justify-between gap-6 p-7 lg:col-span-5">
      <div>
        <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--color-ink-900)]">
          Notes, at the speed of thinking
        </h3>
        <p className="mt-2 text-[14px] leading-[1.6] text-[var(--color-ink-500)]">
          Press <span className="kbd">9</span>, click, type. Seven papers, sans or handwritten,
          and the text scales with the note when you resize it.
        </p>
      </div>

      <div className="relative h-[112px]">
        {PAPERS.map((paper, i) => (
          <div
            key={paper}
            className="absolute bottom-0 transition-transform duration-300 hover:-translate-y-2"
            style={{ left: `${i * 12.4}%`, zIndex: i }}
          >
            <Sticky paper={paper} rotate={-7 + i * 2.4} size={92} style={{ minHeight: 92 }}>
              {''}
            </Sticky>
          </div>
        ))}
      </div>
    </article>
  )
}

/* ------------------------------ pressure ink ---------------------------- */

/** A signature-ish flourish, sampled densely enough for the taper to read. */
const FLOURISH = ribbon(
  samples(80, (t) => [
    16 + t * 210,
    60 - Math.sin(t * Math.PI * 2.1) * 30 - t * 6 + Math.sin(t * 13) * 1.6,
  ]),
  13,
  { seed: 17 },
)

function PressureInk() {
  const { ref, seen } = useInView<HTMLDivElement>()

  return (
    <article className="tile col-span-12 flex flex-col justify-between gap-6 p-7 sm:col-span-6 lg:col-span-4">
      <div>
        <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--color-ink-900)]">
          Ink that tapers
        </h3>
        <p className="mt-2 text-[14px] leading-[1.6] text-[var(--color-ink-500)]">
          The pen is thin where it lands and thin where it lifts, so a stroke reads as a stroke
          and not as a pipe.
        </p>
      </div>

      {/* The observer watches the wrapper, never the clipped element: a wipe
          that starts at zero width never intersects anything, so an observer
          on it would wait for a reveal that only the observer could start. */}
      <div ref={ref}>
        <div className="wipe" data-shown={seen}>
          <svg viewBox="0 0 244 92" className="h-[86px] w-full" aria-hidden>
            <path d={FLOURISH} fill="var(--color-brand-500)" />
          </svg>
        </div>
      </div>
    </article>
  )
}

/* -------------------------------- charts -------------------------------- */

const CHART_KINDS = ['Gauge', 'Donut', 'Bar', 'Grouped', 'Line', 'Area']

function Charts() {
  return (
    <article className="tile col-span-12 flex flex-col justify-between gap-6 p-7 sm:col-span-6 lg:col-span-4">
      <div>
        <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--color-ink-900)]">
          Six charts, one object model
        </h3>
        <p className="mt-2 text-[14px] leading-[1.6] text-[var(--color-ink-500)]">
          KPI cards, revenue summaries, tables and insight cards too — every one of them a thing
          on the canvas you can move, group and point an arrow at.
        </p>
      </div>

      <div>
        <div className="flex items-end gap-4">
          <Donut slices={[46, 30, 24]} size={70} />
          <Bars groups={[[30, 38], [42, 36], [28, 47]]} width={104} height={62} />
          <Spark data={[20, 26, 23, 33, 30, 41, 38, 47]} width={70} height={54} color="#10B981" />
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {CHART_KINDS.map((kind) => (
            <span
              key={kind}
              className="rounded-full border border-[var(--color-line)] px-2 py-1 text-[10.5px] font-medium text-[var(--color-ink-500)]"
            >
              {kind}
            </span>
          ))}
        </div>
      </div>
    </article>
  )
}

/* -------------------------------- themes -------------------------------- */

/**
 * Both themes at once. The palettes are written out rather than taken from
 * the tokens, because the whole point of the tile is showing the one you are
 * not currently in.
 */
const SIDES = [
  { name: 'Light', bg: '#f4f4f6', card: '#ffffff', line: '#e8e9ee', ink: '#14161a', dim: '#6b7280' },
  { name: 'Dark', bg: '#111317', card: '#1b1d23', line: '#2b2f38', ink: '#eceef4', dim: '#99a1b1' },
]

function Themes() {
  return (
    <article className="tile col-span-12 flex flex-col justify-between gap-6 p-7 sm:col-span-12 lg:col-span-4">
      <div>
        <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--color-ink-900)]">
          Light, dark, and no argument
        </h3>
        <p className="mt-2 text-[14px] leading-[1.6] text-[var(--color-ink-500)]">
          The board stores one canonical colour and no theme at all. You can work in the dark
          while a colleague works in the light and you are both looking at the same stroke.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {SIDES.map((side) => (
          <div
            key={side.name}
            className="overflow-hidden rounded-xl border p-3"
            style={{ background: side.bg, borderColor: side.line }}
          >
            <div className="rounded-lg border p-2.5" style={{ background: side.card, borderColor: side.line }}>
              <div className="text-[9.5px] font-medium" style={{ color: side.dim }}>
                MRR
              </div>
              <div className="tnum mt-0.5 text-[15px] leading-none font-semibold" style={{ color: side.ink }}>
                $63,480
              </div>
              <svg viewBox="0 0 60 16" className="mt-1.5 h-3 w-full">
                <path
                  d="M0 12 L12 9 L24 11 L36 5 L48 7 L60 2"
                  fill="none"
                  stroke="#6366F1"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px]" style={{ color: side.dim }}>
              {side.name}
              <span
                className="rounded px-1 py-px text-[9px] font-semibold"
                style={{ border: `1px solid ${side.line}`, color: side.dim }}
              >
                ⌥⇧D
              </span>
            </div>
          </div>
        ))}
      </div>
    </article>
  )
}

/* -------------------------------- section ------------------------------- */

export function Toolkit() {
  return (
    <section id="canvas" className="relative mx-auto w-full max-w-[1220px] scroll-mt-24 px-6 pb-24 lg:pb-36">
      <Reveal className="max-w-[38rem]">
        <Eyebrow>the box, opened</Eyebrow>
        <h2 className="display mt-4 text-[clamp(32px,4.6vw,50px)] text-[var(--color-ink-900)]">
          Built like a drawing tool, not a form.
        </h2>
      </Reveal>

      <div className="mt-12 grid grid-cols-12 gap-4">
        <Sloppiness />
        <Papers />
        <PressureInk />
        <Charts />
        <Themes />
      </div>
    </section>
  )
}
