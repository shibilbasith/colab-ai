/* ------------------------------------------------------------------ *
 * The hero board.
 *
 * A fixed 640×480 scene — the one coordinate space on the page nobody
 * makes fluid — scaled to whatever window it is shown through, so every
 * beat below is written in scene pixels and holds at 390 as it does at
 * 1440. On it the product is used in front of the visitor: Blocks lights
 * and a KPI is placed, Sticky lights and a note lands, Arrow lights and
 * Mira draws the arrow that binds the two while Ravi ticks the plan.
 *
 * That runs once, on a wall clock that stops at 4.5 s. After it the board
 * is a room rather than a film: the cursors drift, the visitor may pick
 * up the card or the note and the arrow re-routes from live geometry,
 * and twice more, well apart, a colleague does one small thing and
 * stops. Reduced motion gets the finished board before first paint; a
 * board that has scrolled clean out of view finishes at once; a hidden
 * tab pauses the clock. Nothing in the scene is a tab stop — the board is
 * a picture, described once.
 * ------------------------------------------------------------------ */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { arrow, curve, rect, underline } from '../../lib/sketch'
import { clamp, REDUCE } from './clock'
import { Ink, type InkHandle } from './Ink'
import {
  Board,
  Draggable,
  Kpi,
  LiveSurface,
  Selectable,
  Sticky,
  TodoCard,
  TravellingCursor,
  useBinding,
  usePointerKind,
  type TodoHandle,
  type TravellingHandle,
} from './parts'
import { EASE, runTimeline, type Beat, type Timeline } from './timeline'
import { Toolbar } from './Toolbar'

/** What a screen reader gets instead of the picture. */
export const HERO_DESCRIPTION =
  'A board: a revenue KPI card, a hand-drawn arrow binding it to a sticky note asking why April jumped, a small mind map for the Q2 launch, a todo card being ticked, and two colleagues’ cursors.'

const SCENE_W = 640
const SCENE_H = 480
/** The scene may shrink to this before the window starts cropping it. */
const MIN_SCALE = 0.56
/**
 * And grow to this. Below lg the hero is one column and the board is as wide
 * as the page — 976px just under 1024, half as wide again as the scene is at
 * 1:1. Capped at 1 that surplus was empty paper on the right of the board
 * with the bar docked left of its centre; the window is onto a canvas, and a
 * canvas zooms, so the scene fills the box instead. The ceiling is the widest
 * that box ever gets (976 / 640), so the scene always fills it exactly.
 */
const MAX_SCALE = 1.55
/** The wall clock stops here; after it the board is a room. */
const REST = 4500

const REVENUE = [38, 41, 39, 45, 44, 52, 49, 58, 63]
const TODO = ['pull April numbers', 'draft the pricing page', 'ask Ada about churn']

/* The mind map is one ink: the centre's two passes, then a branch per leaf. */
const MIND = [
  ...rect(412, 54, 108, 40, { seed: 301, roughness: 1.1 }),
  ...curve([412, 68], [398, 56], [382, 46], { seed: 310, passes: 1, roughness: 1.2 }),
  ...curve([520, 66], [536, 52], [550, 46], { seed: 311, passes: 1, roughness: 1.2 }),
  ...curve([430, 94], [412, 112], [392, 122], { seed: 312, passes: 1, roughness: 1.2 }),
  ...curve([506, 94], [532, 114], [556, 122], { seed: 313, passes: 1, roughness: 1.2 }),
]
const LEAVES: { text: string; style: CSSProperties }[] = [
  { text: 'pricing', style: { right: SCENE_W - 380, top: 37 } },
  { text: 'onboarding', style: { left: 552, top: 40 } },
  { text: 'churn risk', style: { left: 330, top: 130 } },
  { text: 'ship date', style: { left: 556, top: 130 } },
]
/** Where Mira's underline goes, weeks later: under the last leaf. */
const SHIP = { left: 556, top: 150, width: 64, height: 10 }
const SHIP_UNDER = underline(0, 2, 64, { seed: 71 })
/* Where Mira stands: over the note's top edge as it lands (her tag inside
   the window, which x 600 would not allow), and, after her last beat,
   above the note where the drift keeps her tag clear of the window's edge. */
