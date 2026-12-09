/* ------------------------------------------------------------------ *
 * The thesis, and the arrow that proves it.
 *
 * Most canvases stop at ink and most dashboards stop at data. The claim
 * worth making is that here they are the same kind of object, so this
 * section puts them on one board and binds them with an arrow the
 * visitor can test for themselves: pick the card up and the arrow is
 * re-sketched from live geometry every frame, the way the product's own
 * connectors are, then springs home with it. Once they have done it the
 * fact that makes the claim admits, in the margin, that they just did.
 * ------------------------------------------------------------------ */

import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { arrow, line, rect, sketch, type Pt } from '../../lib/sketch'
import { COARSE, REDUCE } from './clock'
import { Ink, Reveal, useInView, type InkHandle } from './Ink'
import { Bars, Board, Donut, Draggable, DrawSurface, Eyebrow, Kpi, Sticky, usePointerKind } from './parts'
import { EASE, runTimeline, type Beat } from './timeline'

/* -------------------------------- the ink ------------------------------- */

const SCRIBBLE = sketch(
  [[4, 44], [26, 12], [48, 52], [72, 8], [96, 46], [122, 16], [146, 40]],
  { seed: 21, roughness: 1.4, passes: 1 },
)
const BOX = rect(3, 3, 154, 74, { seed: 900, roughness: 1.6 })
/** One rule across the whole facts row: three claims, one line under the board. */
const RULE = line(0, 4, 1100, 4, { seed: 55, roughness: 1.1, passes: 1 })

/** How far the binding arrow bows above the chord between its ends. */
const BOW = 28
/** The one-shot draw on arrival: two shaft passes, 180ms apart, then the barb. */
const DRAW_AT = 340
const DRAW_MS = 780
const BARB_MS = 200
/** The card's self-nudge for a finger: the same 18px and curve as `@keyframes nudge`. */
const NUDGE_PX = 18
const NUDGE_AT = 1600
const NUDGE_MS = 1200

/**
 * The arrow from the note to the card, in panel px. Three points, so the
 * product's hand bows it rather than ruling it; the same seed every frame,
 * so a drag re-routes the arrow instead of redrawing a different one.
 */
const route = (from: Pt, to: Pt): string[] =>
  arrow([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - BOW], to], { seed: 404, roughness: 1.15 })

/* ------------------------------- geometry ------------------------------- */

/** Where the arrow rests: the panel's size and its two ends, in panel px. */
interface Rest {
  w: number
  h: number
  from: Pt
  to: Pt
}

/**
 * An element's layout box inside `host`, walked up the offset chain — so
 * it ignores the paper's tilt, the place animation and the board's pan,
 * all of which are transforms the layout does not know about.
 */
function offsetIn(el: HTMLElement, host: HTMLElement) {
  let x = 0
  let y = 0
  let node: HTMLElement | null = el
  while (node && node !== host) {
    x += node.offsetLeft
    y += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight }
}

const sameRest = (a: Rest, b: Rest) =>
  a.w === b.w && a.h === b.h && a.from[0] === b.from[0] && a.from[1] === b.from[1] && a.to[0] === b.to[0] && a.to[1] === b.to[1]

/* -------------------------------- the panel ----------------------------- */

/**
 * Everything on the board. The arrow lives in an SVG whose viewBox is the
 * panel's own pixel size, so a point read from layout is a point on the
 * arrow with no conversion; the rest geometry is read on mount, on resize
 * and once the webfonts land, and the live end comes from the drag, which
 * hands over the card's screen box every frame without touching layout.
 */
