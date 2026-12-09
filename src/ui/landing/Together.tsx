/* ------------------------------------------------------------------ *
 * Collaboration: the room you are let into.
 *
 * The claims here are all about where the checks live, so the copy says
 * where they live. The picture is the room — a window onto the board
 * with everybody in the title bar — and the visitor is let into it as a
 * viewer: pointing at the room tags their cursor and adds them to the
 * avatar stack at the role the link granted, and they stay in. A moment
 * before that, Ada's pin drops onto the card and Mira lassoes the number
 * the meeting will ask about, by her own hand and in her own colour.
 *
 * The title bar and the footer are the window's chrome, not things on
 * the canvas, so they hold still while the board pans under them.
 * ------------------------------------------------------------------ */

import { onColor } from '../../lib/colors'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { check, lasso, type Pt } from '../../lib/sketch'
import { IconHistory, IconShare } from '../Icons'
import { COARSE, REDUCE } from './clock'
import { Ink, Reveal, useInView, type InkHandle } from './Ink'
import {
  Board,
  CommentPin,
  Eyebrow,
  Kpi,
  LiveSurface,
  Selectable,
  Sticky,
  TravellingCursor,
  type TravellingHandle,
} from './parts'
import { runTimeline, type Beat, type Timeline } from './timeline'

const TICK = check(1, 1, 12, { seed: 44 })

const PEOPLE = [
  { initials: 'MK', color: '#0EA5E9' },
  { initials: 'RS', color: '#F43F5E' },
  { initials: 'AO', color: '#10B981' },
  { initials: 'JL', color: '#8B5CF6' },
]

/** The visitor, once the link has let them in. */
const YOU = { initials: 'YO', color: '#FFCE00' }

/** Peers keep their own colours in both themes, as their cursors do. */
const MIRA = '#0EA5E9'
const RAVI = '#F43F5E'

const FACTS = [
  {
    title: 'Nobody signed out ever sees a board',
    body: 'The sync socket authenticates on the HTTP upgrade, from the same session cookie the API uses. One that fails is refused before the handshake rather than closed after it.',
  },
  {
    title: 'Roles are enforced where it counts',
    body: 'Viewer, commenter, editor. The browser greys the button out; the server is what drops the write, whatever the client happens to believe.',
  },
  {
    title: 'Element-level deltas, not snapshots',
    body: 'Only what changed goes on the wire. Two people editing different blocks in the same second do not overwrite one another.',
  },
  {
    title: 'A closed laptop leaves no ghost',
    body: 'The client reconnects with backoff and the server pings every fifteen seconds, dropping peers that stop answering. A refused reconnect is diagnosed rather than retried forever.',
  },
]

/** Everything drawn in the room is a picture; this is what a reader hears instead. */
const ROOM_DESCRIPTION =
  'A shared board called Q2 planning with four people in it, an active-accounts card, a comment from Ada pinned to it, a sticky note, and two live cursors.'

/** The window's height, as it has always been; narrower windows get a little
    more of it so Ada's thread and the note never sit on one another. */
const AREA = 'h-[396px] sm:h-[320px] lg:h-[384px] xl:h-[320px]'
/** How far Mira's loop stands off the delta pill, each side. */
const LOOP_X = 8
const LOOP_Y = 6
/** Room for the stroke's wobble around the loop's box. */
const PAD = 4
/** Where the two colleagues rest before their beats: Mira level with the
    pill off to its right (below it, where a narrow window has no right),
    Ravi low-left, clear of the thread. */
const MIRA_Y = 54
const RAVI_REST: Pt = [96, 200]
/** A window narrower than this has no room beside the card for a cursor and its tag. */
const NARROW = 420

const SHARE = 'flex items-center gap-1.5 rounded-lg bg-[var(--color-brand-500)] px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--color-on-brand)]'

/** The loop's box on the board, and the loop drawn inside it. */
interface Loop {
  x: number
  y: number
  w: number
  h: number
  rx: number
  ry: number
}

/**
 * An element's top-left inside an ancestor, from layout alone. The board
 * is still settling when the pill is first measured, and a rect read
 * mid-settle would be a shade too small.
 */
