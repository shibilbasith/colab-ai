/* ------------------------------------------------------------------ *
 * What is actually in the box.
 *
 * A feature list is a bad way to describe a drawing tool, so this is a
 * Frame — the product's own dashed, tabbed grouping — around five cards
 * that each run the thing they claim: the sloppiness card redraws its
 * shape at whichever level the visitor presses, the paper card arrives as
 * one pad and deals itself out, the ink card tapers a real pressure
 * stroke, the playground hands over six notes to push around, and the
 * theme card runs the board's own MRR chart in both palettes at once,
 * behind a seam the visitor drags across it.
 *
 * The cards are blocks, so they sit flat and never lift when approached;
 * the only things here that move under a hand are the papers.
 * ------------------------------------------------------------------ */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Chart, ChartTheme } from '../../charts/Chart'
import { labels as monthLabels, series as monthSeries } from '../../data/business'
import { arrow, ellipse, rect, ribbon, samples, sketch, type Pt } from '../../lib/sketch'
import { COARSE, REDUCE } from './clock'
import { Ink, Reveal, useInView } from './Ink'
import { Draggable, Eyebrow, Frame, PAPERS, Sticky, useCycle } from './parts'

/* --------------------------------- tile --------------------------------- */

/** A card in the frame: `.kit`, placed with the grid's stagger. */
function Tile({
  span,
  delay,
  onClick,
  children,
}: {
  span: string
  delay: number
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <Reveal delay={delay} className={span}>
      <article className="kit flex h-full flex-col justify-between gap-6 p-7" onClick={onClick}>
        {children}
      </article>
    </Reveal>
  )
}

function TileHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--color-ink-900)]">{title}</h3>
      <p className="mt-2 max-w-[30rem] text-[14px] leading-[1.6] text-[var(--color-ink-500)]">{children}</p>
    </div>
  )
}

/* ------------------------------ sloppiness ------------------------------ */

const LEVELS = [
  { label: 'Clean', roughness: 0 },
  { label: 'Hand', roughness: 1 },
  { label: 'Loose', roughness: 2 },
]

/**
 * A little diagram — a chart card, an arrow, a node — so the setting is
 * seen on straight edges, a curve and a connector at once. Seeds are fixed
 * per level: coming back to a setting redraws the very same wobble.
 */
const STAGE = { w: 300, h: 124 }
function diagram(roughness: number, seed: number) {
  return [
    ...rect(6, 18, 124, 88, { roughness, seed }),
    ...sketch([[26, 82], [46, 50], [68, 78], [92, 40], [112, 62]], { roughness, seed: seed + 80, passes: 1 }),
    ...arrow([[142, 62], [188, 62]], { roughness, seed: seed + 160 }),
    ...ellipse(246, 62, 46, 40, { roughness, seed: seed + 240, passes: 2 }),
  ]
}
const SHAPES = LEVELS.map(({ roughness }, i) => diagram(roughness, 140 + i * 7))
/** The ruler version, laid faintly under the others so the wander has something to wander from. */
const GUIDE = diagram(0, 140)

/** A short stroke at each setting, for the control itself. */
const SWATCHES = LEVELS.map(({ roughness }, i) =>
  sketch([[3, 10], [15, 4], [27, 11], [37, 5]], { roughness: roughness * 1.6, seed: 60 + i * 13 }),
)

/** How long a chosen level is left alone before the demo resumes. */
const HOLD_MS = 8000