const MIRA_WATCH: [number, number] = [516, 184]
const MIRA_REST: [number, number] = [470, 170]

/* The binding arrow before it is bound: the same three strokes, off the
   board, so the handle has paths to rewrite the moment the boxes exist. */
const UNBOUND = arrow([[-40, -40], [-32, -34], [-24, -28]], { seed: 88, roughness: 1.1 })

const POINTER = arrow([[6, 4], [30, 20], [48, 40]], { seed: 5, roughness: 1.2 })
const NUDGE = arrow([[30, 58], [12, 34], [16, 4]], { seed: 903, roughness: 1.2 })

const fade = (el: HTMLElement | null, p: number) => {
  if (el) el.style.opacity = p.toFixed(3)
}

const matrixOf = (el: Element) => {
  const t = getComputedStyle(el).transform
  return t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix()
}

/**
 * Take a cursor off its drift without a jump: the drift lives on the
 * inner div, so the offset it is at is folded into the outer transform
 * as the class comes off.
 */
function leaveDrift(cursor: TravellingHandle | null, el: HTMLElement | null, variant: 'a' | 'b') {
  if (!cursor) return
  const inner = el?.firstElementChild
  if (el && inner) {
    const outer = matrixOf(el)
    const drift = matrixOf(inner)
    cursor.drift(false, variant)
    cursor.place([outer.e + drift.e, outer.f + drift.f])
    return
  }
  cursor.drift(false, variant)
}