function Canvas({ onDragged }: { onDragged: () => void }) {
  const { ref: panel, seen } = useInView<HTMLDivElement>()
  const shown = seen || REDUCE
  const { fine } = usePointerKind()
  const note = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const cross = useRef<InkHandle>(null)
  const rest = useRef<Rest | null>(null)
  const [layout, setLayout] = useState<Rest | null>(null)
  // Read when the grip closes, never while the pointer moves.
  const panelRect = useRef<DOMRect | null>(null)
  const held = useRef(false)
  const moved = useRef(false)

  useLayoutEffect(() => {
    const host = panel.current
    if (!host) return
    const read = () => {
      const n = note.current
      const c = card.current
      if (!n || !c) return
      const a = offsetIn(n, host)
      const b = offsetIn(c, host)
      const next: Rest = {
        w: host.clientWidth,
        h: host.clientHeight,
        from: [a.x + a.w, a.y + a.h / 2],
        to: [b.x, b.y + b.h / 2],
      }
      rest.current = next
      setLayout((prev) => (prev && sameRest(prev, next) ? prev : next))
    }
    read()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null
    observer?.observe(host)
    void document.fonts?.ready.then(read)
    return () => observer?.disconnect()
  }, [panel])

  const paths = useMemo(() => (layout ? route(layout.from, layout.to) : []), [layout])
  const ready = layout !== null

  // The arrival: the arrow draws itself once, and for a finger the card
  // then nudges itself so the re-routing is seen without a hand. A still
  // page gets the drawn arrow before it paints and no nudge.
  useLayoutEffect(() => {
    if (!shown || !ready) return
    const ink = cross.current
    if (!ink) return
    if (REDUCE) {
      ink.setAll(1)
      return
    }
    const beats: Beat[] = [
      { at: DRAW_AT, for: DRAW_MS, ease: EASE.draw, run: (p) => ink.set(0, p) },
      { at: DRAW_AT + 180, for: DRAW_MS, ease: EASE.draw, run: (p) => ink.set(1, p) },
      { at: DRAW_AT + 180 + DRAW_MS, for: BARB_MS, ease: EASE.draw, run: (p) => ink.set(2, p) },
    ]
    if (COARSE) {
      // The nudge waits for the draw to land: a re-route shows the whole
      // arrow at once, and a nudge mid-stroke would snap it complete.
      const drag = card.current?.querySelector<HTMLElement>('[data-drag]')
      beats.push(
        {
          at: NUDGE_AT,
          run: () => {
            if (!held.current) drag?.classList.add('nudge')
          },
        },
        {
          at: NUDGE_AT,
          for: NUDGE_MS,
          run: (p) => {
            const r = rest.current
            if (held.current || !r) return
            // The keyframes ease out and back on the same curve, one per half.
            const k = p < 0.5 ? EASE.paper(p * 2) : 1 - EASE.paper((p - 0.5) * 2)
            ink.replace(route(r.from, [r.to[0] + NUDGE_PX * k, r.to[1]]))
          },
        },
      )
    }
    const clock = runTimeline(beats, { reduce: false, host: null })
    return () => clock.stop()
  }, [shown, ready])

  const grip = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    held.current = true
    moved.current = false
    panelRect.current = panel.current?.getBoundingClientRect() ?? null
  }

  const letGo = () => {
    held.current = false
  }

  /** The card's screen box, every frame it is held or springing home. */
  const reroute = (box: DOMRect) => {
    const r = rest.current
    const origin = panelRect.current
    const ink = cross.current
    if (!r || !origin || !ink) return
    const to: Pt = [box.left - origin.left, box.top + box.height / 2 - origin.top]
    if (!moved.current && Math.hypot(to[0] - r.to[0], to[1] - r.to[1]) > 6) moved.current = true
    ink.replace(route(r.from, to))
  }

  const release = () => {
    letGo()
    // A click is not a drag; the note in the margin is earned by moving it.
    if (moved.current) onDragged()
  }

  const mid: Pt | null = layout
    ? [(layout.from[0] + layout.to[0]) / 2, (layout.from[1] + layout.to[1]) / 2]
    : null

  return (
    <div ref={panel} className="relative" aria-hidden>
      {/* Under everything: the arrow leaves from beneath the note and lands
          on the card's edge, the way a connector sits under the blocks it binds. */}
      {layout && (
        <Ink
          ref={cross}
          paths={paths}
          width={layout.w}
          height={layout.h}
          mode="manual"
          className="absolute inset-0 hidden md:block"
          strokeWidth={2.1}
          style={{ color: 'var(--landing-ink)' }}
        />
      )}

      <div className="relative grid gap-8 md:grid-cols-2 md:gap-4">
        {/* ------------------------------- ink ------------------------------ */}
        <div className="relative min-h-[320px]">
          <span className="menu-label absolute top-0 left-1">Unstructured</span>

          <Ink
            paths={SCRIBBLE}
            width={150}
            height={56}
            className="absolute top-[46px] left-2 h-[44px] w-[120px] text-[var(--color-ink-700)]"
            strokeWidth={2.2}
            delay={200}
          />

          <div className="absolute top-[104px] left-0">
            <Ink
              paths={BOX}
              width={160}
              height={80}
              className="h-[86px] w-[172px] text-[#1971c2]"
              strokeWidth={2}
              delay={420}
              stagger={160}
            />
            <span className="hand absolute inset-0 grid place-items-center text-[21px] text-[var(--color-ink-700)]">
              onboarding
            </span>
          </div>

          <div ref={note} className="absolute top-[20px] right-0 sm:right-[26%]">
            <Sticky paper="#FFE4E6" rotate={5} size={138} settleDelay={120}>
              churn spikes in week 2
            </Sticky>
          </div>

          <div className="absolute bottom-1 left-2">
            <Sticky paper="#DCFCE7" rotate={-4} size={128} settleDelay={210}>
              ask support?
            </Sticky>
          </div>
        </div>

        {/* ---------------------------- analytics --------------------------- */}
        <div className="relative min-h-[320px]">
          <span className="menu-label absolute top-0 right-1">Structured</span>

          <div className="absolute top-[38px] right-0 flex flex-col items-end gap-4">
            <div
              ref={card}
              className="place flex"
              data-shown={shown}
              style={{ '--place-delay': '200ms' } as CSSProperties}
              onPointerDownCapture={grip}
              onPointerUpCapture={letGo}
              onPointerCancelCapture={letGo}
            >
              <Draggable material="block" leash={48} onMove={reroute} onRelease={release}>
                <Kpi
                  label="Net revenue retention"
                  value="104.2%"
                  delta="+2.1pt"
                  data={[96, 98, 97, 100, 101, 103, 104]}
                  width={218}
                />
              </Draggable>
            </div>

            <div
              className="block-card place flex items-center gap-4 p-4"
              data-shown={shown}
              style={{ '--place-delay': '280ms' } as CSSProperties}
            >
              <Donut slices={[52, 26, 14, 8]} size={84} />
              <div className="space-y-1.5">
                {[
                  ['Enterprise', '#6366F1'],
                  ['Team', '#0EA5E9'],
                  ['Starter', '#10B981'],
                  ['Trial', '#F59E0B'],
                ].map(([label, colour]) => (
                  <div key={label} className="flex items-center gap-2 text-[11.5px] text-[var(--color-ink-500)]">
                    <span className="h-2 w-2 rounded-full" style={{ background: colour }} />
                    {label}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Between md and lg the half is too narrow for this beside the
              donut card; it comes back once there is a column for it. */}
          <div
            className="block-card place absolute bottom-0 left-0 hidden p-4 sm:block md:hidden lg:block"
            data-shown={shown}
            style={{ '--place-delay': '360ms' } as CSSProperties}
          >
            <span className="text-[11.5px] font-medium text-[var(--color-ink-500)]">Q1 vs Q2</span>
            <div className="mt-2">
              <Bars groups={[[34, 41], [39, 47], [44, 58]]} width={168} height={72} />
            </div>
          </div>
        </div>
      </div>

      {/* The claim, said under the arrow's chord. Where the gap is narrower
          than the sentence it wraps to two lines rather than crossing paper. */}
      {mid && (
        <span
          className="hand absolute hidden -translate-x-1/2 rounded bg-[var(--color-canvas)] px-1.5 text-center text-[18px] leading-[1.1] text-[var(--color-brand-text)] md:block md:max-w-[172px] lg:max-w-none lg:whitespace-nowrap"
          style={{ left: mid[0], top: mid[1] + 12 }}
        >
          this arrow is bound to that card
          {fine && <span> — drag it</span>}
        </span>
      )}
    </div>
  )
}

/* ------------------------------- the section ---------------------------- */

const DESCRIPTION =
  'A board with a scribble, a box labelled onboarding and two sticky notes on the left, and a net revenue retention card, a donut and a bar chart on the right, joined by a hand-drawn arrow.'

export function Surface() {
  const [dragged, setDragged] = useState(false)

  return (
    <section
      id="surface"
      className="pan-col relative z-[1] mx-auto w-full max-w-[1220px] scroll-mt-24 px-6 pb-24 lg:pb-32"
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-end lg:gap-16">
        <Reveal>
          <Eyebrow>the whole point</Eyebrow>
          <h2 className="display mt-4 text-[clamp(32px,4.6vw,50px)] text-[var(--color-ink-900)]">
            Two kinds of thinking.
            <br />
            One surface.
          </h2>
        </Reveal>

        <Reveal delay={90}>
          <p className="lede text-[16.5px] leading-[1.68] text-[var(--color-ink-500)]">
            The messy half of the work — the arrow, the maybe, the note someone left at
            midnight — usually lives in a different tool from the half with the figures in it.
            So the argument happens in one window and the evidence sits in another, and the
            two drift apart. Here a chart is a canvas object. It sits in the same coordinate
            space, the same z-order and the same selection as the scribble beside it, and you
            can group the two together and drag them somewhere else.
          </p>
        </Reveal>
      </div>

      {/* --------------------------- the mixed scene --------------------------
          A window onto the board that hands the reader the pen: the section
          argues that ink and data share a surface, and this is the surface,
          so it takes ink. The board supplies the window; the surface only
          keeps its padding and clips the strokes at the window's corners. */}
      <Reveal kind="settle" delay={120} className="mt-14">
        <Board tab="Canvas" anchor="canvas-board">
          <p className="sr-only">{DESCRIPTION}</p>
          <DrawSurface className="relative overflow-hidden rounded-[21px] p-5 sm:p-8">
            <Canvas onDragged={() => setDragged(true)} />
          </DrawSurface>
        </Board>
      </Reveal>

      {/* ------------------------------- the facts ---------------------------- */}
      <div className="mt-16">
        <Ink
          paths={RULE}
          width={1100}
          height={8}
          className="h-[8px] w-full text-[var(--color-line-strong)]"
          strokeWidth={1.6}
        />
        <div className="mt-6 grid gap-x-10 gap-y-9 sm:grid-cols-3">
          {FACTS.map((fact, i) => (
            <Reveal key={fact.title} delay={i * 80}>
              <div className="flex flex-wrap items-baseline">
                <h3 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[var(--color-ink-900)]">
                  {fact.title}
                </h3>
                {/* Earned, not promised: it appears once the visitor has moved the card. */}
                {i === 1 && dragged && (
                  <span className="earned hand ml-3 text-[18px] leading-none text-[var(--color-ink-500)]">
                    you just did this
                  </span>
                )}
              </div>
              <p className="mt-2 text-[14px] leading-[1.6] text-[var(--color-ink-500)]">{fact.body}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

const FACTS = [
  {
    title: 'One coordinate space',
    body: 'Ink and blocks share a z-order and a selection model. Group a chart with the arrow pointing at it and drag both somewhere else.',
  },
  {
    title: 'Connectors that stay connected',
    body: 'Arrows bind to blocks and recompute from live geometry rather than remembering an endpoint. Move the chart; the arrow follows it.',
  },
  {
    title: 'Routing that re-forms itself',
    body: 'Straight, curved, or an elbow that picks which face to leave and enter by, keeps its clearance, and rebuilds its corners when either end moves.',
  },
]