function Sloppiness() {
  const [paused, setPaused] = useState(false)
  // The cycle cannot be set from outside, so a choice is stored as an
  // offset from it: when the hold ends the demo carries on from the level
  // the visitor picked instead of jumping back to where it was.
  const [offset, setOffset] = useState(0)
  const cycled = useCycle(3, 2200, paused)
  const level = (cycled + offset) % 3
  const { ref, seen } = useInView<HTMLDivElement>()
  const hold = useRef(0)

  useEffect(() => () => window.clearTimeout(hold.current), [])

  const pick = (i: number) => {
    setOffset((i - cycled + 3) % 3)
    setPaused(true)
    window.clearTimeout(hold.current)
    hold.current = window.setTimeout(() => setPaused(false), HOLD_MS)
  }

  return (
    <Tile span="col-span-12 lg:col-span-7" delay={0}>
      <TileHead title="A hand you can dial in">
        Every shape is drawn twice by a seeded pen, so a wobble is the same wobble on your screen,
        on your colleague's, and after an undo. Three settings, from ruler-clean to properly
        loose.
      </TileHead>

      {/* A patch of board: the diagram on the left, the style panel's own
          control on the right, stacked when the card is narrow. */}
      <div className="relative flex flex-col items-stretch gap-4 overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
        <div className="lattice absolute inset-0" aria-hidden />

        <div ref={ref} className="relative min-w-0 flex-1" aria-hidden>
          <div className="relative mx-auto aspect-[300/124] w-full max-w-[360px]">
            <Ink
              paths={GUIDE}
              width={STAGE.w}
              height={STAGE.h}
              mode="static"
              className="absolute inset-0 h-full w-full text-[var(--color-line-strong)] transition-opacity duration-300"
              style={{ opacity: level === 0 ? 0 : 1 }}
              strokeWidth={1}
            />
            {/* Keyed on the level so the pen visibly redraws the diagram. */}
            <Ink
              key={level}
              paths={SHAPES[level]}
              width={STAGE.w}
              height={STAGE.h}
              className="absolute inset-0 h-full w-full text-[var(--color-ink-900)]"
              strokeWidth={2}
              stagger={45}
              duration={360}
              force={seen}
            />
          </div>
        </div>

        <div className="island island-solid relative shrink-0 self-center p-2.5">
          <div className="mb-2 px-0.5 text-[11px] font-medium text-[var(--color-ink-500)]">Sloppiness</div>
          <div className="seg-track" role="group" aria-label="Sloppiness" style={{ gridAutoFlow: 'column' }}>
            {LEVELS.map((l, i) => (
              <button
                key={l.label}
                type="button"
                className="seg-tile w-[62px] cursor-pointer text-[11.5px]"
                aria-pressed={i === level}
                data-active={i === level}
                onClick={() => pick(i)}
              >
                <Ink
                  paths={SWATCHES[i]}
                  width={40}
                  height={15}
                  mode="static"
                  className="h-[15px] w-[40px] text-[var(--color-ink-900)]"
                  strokeWidth={1.6}
                />
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Tile>
  )
}

/* --------------------------------- paper -------------------------------- */

/** A tap restacks the pad; it deals again once every sheet is home. */
const RESTACK_MS = 800

function Papers() {
  const { ref, seen } = useInView<HTMLDivElement>()
  const [held, setHeld] = useState(false)
  const timer = useRef(0)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  // A finger cannot hover a sheet up, so the whole card answers a tap
  // with the one thing the pad can do: gather itself and deal again.
  const restack =
    COARSE && !REDUCE
      ? () => {
          setHeld(true)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => setHeld(false), RESTACK_MS)
        }
      : undefined

  // A reader who asked for no motion gets the dealt pad before paint.
  const dealt = (seen || REDUCE) && !held

  return (
    <Tile span="col-span-12 lg:col-span-5" delay={60} onClick={restack}>
      <TileHead title="Notes, at the speed of thinking">
        Press <span className="kbd">9</span>, click, type. Seven papers, sans or handwritten, and
        the text scales with the note when you resize it.
      </TileHead>

      {/* Each sheet is the positioned element itself: the pad's deal-out
          rules and the hover rise both land on the `.paper` box, so there
          is no wrapper for the stacked state to disagree with. */}
      <div ref={ref} className="stack relative h-[112px]" data-dealt={String(dealt)} aria-hidden>
        {PAPERS.map((paper, i) => (
          <Sticky
            key={paper}
            paper={paper}
            rotate={-7 + i * 2.4}
            size={92}
            settle={false}
            style={{ minHeight: 92, zIndex: i, '--i': i } as CSSProperties}
          >
            {''}
          </Sticky>
        ))}
      </div>
    </Tile>
  )
}

/* ------------------------------ pressure ink ---------------------------- */

/**
 * A signature-ish flourish: a swoop, one open loop, and a flick off to the
 * right, the way a name is underlined. Placed by hand and passed through a
 * Catmull-Rom spline, sampled densely enough for the taper to read on the
 * turn as well as at both ends.
 */
/** Cropped to the ink, with room for the pipe's round caps. */
const VIEW = '6 20 250 80'
const KNOTS: Pt[] = [
  [16, 80], [52, 46], [92, 66], [128, 90], [162, 64], [150, 30], [120, 44],
  [136, 80], [182, 88], [220, 58], [246, 36],
]
const CURSIVE = samples(180, (t) => {
  const f = t * (KNOTS.length - 1)
  const i = Math.min(KNOTS.length - 2, Math.floor(f))
  const u = f - i
  const [p0, p1, p2, p3] = [KNOTS[Math.max(0, i - 1)], KNOTS[i], KNOTS[i + 1], KNOTS[Math.min(KNOTS.length - 1, i + 2)]]
  const at = (k: 0 | 1) =>
    0.5 *
    (2 * p1[k] +
      (p2[k] - p0[k]) * u +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u +
      (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u)
  return [at(0), at(1)]
})
const FLOURISH = ribbon(CURSIVE, 13, { seed: 17 })
/** The same line at one width all the way along: the pipe the copy means. */
const PIPE = CURSIVE.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')

/** How long a tap on a coarse pointer is allowed to hold the pipe open. */
const PEEK_MS = 1400

function PressureInk() {
  const { ref, seen } = useInView<HTMLDivElement>()
  const [held, setHeld] = useState(false)
  const timer = useRef(0)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  // Holding the patch fills the taper back out, so the sentence above can be
  // checked rather than taken: what is left under the hand is the pipe the
  // copy says this is not. A finger cannot hold and still see the card, so a
  // tap buys a timed peek instead — the same bargain the paper card makes.
  const press = REDUCE
    ? undefined
    : () => {
        setHeld(true)
        window.clearTimeout(timer.current)
        if (COARSE) timer.current = window.setTimeout(() => setHeld(false), PEEK_MS)
      }
  const release = REDUCE || COARSE ? undefined : () => setHeld(false)

  return (
    <Tile span="col-span-12 sm:col-span-6 lg:col-span-4" delay={120}>
      <TileHead title="Ink that tapers">
        The pen is thin where it lands and thin where it lifts, so a stroke reads as a stroke and
        not as a pipe.
        {!REDUCE && <span className="text-[var(--color-ink-400)]"> — {COARSE ? 'tap' : 'hold'} it</span>}
      </TileHead>

      {/* A patch of board. The pipe is laid down first as a pale envelope,
          then the pressure stroke wipes over it: through the middle the two
          agree, and at both ends the ink pulls in and leaves the pipe showing.

          The observer watches the wrapper, never the clipped element: a wipe
          that starts at zero width never intersects anything, so an observer
          on it would wait for a reveal that only the observer could start. */}
      <div
        ref={ref}
        className="relative flex min-h-[200px] flex-1 items-center overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] px-4 py-6"
        style={{ cursor: press ? 'pointer' : undefined }}
        onPointerDown={press}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        aria-hidden
      >
        <div className="lattice absolute inset-0" />
        <div className="relative mx-auto w-full max-w-[320px]">
          <svg
            viewBox={VIEW}
            className="block w-full transition-opacity duration-500"
            style={{ opacity: seen ? 1 : 0 }}
          >
            <path
              d={PIPE}
              fill="none"
              stroke="var(--color-line-strong)"
              strokeWidth={13}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div
            className="wipe absolute inset-0"
            data-shown={seen}
            style={{ transitionDelay: seen ? '350ms' : undefined }}
          >
            <svg viewBox={VIEW} className="block w-full">
              {/* The held state is the same line at one width, in the same
                  ink, and it sits *under* the taper: the stroke on top stays
                  fully opaque throughout, so only the two ends change and the
                  middle never washes out through a crossfade. It fills faster
                  than it drains — a nib floods, and then it lifts. */}
              <path
                d={PIPE}
                fill="none"
                stroke="var(--color-brand-500)"
                strokeWidth={13}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  opacity: held ? 1 : 0,
                  transition: `opacity ${held ? 220 : 420}ms cubic-bezier(0.4, 0.06, 0.2, 1)`,
                }}
              />
              <path d={FLOURISH} fill="var(--color-brand-500)" />
            </svg>
          </div>
        </div>
      </div>
    </Tile>
  )
}

/* ------------------------------ playground ------------------------------ */

/** The notes on the little board: where each starts, and at what angle. */
const NOTES = [
  { text: 'why?', paper: PAPERS[0], left: '4%', top: '6%', rotate: -5 },
  { text: 'ship it', paper: PAPERS[2], left: '36%', top: '3%', rotate: 3.5 },
  { text: 'Q2', paper: PAPERS[3], left: '68%', top: '9%', rotate: -2 },
  { text: 'later', paper: PAPERS[1], left: '10%', top: '56%', rotate: 4 },
  { text: 'idea', paper: PAPERS[4], left: '42%', top: '49%', rotate: -6 },
  { text: 'yes!', paper: PAPERS[5], left: '70%', top: '59%', rotate: 2.5 },
]

function Playground() {
  const board = useRef<HTMLDivElement>(null)
  // Stacking order, bottom first: whatever was picked up last sits on top,
  // the way it would on the canvas.
  const [order, setOrder] = useState(() => NOTES.map((_, i) => i))
  const raise = (i: number) => setOrder((o) => (o[o.length - 1] === i ? o : [...o.filter((n) => n !== i), i]))

  return (
    <Tile span="col-span-12 sm:col-span-6 lg:col-span-4" delay={180}>
      <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--color-ink-900)]">
        A board you can play with
      </h3>

      <div
        ref={board}
        className="relative min-h-[240px] flex-1 overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)]"
      >
        <div className="lattice absolute inset-0" aria-hidden />
        {NOTES.map((note, i) => (
          <div
            key={note.text}
            className="absolute"
            style={{ left: note.left, top: note.top, zIndex: order.indexOf(i) + 1 }}
            onPointerDownCapture={() => raise(i)}
          >
            <Draggable material="paper" bounds={board} baseRotate={note.rotate} seed={300 + i * 11}>
              <Sticky paper={note.paper} rotate={note.rotate} size={88} settle={false}>
                {note.text}
              </Sticky>
            </Draggable>
          </div>
        ))}
      </div>
    </Tile>
  )
}