function offsetWithin(el: HTMLElement, ancestor: HTMLElement): Pt {
  let x = 0
  let y = 0
  let node: HTMLElement | null = el
  while (node && node !== ancestor) {
    x += node.offsetLeft
    y += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  return [x, y]
}

export function Together() {
  return (
    <section
      id="together"
      className="pan-col relative z-[1] mx-auto w-full max-w-[1220px] scroll-mt-24 px-6 py-24 lg:py-32"
    >
      <div className="grid gap-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-center lg:gap-16">
        {/* ------------------------------- the room ----------------------------- */}
        <Reveal kind="settle" className="order-2 lg:order-1">
          <Room />
        </Reveal>

        {/* ------------------------------ the claims ---------------------------- */}
        <div className="order-1 lg:order-2">
          <Reveal>
            <Eyebrow>in the room</Eyebrow>
            <h2 className="display mt-4 text-[clamp(32px,4.6vw,50px)] text-[var(--color-ink-900)]">
              Hand over a link.
              <br />
              They land in the room.
            </h2>
            <p className="lede mt-6 text-[16.5px] leading-[1.66] text-[var(--color-ink-500)]">
              Opening a share link signs someone in, adds them at whatever role the link grants
              and drops them onto the board. Rotating the link revokes every copy handed out so
              far without changing the address anyone bookmarked.
            </p>
          </Reveal>

          <ul className="mt-9 space-y-6">
            {FACTS.map((fact, i) => (
              <Reveal as="li" key={fact.title} delay={i * 70} className="flex gap-3.5">
                <Ink
                  paths={TICK}
                  width={14}
                  height={14}
                  className="mt-[5px] h-[15px] w-[15px] shrink-0 text-[var(--color-brand-text)]"
                  strokeWidth={2.2}
                  delay={i * 110}
                  duration={340}
                />
                <div>
                  <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--color-ink-900)]">
                    {fact.title}
                  </h3>
                  <p className="mt-1 text-[14px] leading-[1.6] text-[var(--color-ink-500)]">{fact.body}</p>
                </div>
              </Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

/**
 * The room. A window onto the Q2 planning board with its title bar and
 * footer, wrapped in the surface that enrols whoever points at it.
 *
 * On arrival the board settles, Ada's pin drops and her thread unfolds,
 * then Mira travels to the delta pill and draws a loop round it while the
 * ink appears under her; after that the two colleagues drift. Joining is
 * the visitor's own act — a fine pointer joins by entering, a finger by
 * tapping Share — and it adds a fifth avatar that is never taken away.
 */
function Room() {
  const { ref: seenRef, seen } = useInView<HTMLDivElement>()
  const area = useRef<HTMLDivElement>(null)
  const pin = useRef<HTMLDivElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const loopInk = useRef<InkHandle>(null)
  const mira = useRef<TravellingHandle>(null)
  const ravi = useRef<TravellingHandle>(null)
  const timeline = useRef<Timeline | null>(null)

  const [joined, setJoined] = useState(false)
  const [width, setWidth] = useState(0)
  const [loop, setLoop] = useState<Loop | null>(null)
  const loopRef = useRef<Loop | null>(null)
  loopRef.current = loop

  // The pill is measured from layout, once the fonts that size it have
  // landed and again whenever the window changes width.
  useLayoutEffect(() => {
    const host = area.current
    if (!host) return
    const measure = () => {
      setWidth(host.clientWidth)
      const pill = host.querySelector<HTMLElement>('span.tnum')
      if (!pill) return
      const [px, py] = offsetWithin(pill, host)
      const pw = pill.offsetWidth
      const ph = pill.offsetHeight
      const rx = Math.round((pw / 2 + LOOP_X) * 2) / 2
      const ry = Math.round((ph / 2 + LOOP_Y) * 2) / 2
      const next: Loop = {
        x: Math.round(px + pw / 2 - rx - PAD),
        y: Math.round(py + ph / 2 - ry - PAD),
        w: Math.round((rx + PAD) * 2),
        h: Math.round((ry + PAD) * 2),
        rx,
        ry,
      }
      setLoop((prev) =>
        prev && prev.x === next.x && prev.y === next.y && prev.rx === next.rx && prev.ry === next.ry
          ? prev
          : next,
      )
    }
    measure()
    void document.fonts?.ready.then(measure)
    if (typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  const paths = useMemo(
    () => (loop ? lasso(loop.w / 2, loop.h / 2, loop.rx, loop.ry, { seed: 33 }) : null),
    [loop],
  )

  /** Where the loop begins, on the board — the point Mira travels to. */
  const loopStart = (): Pt | null => {
    const box = loopRef.current
    const path = loopInk.current?.paths[0]
    if (!box || !path) return null
    const p = path.getPointAtLength(0)
    return [box.x + p.x, box.y + p.y]
  }

  const beats = (): Beat[] => [
    { at: 500, run: () => pin.current?.setAttribute('data-shown', 'true') },
    { at: 760, run: () => thread.current?.setAttribute('data-shown', 'true') },
    {
      at: 900,
      run: () => {
        const to = loopStart()
        if (to) void mira.current?.go(to, 220)
      },
    },
    {
      at: 1120,
      run: () => {
        const ink = loopInk.current
        if (ink) void mira.current?.trace(ink, 0, 380)
      },
    },
    {
      at: 1500,
      run: () => {
        mira.current?.drift(true, 'a')
        ravi.current?.drift(true, 'b')
      },
    },
  ]

  const start = (reduce: boolean) => {
    if (timeline.current) return
    timeline.current = runTimeline(beats(), { reduce, host: null })
  }

  // A still page gets the finished room before it is painted: the loop is
  // measured in the render before this effect, so its ink is there to set.
  useLayoutEffect(() => {
    if (REDUCE && paths) start(true)
  }, [paths])

  useEffect(() => {
    if (seen) start(REDUCE)
  }, [seen])

  useEffect(() => () => timeline.current?.stop(), [])

  const miraRest: Pt = width < NARROW ? [width - 110, 108] : [Math.max(240, width - 190), MIRA_Y]

  return (
    <div ref={seenRef}>
      <LiveSurface name="You" hint="viewer" className="relative" onJoin={() => setJoined(true)}>
        <Board tab="Together" anchor="together-board" shadow="card">
          <p className="sr-only">{ROOM_DESCRIPTION}</p>

          {/* title bar */}
          <div className="room-chrome relative z-10 flex items-center justify-between gap-3 rounded-t-[21px] border-b border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5" aria-hidden>
              <span className="truncate text-[13px] font-semibold text-[var(--color-ink-900)]">
                Q2 planning
              </span>
              <span className="hidden items-center gap-1.5 rounded-full bg-[var(--color-shell)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-ink-500)] sm:flex">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Live
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="flex -space-x-2" aria-hidden>
                {PEOPLE.map((person) => (
                  <Avatar key={person.initials} {...person} />
                ))}
                {joined && <Avatar {...YOU} className="place" data-shown="true" />}
              </div>
              {joined && (
                <span
                  className="hand-chip place hidden border border-[var(--color-line)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-ink-500)] sm:inline-block"
                  data-shown="true"
                  aria-hidden
                >
                  viewer
                </span>
              )}
              {COARSE ? (
                <button type="button" aria-label="Share (demo)" className={SHARE} onClick={() => setJoined(true)}>
                  <IconShare size={13} />
                  Share
                </button>
              ) : (
                <span className={SHARE} aria-hidden>
                  <IconShare size={13} />
                  Share
                </span>
              )}
            </div>
          </div>

          {/* the board */}
          <div ref={area} className={`relative z-0 overflow-hidden ${AREA}`} aria-hidden>
            <div className="absolute top-9 left-7">
              <Selectable>
                <Kpi
                  label="Active accounts"
                  value="1,284"
                  delta="+4.8%"
                  data={[18, 21, 20, 26, 24, 31, 34]}
                  width={196}
                />
              </Selectable>
            </div>

            {/* Mira's loop round the delta, in her ink; she draws it herself. */}
            {loop && paths && (
              <Ink
                ref={loopInk}
                paths={paths}
                width={loop.w}
                height={loop.h}
                mode="manual"
                stroke={MIRA}
                strokeWidth={1.8}
                className="absolute z-10"
                style={{ left: loop.x, top: loop.y, width: loop.w, height: loop.h }}
              />
            )}

            <div className="absolute right-6 bottom-7">
              <Selectable>
                <Sticky paper="#DBEAFE" rotate={3} size={132} settleDelay={200}>
                  move this to Q3?
                </Sticky>
              </Selectable>
            </div>

            {/* a comment, pinned to the card it is about */}
            <div className="absolute top-[126px] left-[150px] z-30">
              <div ref={pin} className="pin place">
                <CommentPin count="+" />
              </div>
              <div
                ref={thread}
                className="thread island-solid absolute top-8 left-1 w-[184px] rounded-xl border border-[var(--color-line)] p-2.5 shadow-[var(--shadow-island)]"
              >
                <div className="flex items-center gap-1.5">
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-[#10B981] text-[8.5px] font-bold text-white">
                    AO
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--color-ink-900)]">Ada</span>
                  <span className="text-[10px] text-[var(--color-ink-500)]">2m</span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-snug text-[var(--color-ink-700)]">
                  This is the number the board meeting will ask about. Can we pin the source?
                </p>
              </div>
            </div>

            {/* Parked once the window's width is known, so nobody is painted
                in the wrong place and then moved. */}
            {width > 0 && (
              <>
                <TravellingCursor name="Mira" color={MIRA} hint="drawing" at={miraRest} ref={mira} />
                <TravellingCursor name="Ravi" color={RAVI} at={RAVI_REST} ref={ravi} />
              </>
            )}
          </div>

          {/* footer */}
          <div
            className="room-chrome relative z-10 flex items-center gap-4 rounded-b-[21px] border-t border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-[11px] text-[var(--color-ink-500)]"
            aria-hidden
          >
            <span className="flex items-center gap-1.5">
              <IconHistory size={13} />
              Activity history, with restore
            </span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">Viewer · Commenter · Editor</span>
          </div>
        </Board>
      </LiveSurface>
    </div>
  )
}

/** One person in the title bar. */
function Avatar({
  initials,
  color,
  className = '',
  'data-shown': shown,
}: {
  initials: string
  color: string
  className?: string
  'data-shown'?: string
}) {
  return (
    <span
      className={`grid h-7 w-7 place-items-center rounded-full border-2 border-[var(--color-surface)] text-[10px] font-bold ${className}`}
      style={{ background: color, color: onColor(color) }}
      data-shown={shown}
    >
      {initials}
    </span>
  )
}