export function BoardScene({ host }: { host: RefObject<HTMLElement | null> }) {
  const { fine } = usePointerKind()
  const wrap = useRef<HTMLDivElement>(null)
  const scene = useRef<HTMLDivElement>(null)
  const kpi = useRef<HTMLDivElement>(null)
  const sticky = useRef<HTMLDivElement>(null)
  const note = useRef<HTMLDivElement>(null)
  const centre = useRef<HTMLDivElement>(null)
  const leaves = useRef<(HTMLSpanElement | null)[]>([])
  const mind = useRef<InkHandle>(null)
  const bind = useRef<InkHandle>(null)
  const ship = useRef<InkHandle>(null)
  const pointer = useRef<InkHandle>(null)
  const nudge = useRef<InkHandle>(null)
  const todo = useRef<TodoHandle>(null)
  const mira = useRef<TravellingHandle>(null)
  const ravi = useRef<TravellingHandle>(null)

  const clock = useRef<Timeline | null>(null)
  const lazy = useRef<Timeline | null>(null)
  const watcher = useRef<IntersectionObserver | null>(null)
  const inView = useRef(false)
  // While the clock is being finished off-screen the cursors jump rather
  // than travel: nobody is watching, and a 480ms trip would outlive the tick.
  const settling = useRef(false)

  const [flash, setFlash] = useState<string | null>(null)
  const [placed, setPlaced] = useState(REDUCE)
  const [done, setDone] = useState(REDUCE)

  const binding = useBinding(kpi, sticky, scene, { seed: 88, push: 24, side: 'left' })
  const reroute = () => {
    const d = binding.compute()
    if (d.length) bind.current?.replace(d)
  }

  // The scene is scaled to fill the window; below the floor the window crops
  // it, which a window may honestly do. The scale is written on the wrapper
  // so the notes outside the window can be placed by it too.
  useLayoutEffect(() => {
    const host = wrap.current
    const board = host?.querySelector<HTMLElement>('.hero-board')
    if (!host || !board) return
    let last = ''
    const fit = () => {
      const s = clamp(board.offsetWidth / SCENE_W, MIN_SCALE, MAX_SCALE).toFixed(4)
      if (s === last) return
      last = s
      host.style.setProperty('--scene-scale', s)
    }
    fit()
    if (typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(fit)
    observer.observe(board)
    return () => observer.disconnect()
  }, [])

  // The note was not there when the visitor arrived: it lands on its beat.
  // Marked as paper a hand can pick up so it lifts under a fine pointer.
  useLayoutEffect(() => {
    const paper = sticky.current?.querySelector<HTMLElement>('.paper')
    if (!paper) return
    paper.setAttribute('data-drag', '')
    if (!REDUCE) paper.setAttribute('data-settle', 'false')
  }, [])

  const cursorEl = (name: string) => scene.current?.querySelector<HTMLElement>(`.${name}`) ?? null
  const ms = (n: number) => (settling.current ? 0 : n)

  const beats = (): Beat[] => {
    const draw = EASE.draw
    const paper = () => sticky.current?.querySelector<HTMLElement>('.paper') ?? null
    return [
      // The pen: the mind map's centre, two passes, then a branch per leaf,
      // each leaf's word arriving as its branch lands.
      { at: 260, for: 280, ease: draw, run: (p) => mind.current?.set(0, p) },
      { at: 440, for: 180, ease: draw, run: (p) => mind.current?.set(1, p) },
      { at: 440, for: 160, run: (p) => fade(centre.current, p) },
      ...[0, 1, 2, 3].flatMap((i): Beat[] => [
        { at: 640 + i * 100, for: 280, ease: draw, run: (p) => mind.current?.set(2 + i, p) },
        { at: 820 + i * 100, for: 120, run: (p) => fade(leaves.current[i] ?? null, p) },
      ]),
      // The board's reveal has landed; strokes measured under its scale are re-read.
      {
        at: 760,
        run: () => {
          for (const ink of [mind, pointer, nudge, ship]) ink.current?.remeasure()
        },
      },
      // Blocks lights and the card is placed; the note under the bar points at the button.
      {
        at: 1100,
        run: () => {
          setFlash('Blocks')
          setPlaced(true)
        },
      },
      { at: 1100, for: 400, ease: draw, run: (p) => nudge.current?.setAll(p) },
      { at: 1600, run: () => setFlash((f) => (f === 'Blocks' ? null : f)) },
      { at: 1500, run: () => void mira.current?.go(MIRA_WATCH, ms(480)) },
      // Sticky lights and the note lands where Mira is looking.
      {
        at: 2000,
        run: () => {
          setFlash('Sticky note')
          paper()?.setAttribute('data-settle', 'true')
        },
      },
      { at: 2500, run: () => setFlash((f) => (f === 'Sticky note' ? null : f)) },
      // The arrow is routed from the two boxes as they are, then Mira goes to its start.
      {
        at: 2540,
        run: () => {
          const ink = bind.current
          if (!ink) return
          const d = binding.compute()
          if (!d.length) return
          ink.replace(d)
          ink.remeasure()
          ink.setAll(0)
          const start = ink.paths[0]?.getPointAtLength(0)
          if (start) void mira.current?.go([start.x, start.y], ms(240))
        },
      },
      {
        at: 2800,
        run: () => {
          setFlash('Arrow')
          mira.current?.hint('drawing')
          if (bind.current) void mira.current?.trace(bind.current, 0, ms(680))
        },
      },
      { at: 2800, for: 680, ease: draw, run: (p) => bind.current?.set(1, p) },
      { at: 3300, run: () => setFlash((f) => (f === 'Arrow' ? null : f)) },
      { at: 3480, for: 120, ease: draw, run: (p) => bind.current?.set(2, p) },
      // Bound: the product's outline on the card, fading. The colour is
      // pinned inline a frame ahead of the class, or `.bound`'s own
      // transition would run it up from the text colour instead of
      // starting at the brand.
      {
        at: 3580,
        run: () => {
          if (kpi.current) kpi.current.style.outlineColor = 'var(--color-brand-600)'
        },
      },
      {
        at: 3600,
        run: () => {
          kpi.current?.classList.add('bound')
          mira.current?.hint('commenting')
        },
      },
      {
        at: 3620,
        run: () => {
          const card = kpi.current
          if (!card) return
          card.style.outlineColor = ''
          card.setAttribute('data-fade', 'true')
        },
      },
      {
        at: 4200,
        run: () => {
          kpi.current?.classList.remove('bound')
          kpi.current?.removeAttribute('data-fade')
        },
      },
      // Ravi ticks the second line.
      {
        at: 3620,
        run: () => {
          const box = todo.current?.boxEl(1)
          if (box) void ravi.current?.go(box, ms(380))
        },
      },
      { at: 4020, for: 280, ease: draw, run: (p) => todo.current?.tick(1, p) },
      { at: 4160, for: 300, ease: draw, run: (p) => todo.current?.strike(1, p) },
      { at: 4460, run: () => todo.current?.markDone(1) },
      // The note in the margin, now that it is true.
      { at: 4200, for: 160, run: (p) => fade(note.current, p) },
      { at: 4200, for: 300, ease: draw, run: (p) => pointer.current?.setAll(p) },
      // The clock stops; the room stays.
      {
        at: REST,
        run: () => {
          mira.current?.drift(true, 'a')
          ravi.current?.drift(true, 'b')
          setDone(true)
        },
      },
    ]
  }

  /**
   * Two more things happen, minutes apart, and only if the board is being
   * looked at; otherwise (or under reduced motion) their marks are simply
   * applied so the still board is complete.
   */
  const lazyBeats = (): Beat[] => {
    const draw = EASE.draw
    const at = (t: number) => t - REST
    let quiet = true
    return [
      {
        at: at(24000),
        run: () => {
          quiet = REDUCE || !inView.current
          if (quiet) {
            todo.current?.markDone(2)
            return
          }
          leaveDrift(ravi.current, cursorEl('cur-ravi'), 'b')
          const box = todo.current?.boxEl(2)
          if (box) void ravi.current?.go(box, 300)
        },
      },
      { at: at(24300), for: 280, ease: draw, run: (p) => !quiet && todo.current?.tick(2, p) },
      { at: at(24440), for: 300, ease: draw, run: (p) => !quiet && todo.current?.strike(2, p) },
      {
        at: at(24740),
        run: () => {
          if (quiet) return
          todo.current?.markDone(2)
          ravi.current?.drift(true, 'b')
        },
      },
      {
        at: at(40000),
        run: () => {
          quiet = REDUCE || !inView.current
          if (quiet) {
            ship.current?.setAll(1)
            return
          }
          leaveDrift(mira.current, cursorEl('cur-mira'), 'a')
          mira.current?.hint('drawing')
          void mira.current?.go([SHIP.left, SHIP.top + 2], 360)
        },
      },
      {
        at: at(40360),
        run: () => {
          if (!quiet && ship.current) void mira.current?.trace(ship.current, 0, 420)
        },
      },
      { at: at(40360), for: 420, ease: draw, run: (p) => !quiet && ship.current?.set(1, p) },
      // Done; she steps back to where her tag stays inside the window.
      {
        at: at(40780),
        run: () => {
          if (quiet) return
          mira.current?.hint('commenting')
          void mira.current?.go(MIRA_REST, 360)
        },
      },
      { at: at(41140), run: () => !quiet && mira.current?.drift(true, 'a') },
    ]
  }

  const start = () => {
    if (clock.current) return
    const el = host.current
    if (el && !REDUCE) {
      const r = el.getBoundingClientRect()
      inView.current = r.bottom > 0 && r.top < window.innerHeight
    }
    const timeline = runTimeline(beats(), {
      reduce: REDUCE,
      host: null,
      onDone: () => {
        lazy.current = runTimeline(lazyBeats(), {
          reduce: REDUCE,
          host: null,
          onDone: () => watcher.current?.disconnect(),
        })
      },
    })
    clock.current = timeline
    // Arrived by anchor, or restored a long way down: the scene is already over.
    if (!REDUCE && !inView.current && !timeline.done) {
      settling.current = true
      timeline.finish()
      settling.current = false
    }
  }

  // Fully out of view — never merely partly — ends the scene early; the
  // same watcher gates the lazy beats, so it lives until they have run.
  useEffect(() => {
    const el = host.current
    if (!el || typeof IntersectionObserver !== 'function') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView.current = entry.isIntersecting
        const timeline = clock.current
        if (!entry.isIntersecting && timeline && !timeline.done) {
          settling.current = true
          timeline.finish()
          settling.current = false
        }
      },
      { threshold: 0 },
    )
    observer.observe(el)
    watcher.current = observer
    return () => observer.disconnect()
  }, [host])

  // A still page: the finished board, before anything has painted.
  useLayoutEffect(() => {
    if (REDUCE) start()
  }, [])

  // t0 is the hand font landing, or 300 ms, whichever is sooner — the mind
  // map's words should not swap glyphs while a branch is being drawn to them.
  useEffect(() => {
    if (REDUCE) return
    let alive = true
    const fonts = document.fonts?.ready ?? Promise.resolve()
    const cap = new Promise<void>((resolve) => window.setTimeout(resolve, 300))
    void Promise.race([fonts, cap]).then(() => {
      if (alive) start()
    })
    return () => {
      alive = false
      clock.current?.stop()
      lazy.current?.stop()
    }
  }, [])

  return (
    <div ref={wrap} className="relative">
      <LiveSurface name="You" hint="just arrived" className="relative">
        <Board
          tab="Q2 planning"
          anchor="hero-board"
          shadow="lift"
          className="hero-board"
          style={{ touchAction: 'pan-y' }}
        >
          <p className="sr-only">{HERO_DESCRIPTION}</p>

          {/* The window: the tab hangs outside the board, so the board itself
              cannot clip, and this layer does it instead, inside the border. */}
          <div
            className="hero-window absolute top-0 left-0 w-full overflow-hidden rounded-[17px] lg:rounded-[21px]"
            style={{ height: `calc(${SCENE_H}px * var(--scene-scale, 1))` }}
          >
            <div ref={scene} className="scene" aria-hidden>
              {/* The card the conversation is about. */}
              {placed && (
                <div className="place absolute" data-shown="true" style={{ left: 36, top: 40 }}>
                  <Draggable material="block" bounds={scene} seed={0} disabled={!done} onMove={reroute}>
                    <Selectable>
                      <div ref={kpi} className="hero-kpi">
                        <Kpi
                          label="Recurring revenue"
                          value="$63,480"
                          delta="+12.4%"
                          data={REVENUE}
                          width={228}
                          spark={{ draw: true }}
                        />
                      </div>
                    </Selectable>
                  </Draggable>
                </div>
              )}

              {/* The question the number provokes. */}
              <div className="absolute" style={{ left: 466, top: 214 }}>
                <Draggable
                  material="paper"
                  baseRotate={4.5}
                  seed={91}
                  bounds={scene}
                  disabled={!done}
                  onMove={reroute}
                >
                  <Selectable>
                    <div ref={sticky}>
                      <Sticky paper="#FEF3C7" rotate={4.5} size={148} settle={false}>
                        why did April jump?
                      </Sticky>
                    </div>
                  </Selectable>
                </Draggable>
              </div>

              {/* The glue: routed from the two boxes as they are, and again every frame they move. */}
              <Ink
                ref={bind}
                paths={UNBOUND}
                width={SCENE_W}
                height={SCENE_H}
                mode="manual"
                className="absolute inset-0 h-full w-full text-[var(--color-ink-700)]"
                strokeWidth={2}
              />

              {/* The plan, on the one index card on the page. Line 1 was done before you arrived. */}
              <div className="absolute" style={{ left: 36, top: 262 }}>
                <TodoCard ref={todo} title="before Thursday" lines={TODO} done={[0]} rotate={-2} width={200} />
              </div>

              {/* The mind map, drawn as the page opens. Not at phone widths: it would be under the sticky. */}
              <div className="hidden sm:block">
                <Ink
                  ref={mind}
                  paths={MIND}
                  width={SCENE_W}
                  height={SCENE_H}
                  mode="manual"
                  className="hero-mind absolute inset-0 h-full w-full text-[var(--color-ink-900)]"
                  strokeWidth={2}
                />
                <div
                  ref={centre}
                  className="hand absolute grid place-items-center text-[20px] leading-none text-[var(--color-ink-900)]"
                  style={{ left: 412, top: 54, width: 108, height: 40, opacity: REDUCE ? 1 : 0 }}
                >
                  Q2 launch
                </div>
                {LEAVES.map((leaf, i) => (
                  <span
                    key={leaf.text}
                    ref={(el) => {
                      leaves.current[i] = el
                    }}
                    className="hand absolute text-[18px] leading-none whitespace-nowrap text-[var(--color-ink-700)]"
                    style={{ ...leaf.style, opacity: REDUCE ? 1 : 0 }}
                  >
                    {leaf.text}
                  </span>
                ))}
                <Ink
                  ref={ship}
                  paths={SHIP_UNDER}
                  width={SHIP.width}
                  height={SHIP.height}
                  mode="manual"
                  className="absolute"
                  style={SHIP}
                  stroke="#0EA5E9"
                  strokeWidth={1.6}
                />
              </div>

              {/* Someone else is in here. Parked off the board until their beats. */}
              <TravellingCursor ref={mira} name="Mira" color="#0EA5E9" hint="commenting" at={[700, 150]} className="cur-mira" />
              <TravellingCursor ref={ravi} name="Ravi" color="#F43F5E" at={[-40, 470]} className="cur-ravi" />

              {/* The bar, docked where the product docks it. */}
              <div className="absolute bottom-[14px] left-1/2 z-10 hidden -translate-x-1/2 sm:block">
                <Toolbar flash={flash} tips={fine} />
              </div>
            </div>
          </div>
        </Board>
      </LiveSurface>

      {/* A note in the margin, pointing back at the people it is about — once
          there are two. Placed in scene px like the nudge below the bar, not as
          a percentage of the column: the column stops growing at 1220 while the
          board goes on to the viewport's edge, and a percentage of the one
          would slide off the people it points at on the other. */}
      <div
        ref={note}
        className="absolute -top-9 left-[calc(300px*var(--scene-scale,1))] hidden items-start gap-1 sm:flex"
        style={{ opacity: REDUCE ? 1 : 0 }}
        aria-hidden
      >
        <span className="hand mt-1 text-[19px] leading-none whitespace-nowrap text-[var(--color-ink-500)]">
          live, both of us
        </span>
        <Ink
          ref={pointer}
          paths={POINTER}
          width={64}
          height={52}
          mode="manual"
          className="h-[32px] w-[38px] text-[var(--color-ink-300)]"
          strokeWidth={1.7}
        />
      </div>

      {/* Under the bar: it points at Blocks as Blocks lights, so the arrow's
          tip stands where Blocks is — 328 scene px from the board's left, at
          this scale. Between 1024 and 1279 the board's right edge is close
          enough to the viewport's that the words would run past it, so they
          go on the left of the arrow instead. */}
      <div
        className="absolute top-[calc(100%+6px)] left-[calc(328px*var(--scene-scale,1)-11px)] hidden items-start gap-2 sm:flex lg:right-[calc(100%-328px*var(--scene-scale,1)-13px)] lg:left-auto lg:flex-row-reverse xl:right-auto xl:left-[calc(328px*var(--scene-scale,1)-11px)] xl:flex-row"
        aria-hidden
      >
        <Ink
          ref={nudge}
          paths={NUDGE}
          width={34}
          height={64}
          mode="manual"
          className="h-[40px] w-[24px] shrink-0 text-[var(--color-brand-text)]"
          strokeWidth={1.8}
        />
        <span className="hand mt-4 text-[19px] leading-none whitespace-nowrap text-[var(--color-brand-text)]">
          charts come out of the same bar
        </span>
      </div>
    </div>
  )
}