/* -------------------------------- themes -------------------------------- */

/**
 * Both themes at once. The values are written out rather than read from the
 * running tokens because half of this tile has to be the theme the reader is
 * *not* in — but they are the product's real numbers, copied from
 * `--color-shell`/`--color-line` and `CHART_TOKENS`, so the dark half is the
 * app's dark and not an impression of one.
 */
const SIDES = [
  {
    theme: 'light' as const,
    shell: '#faf9f5',
    card: '#ffffff',
    line: '#ecebe3',
    ink: '#191714',
  },
  {
    theme: 'dark' as const,
    shell: '#131210',
    card: '#211f1b',
    line: '#322f29',
    ink: '#f2f0ea',
  },
]

/** The playground's own MRR chart: same warehouse, same twelve months. */
const MRR_LABELS = monthLabels(12)
const MRR_SERIES = [{ name: 'Monthly recurring revenue', data: monthSeries('mrr', 12) }]
/** `p-3` on the tile plus `p-2.5` on the card, doubled. */
const CHART_INSET = 44
/**
 * Below `lg` this card takes the full twelve columns, and a chart held at one
 * height across that range ends up drawn flat. The plot keeps its proportion
 * instead, within bounds the card can actually hold.
 */
const chartHeight = (inner: number) => Math.min(300, Math.max(172, Math.round(inner * 0.46)))

/** The tile is fluid and a chart is not, so the box reports its own width. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (typeof ResizeObserver !== 'function') {
      setW(node.clientWidth)
      return
    }
    const observer = new ResizeObserver(([entry]) => setW(Math.round(entry.contentRect.width)))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return { ref, w }
}

/**
 * The playground's MRR chart, painted in one palette. Rendered twice at the
 * same size off the same seed, so the two drawings are the same drawing and
 * the seam can fall anywhere across them without the line stepping.
 *
 * Nothing here is a mock-up of a chart: it is the chart block's own
 * component, on the demo warehouse's own numbers, in the app's own hand.
 */
function ThemeSide({ side, width, height }: { side: (typeof SIDES)[number]; width: number; height: number }) {
  return (
    <div className="p-3">
      <div className="rounded-lg border p-2.5" style={{ background: side.card, borderColor: side.line }}>
        <div className="hand truncate text-[15px] leading-none font-semibold" style={{ color: side.ink }}>
          Monthly recurring revenue
        </div>
        {/* The palette is pushed in from here rather than read off the
            reader's own theme — the whole tile is the theme you are not in. */}
        <ChartTheme value={side.theme}>
          <Chart
            kind="area"
            labels={MRR_LABELS}
            series={MRR_SERIES}
            width={width}
            height={height}
            accent="#6366F1"
            interactive={false}
            seed={11}
            animate={!REDUCE}
          />
        </ChartTheme>
      </div>
    </div>
  )
}

function Themes() {
  const { ref: seenRef, seen } = useInView<HTMLDivElement>()
  const { ref: boxRef, w } = useWidth<HTMLDivElement>()
  const [seam, setSeam] = useState(50)
  const [hot, setHot] = useState(false)
  const dragging = useRef(false)
  const inner = w - CHART_INSET
  const ready = inner > 0 && seen

  // The seam is the reader's to put where they like. Dragging it is the only
  // way to see that the indigo is not two indigos: the paper, the grid and
  // the lettering all change hands under the pointer while the line does not
  // move and does not change colour. It stays where it is dropped — a
  // comparison you have to hold in place is a comparison you cannot read.
  const at = (e: { clientX: number }) => {
    const box = boxRef.current?.getBoundingClientRect()
    if (!box?.width) return
    setSeam(Math.min(96, Math.max(4, ((e.clientX - box.left) / box.width) * 100)))
  }

  return (
    <Tile span="col-span-12 sm:col-span-12 lg:col-span-4" delay={240}>
      <TileHead title="Light, dark, and no argument">
        One canonical colour, no theme at all. You in the dark, a colleague in the light, the same
        stroke.
        {!REDUCE && <span className="text-[var(--color-ink-400)]"> — drag the seam</span>}
      </TileHead>

      <div ref={seenRef}>
        {/* One chart, split. No seam is drawn at rest: the line crossing it
            unbroken is the claim, and a rule down the middle would only get
            in the way of it. The handle arrives under the hand instead. */}
        <div
          ref={boxRef}
          className="relative touch-pan-y overflow-hidden rounded-xl select-none"
          style={{ cursor: REDUCE ? undefined : 'ew-resize' }}
          onPointerEnter={() => setHot(true)}
          onPointerLeave={() => setHot(false)}
          onPointerDown={
            REDUCE
              ? undefined
              : (e) => {
                  dragging.current = true
                  e.currentTarget.setPointerCapture(e.pointerId)
                  at(e)
                }
          }
          onPointerMove={REDUCE ? undefined : (e) => dragging.current && at(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
          aria-hidden
        >
          <div className="absolute inset-0 rounded-xl border" style={{ background: SIDES[0].shell, borderColor: SIDES[0].line }} />
          <div className="relative">{ready && <ThemeSide side={SIDES[0]} width={inner} height={chartHeight(inner)} />}</div>

          {/* The same tile again, in the other palette, cut at the seam. */}
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${seam}%)` }}>
            <div className="absolute inset-0 rounded-xl border" style={{ background: SIDES[1].shell, borderColor: SIDES[1].line }} />
            <div className="relative">{ready && <ThemeSide side={SIDES[1]} width={inner} height={chartHeight(inner)} />}</div>
          </div>

          {/* Mid grey reads against both grounds, so one rule serves both. */}
          {!REDUCE && (
            <div
              className="pointer-events-none absolute inset-y-0 z-10 transition-opacity duration-200"
              style={{ left: `${seam}%`, opacity: hot ? 1 : 0 }}
            >
              <div className="absolute inset-y-0 -left-px w-0.5" style={{ background: 'rgba(138,133,120,0.55)' }} />
              <div
                className="absolute top-1/2 -left-[7px] h-3.5 w-3.5 -translate-y-1/2 rounded-full"
                style={{ background: 'var(--color-brand-500)', boxShadow: '0 1px 4px rgba(0,0,0,0.28)' }}
              />
            </div>
          )}
        </div>
      </div>
    </Tile>
  )
}

/* -------------------------------- section ------------------------------- */

export function Toolkit() {
  return (
    <section
      id="canvas"
      className="pan-col relative z-[1] mx-auto w-full max-w-[1220px] scroll-mt-24 px-6 pb-24 lg:pb-32"
    >
      <Reveal className="max-w-[38rem]">
        <Eyebrow>the box, opened</Eyebrow>
        <h2 className="display mt-4 text-[clamp(32px,4.6vw,50px)] text-[var(--color-ink-900)]">
          Built like a drawing tool, not a form.
        </h2>
      </Reveal>

      <Reveal kind="settle" delay={80}>
        <Frame tab="Toolkit" anchor="toolkit-frame" className="mt-12 p-4 sm:p-5">
          <div className="grid grid-cols-12 gap-4">
            <Sloppiness />
            <Papers />
            <PressureInk />
            <Playground />
            <Themes />
          </div>
        </Frame>
      </Reveal>
    </section>
  )
}
