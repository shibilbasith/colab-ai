/* ------------------------------------------------------------------ *
 * Board furniture, in miniature.
 *
 * The landing page shows the product rather than screenshots of it, so
 * the pieces it puts on the page — a sticky note, a peer's cursor, a KPI
 * card — are rebuilt here against the same tokens and the same classes
 * the board uses. They take props instead of elements and know nothing
 * about the document, which is what keeps the marketing route from
 * pulling the editor in behind it.
 *
 * Two kinds of thing live on the page and they are not allowed to blur:
 * chrome and blocks sit at exactly 0° and never lift; paper sits at a
 * literal angle and is the only thing a hand can pick up. Anything that
 * moves on its own does so on one rAF per surface and writes transforms
 * straight to the DOM — React renders the furniture, it does not animate it.
 * ------------------------------------------------------------------ */

import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react'
import { onColor } from '../../lib/colors'
import { makeRng } from '../../lib/rng'
import { arrow, check, rect, strike, type Pt } from '../../lib/sketch'
import { onPaper, themed } from '../../lib/theme'
import { useStore } from '../../state/store'
import { clamp, REDUCE, useTraversalVar } from './clock'
import { Ink, useInView, type InkHandle } from './Ink'
import { EASE, type Ease } from './timeline'

/* ------------------------------- geometry ------------------------------- */

/**
 * The scale a layer applies to what is inside it, read from its computed
 * transform — the hero scene is `scale(var(--scene-scale))`, a board's pan
 * layer is a translate only, and either way the matrix's first component
 * is the number a screen distance has to be divided by to become a
 * distance on the layer.
 */
function layerScale(el: Element): number {
  const t = getComputedStyle(el).transform
  if (!t || t === 'none') return 1
  const m = /matrix(?:3d)?\(([^)]+)\)/.exec(t)
  const a = m ? parseFloat(m[1]) : NaN
  return Number.isFinite(a) && a > 0 ? a : 1
}

/* -------------------------------- paper --------------------------------- */

/** The seven papers, in the order the style panel offers them. */
export const PAPERS = ['#FEF3C7', '#FFE4E6', '#DCFCE7', '#DBEAFE', '#EDE9FE', '#FFEDD5', '#F1F5F9'] as const

/**
 * Anything on the page that is paper: a sticky, the ruled index card, a
 * pricing sheet. The outer element is the `.paper` itself so the pad's
 * deal-out rules and a `Draggable` wrap it with nothing in between, and
 * its rotation is a literal on `--r` so the settle animation and the
 * drag's release both land on the same number.
 */
export function Paper({
  kind,
  paper = PAPERS[0],
  rotate = 0,
  width,
  minHeight,
  tape = false,
  tapeRotate = -3,
  settle = true,
  settleDelay = 0,
  from,
  lift,
  drag,
  className = '',
  style,
  children,
  'aria-hidden': ariaHidden,
}: {
  kind: 'sticky' | 'index' | 'sheet'
  /** A PAPERS hex for stickies; the index card and sheets have their own fill. */
  paper?: string
  /** Literal degrees. */
  rotate?: number
  width?: number
  minHeight?: number
  /** Sheets only. */
  tape?: boolean
  tapeRotate?: number
  /** Land when first seen. `false` means it was there before the visitor. */
  settle?: boolean
  settleDelay?: number
  from?: { x: number; y: number; r: number }
  /** The lifted shadow, as if held. */
  lift?: boolean
  /** Marks paper a hand can pick up, so it lifts under a fine pointer. */
  drag?: boolean
  className?: string
  style?: CSSProperties
  children?: ReactNode
  /** Stickies and the index card are pictures; sheets are read. */
  'aria-hidden'?: boolean
}) {
  const resolved = useStore((s) => s.resolvedTheme)
  const { ref, seen } = useInView<HTMLDivElement>()

  const vars: Record<string, string> = { '--r': `${rotate}deg` }
  if (kind === 'sticky') vars['--paper'] = themed(paper, resolved)
  if (settle) {
    vars['--settle-delay'] = `${settleDelay}ms`
    if (from) {
      vars['--from-x'] = `${from.x}px`
      vars['--from-y'] = `${from.y}px`
      vars['--from-r'] = `${from.r}deg`
    }
  }

  return (
    <div
      ref={ref}
      className={`paper paper-${kind} ${className}`}
      // A reader who asked for no motion gets the landed state before paint.
      data-settle={settle ? String(seen || REDUCE) : undefined}
      data-lift={lift ? 'true' : undefined}
      data-drag={drag ? '' : undefined}
      aria-hidden={ariaHidden ?? kind !== 'sheet'}
      style={
        {
          width,
          minHeight,
          color: kind === 'sticky' ? onPaper(resolved) : undefined,
          ...vars,
          ...style,
        } as CSSProperties
      }
    >
      {tape && <span className="tape" aria-hidden style={{ '--tape-r': `${tapeRotate}deg` } as CSSProperties} />}
      {children}
    </div>
  )
}

export function Sticky({
  children,
  paper = PAPERS[0],
  rotate = -2,
  size = 148,
  className = '',
  style,
  settle,
  settleDelay,
}: {
  children: ReactNode
  paper?: string
  rotate?: number
  size?: number
  className?: string
  style?: CSSProperties
  settle?: boolean
  settleDelay?: number
}) {
  return (
    <Paper
      kind="sticky"
      paper={paper}
      rotate={rotate}
      width={size}
      minHeight={size * 0.78}
      settle={settle}
      settleDelay={settleDelay}
      className={className}
      style={style}
    >
      <span className="hand text-[19px] leading-[1.15]">{children}</span>
    </Paper>
  )
}

/* ------------------------------- todo card ------------------------------ */

/** What a hand that ticks the card gets to hold. */
export interface TodoHandle {
  /** The checkbox of line `i`, for a cursor to travel to. */
  boxEl(i: number): HTMLElement | null
  tick(i: number, p: number): void
  strike(i: number, p: number): void
  /** Both marks complete and the line's text goes quiet. */
  markDone(i: number): void
}

const CHECK = check(2, 2, 11, { seed: 44 })

/**
 * The ruled index card: a board holds the plan, not just the sketch. The
 * boxes are drawn once; the tick and the strike of each line are manual
 * ink so a cursor can be seen doing them. The strike is sized to the text,
 * which is not known until the hand font has landed, so it is measured by
 * a ResizeObserver rather than guessed.
 */
export function TodoCard({
  title,
  lines,
  done,
  rotate = -2,
  width = 200,
  settle = false,
  ref,
}: {
  title: string
  lines: string[]
  /** Indices ticked at rest. */
  done: number[]
  rotate?: number
  width?: number
  settle?: boolean
  ref?: Ref<TodoHandle>
}) {
  const [widths, setWidths] = useState<number[]>([])
  const [finished, setFinished] = useState<number[]>(done)
  const texts = useRef<(HTMLSpanElement | null)[]>([])
  const boxes = useRef<(HTMLSpanElement | null)[]>([])
  const ticks = useRef<(InkHandle | null)[]>([])
  const strikes = useRef<(InkHandle | null)[]>([])
  // Where each mark stands, kept here so a strike that mounts after its
  // text has been measured picks up where the hand had got to.
  const tickP = useRef<number[]>(lines.map((_, i) => (done.includes(i) ? 1 : 0)))
  const strikeP = useRef<number[]>(lines.map((_, i) => (done.includes(i) ? 1 : 0)))

  const BOXES = useMemo(
    () => lines.map((_, i) => rect(1, 1, 13, 13, { seed: 300 + i, roughness: 1.4 })),
    [lines.length],
  )
  const STRIKES = useMemo(
    () => lines.map((_, i) => (widths[i] ? strike(0, 7, widths[i], { seed: 60 + i }) : null)),
    [lines.length, widths],
  )

  useLayoutEffect(() => {
    const els = texts.current.slice(0, lines.length)
    if (typeof ResizeObserver !== 'function') {
      setWidths(els.map((el) => Math.round(el?.offsetWidth ?? 0)))
      return
    }
    const observer = new ResizeObserver((entries) => {
      setWidths((prev) => {
        const next = [...prev]
        let changed = false
        for (const entry of entries) {
          const i = texts.current.indexOf(entry.target as HTMLSpanElement)
          const w = Math.round(entry.contentRect.width)
          if (i >= 0 && next[i] !== w) {
            next[i] = w
            changed = true
          }
        }
        return changed ? next : prev
      })
    })
    els.forEach((el) => el && observer.observe(el))
    return () => observer.disconnect()
  }, [lines.length])

  useImperativeHandle(
    ref,
    () => ({
      boxEl: (i) => boxes.current[i] ?? null,
      tick(i, p) {
        tickP.current[i] = p
        ticks.current[i]?.set(0, p)
      },
      strike(i, p) {
        strikeP.current[i] = p
        strikes.current[i]?.setAll(p)
      },
      markDone(i) {
        tickP.current[i] = 1
        strikeP.current[i] = 1
        ticks.current[i]?.set(0, 1)
        strikes.current[i]?.setAll(1)
        setFinished((prev) => (prev.includes(i) ? prev : [...prev, i]))
      },
    }),
    [],
  )

  return (
    <Paper kind="index" rotate={rotate} width={width} settle={settle}>
      <div className="hand h-[26px] text-[17px] leading-[26px] text-[var(--color-ink-900)]">{title}</div>
      {lines.map((line, i) => (
        <div key={i} className="flex h-[22px] items-center gap-2">
          <span
            ref={(el) => {
              boxes.current[i] = el
            }}
            className="relative h-[15px] w-[15px] shrink-0"
          >
            <Ink
              paths={BOXES[i]}
              width={15}
              height={15}
              mode="static"
              className="absolute inset-0 h-full w-full text-[var(--color-ink-300)]"
              strokeWidth={1.6}
            />
            <Ink
              ref={(h) => {
                ticks.current[i] = h
                h?.set(0, tickP.current[i] ?? 0)
              }}
              paths={CHECK}
              width={15}
              height={15}
              mode="manual"
              className="absolute inset-0 h-full w-full text-[var(--color-brand-text)]"
              strokeWidth={2.2}
            />
          </span>
          <span className="relative">
            <span
              ref={(el) => {
                texts.current[i] = el
              }}
              className={`hand inline-block text-[17px] leading-none ${
                finished.includes(i) ? 'text-[var(--color-ink-500)]' : 'text-[var(--color-ink-700)]'
              }`}
            >
              {line}
            </span>
            {STRIKES[i] && (
              <Ink
                ref={(h) => {
                  strikes.current[i] = h
                  h?.setAll(strikeP.current[i] ?? 0)
                }}
                paths={STRIKES[i]}
                width={widths[i]}
                height={14}
                mode="manual"
                className="absolute top-1/2 left-0 h-[14px] -translate-y-1/2 text-[var(--color-ink-400)]"
                style={{ width: widths[i] }}
                strokeWidth={1.6}
              />
            )}
          </span>
        </div>
      ))}
    </Paper>
  )
}

/* ------------------------------ comment pin ----------------------------- */

/** The amber pin from CommentPins.tsx, as a picture: not a button, no title. */
export function CommentPin({
  count = '+',
  className = '',
  style,
}: {
  count?: string
  className?: string
  style?: CSSProperties
}) {
  return (
    <span
      aria-hidden
      className={`grid h-7 w-7 place-items-center rounded-full rounded-bl-[3px] border border-[var(--color-surface)] bg-amber-400 text-[11px] font-bold text-amber-950 shadow-md ${className}`}
      style={style}
    >
      {count}
    </span>
  )
}

/* ------------------------------ board, frame ---------------------------- */

/**
 * A window onto the canvas. The window — border, tab, shadow — never
 * moves, so a connector anchored to it stays exact; what is inside it sits
 * on a pan layer that the scroll clock nudges by writing `--t` on the host,
 * which is the one parallax on the page and the only honest one: the board
 * is bigger than the window, and scrolling the page pans it.
 *
 * The lattice pans on a clipped layer of its own rather than inside the
 * content layer: the content layer is padded in from the border, and a
 * lattice that stopped short of the border would give the window away.
 */
export function Board({
  tab,
  anchor,
  shadow = 'card',
  className = '',
  style,
  children,
  lattice = true,
  pan = true,
}: {
  tab: string
  anchor?: string
  shadow?: 'card' | 'lift'
  className?: string
  style?: CSSProperties
  children: ReactNode
  lattice?: boolean
  /** Let the scroll clock pan the content. Off holds `--t` at 0.5. */
  pan?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const still = useRef<HTMLDivElement>(null)
  useTraversalVar(pan ? host : still)

  return (
    <div
      ref={host}
      className={`board ${className}`}
      data-anchor={anchor}
      style={
        {
          ...(shadow === 'lift' ? { boxShadow: 'var(--shadow-lift)' } : null),
          ...(pan ? null : { '--t': '0.5' }),
          ...style,
        } as CSSProperties
      }
    >
      <span className="frame-tab" aria-hidden>
        {tab}
      </span>
      {lattice && (
        <div className="canvas-clip" aria-hidden>
          <div className="lattice lattice-overscan" style={{ opacity: 'var(--lattice-o)' }} />
        </div>
      )}
      <div className="canvas-pan">{children}</div>
    </div>
  )
}

/** The product's Frame tool: dashed, tabbed, a touch quieter than a board. */
export function Frame({
  tab,
  anchor,
  className = '',
  style,
  children,
  lattice = true,
  pan = true,
}: {
  tab: string
  anchor?: string
  className?: string
  style?: CSSProperties
  children: ReactNode
  lattice?: boolean
  pan?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const still = useRef<HTMLDivElement>(null)
  useTraversalVar(pan ? host : still)

  return (
    <div
      ref={host}
      className={`frame ${className}`}
      data-anchor={anchor}
      style={{ ...(pan ? null : { '--t': '0.5' }), ...style } as CSSProperties}
    >
      <span className="frame-tab" aria-hidden>
        {tab}
      </span>
      {lattice && (
        <div className="canvas-clip" aria-hidden>
          <div className="lattice lattice-overscan" style={{ opacity: 'calc(var(--lattice-o) - 0.15)' }} />
        </div>
      )}
      <div className="canvas-pan">{children}</div>
    </div>
  )
}

/** Something on the board that shows the product's selection ring under a fine pointer. */
export function Selectable({
  children,
  className = '',
  style,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <div className={`selectable ${className}`} style={style}>
      {children}
      <span className="select-ring" aria-hidden />
    </div>
  )
}

/* -------------------------------- cursor -------------------------------- */

/** Whether the visitor is pointing with something that hovers, and whether
    they have asked the page to hold still. Every pointer surface needs it. */
export function usePointerKind() {
  const [kind, setKind] = useState({ fine: false, smooth: true })
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const hover = matchMedia('(pointer: fine)')
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const read = () => setKind({ fine: hover.matches, smooth: !calm.matches })
    read()
    hover.addEventListener('change', read)
    calm.addEventListener('change', read)
    return () => {
      hover.removeEventListener('change', read)
      calm.removeEventListener('change', read)
    }
  }, [])
  return kind
}

/** Who a cursor belongs to — the pill that rides under whatever is pointing. */
function NameTag({
  name,
  color,
  hint,
  className = '',
}: {
  name: string
  color: string
  hint?: string
  className?: string
}) {
  return (
    <div
      className={`flex w-max items-center gap-1 rounded-full px-2 py-[3px] text-[10.5px] font-semibold shadow-sm ${className}`}
      style={{ background: color, color: onColor(color) }}
    >
      {name}
      {hint && <span className="font-normal opacity-80">· {hint}</span>}
    </div>
  )
}

/* The arrow itself. Product chrome: the edge does not flip with the theme, it
   flips with the fill — a white one round the brand yellow leaves no shape. */
function CursorArrow({ color }: { color: string }) {
  return (
    <svg width="18" height="22" viewBox="0 0 18 22" className="drop-shadow-sm">
      <path
        d="M1.5 1.2 L15.4 11.1 L9.2 12.1 L12.1 18.6 L9.4 19.8 L6.5 13.2 L1.5 17.2 Z"
        fill={color}
        stroke={onColor(color) === '#ffffff' ? '#fff' : '#1F2430'}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** The arrow and its name tag — one person, wherever they happen to be. */
function CursorMark({ name, color, hint }: { name: string; color: string; hint?: string }) {
  return (
    <>
      <CursorArrow color={color} />
      <NameTag name={name} color={color} hint={hint} className="mt-0.5 ml-3" />
    </>
  )
}

export function PeerCursor({
  name,
  color,
  hint,
  className = '',
  style,
}: {
  name: string
  color: string
  hint?: string
  className?: string
  style?: CSSProperties
}) {
  return (
    <div className={`pointer-events-none absolute z-20 ${className}`} style={style}>
      <CursorMark name={name} color={color} hint={hint} />
    </div>
  )
}

/** A name tag whose hint can change without the cursor around it rendering. */
function LiveTag({
  name,
  color,
  hint,
  ref,
}: {
  name: string
  color: string
  hint?: string
  ref: Ref<(text?: string) => void>
}) {
  const [text, setText] = useState(hint)
  useImperativeHandle(ref, () => (next?: string) => setText(next), [])
  return <NameTag name={name} color={color} hint={text} className="mt-0.5 ml-3" />
}

/** What a choreographer holds to move a colleague about the board. */
export interface TravellingHandle {
  /** Jump, no animation. */
  place(at: Pt): void
  /** Travel there; an element means its centre, in the layer's coordinates. */
  go(to: Pt | Element, ms: number, ease?: Ease): Promise<void>
  /** Ride stroke `index` of an ink while drawing it underneath. */
  trace(ink: InkHandle, index: number, ms: number, ease?: Ease): Promise<void>
  hint(text?: string): void
  /** The lazy loop, from wherever the cursor was parked. */
  drift(on: boolean, variant: 'a' | 'b'): void
}

/**
 * A colleague's cursor that a timeline can send places.
 *
 * Coordinates are the layer's own — the cursor lives inside the scene or a
 * board's pan layer, whose SVGs are 1:1 with their CSS pixels — so riding
 * a stroke is `getPointAtLength` written straight to a transform. The outer
 * div takes that transform and the inner div takes the drift, because two
 * animations on one transform cancel each other out.
 */
export function TravellingCursor({
  name,
  color,
  hint,
  at,
  ref,
  className = '',
}: {
  name: string
  color: string
  hint?: string
  /** Where it is parked before its first beat. */
  at: Pt
  ref: Ref<TravellingHandle>
  className?: string
}) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const setHint = useRef<((text?: string) => void) | null>(null)
  const pos = useRef<Pt>(at)
  const run = useRef<{ frame: number; done: () => void } | null>(null)

  const write = (p: Pt) => {
    pos.current = p
    if (outer.current) outer.current.style.transform = `translate3d(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px, 0)`
  }

  // Parked before first paint; after that the handle owns the transform.
  useLayoutEffect(() => write(pos.current), [])

  const stop = () => {
    const current = run.current
    if (!current) return
    cancelAnimationFrame(current.frame)
    run.current = null
    // A beat cut short still resolves, so a timeline awaiting it moves on.
    current.done()
  }
  useEffect(() => stop, [])

  const animate = (ms: number, frame: (t: number) => void) =>
    new Promise<void>((resolve) => {
      stop()
      const me = { frame: 0, done: resolve }
      run.current = me
      const t0 = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms)
        frame(t)
        if (t < 1) {
          me.frame = requestAnimationFrame(step)
        } else {
          if (run.current === me) run.current = null
          resolve()
        }
      }
      me.frame = requestAnimationFrame(step)
    })

  const layer = () => {
    const el = outer.current
    return (el?.offsetParent ?? el?.parentElement) as HTMLElement | null
  }

  useImperativeHandle(
    ref,
    () => ({
      place(to) {
        stop()
        write(to)
      },
      go(to, ms, ease = EASE.settle) {
        let target: Pt
        if (Array.isArray(to)) {
          target = to
        } else {
          const host = layer()
          if (!host) return Promise.resolve()
          const hr = host.getBoundingClientRect()
          const r = to.getBoundingClientRect()
          const s = layerScale(host)
          target = [(r.left + r.width / 2 - hr.left) / s, (r.top + r.height / 2 - hr.top) / s]
        }
        if (REDUCE || ms <= 0) {
          stop()
          write(target)
          return Promise.resolve()
        }
        const from = pos.current
        return animate(ms, (t) => {
          const k = ease(t)
          write([from[0] + (target[0] - from[0]) * k, from[1] + (target[1] - from[1]) * k])
        })
      },
      trace(ink, index, ms, ease = EASE.draw) {
        const path = ink.paths[index]
        const host = layer()
        const svg = path?.ownerSVGElement
        if (!path || !host || !svg) return Promise.resolve()
        const total = path.getTotalLength()
        // Read once: where the ink's box sits on the layer, and how its
        // viewBox maps to that box. Both are 1:1 by contract; the Together
        // lasso is the case where the box is not at the layer's origin.
        const hr = host.getBoundingClientRect()
        const sr = svg.getBoundingClientRect()
        const s = layerScale(host)
        const vb = svg.viewBox.baseVal
        const kx = vb.width ? sr.width / s / vb.width : 1
        const ky = vb.height ? sr.height / s / vb.height : 1
        const ox = (sr.left - hr.left) / s
        const oy = (sr.top - hr.top) / s
        const at = (p: number) => {
          const pt = path.getPointAtLength(total * p)
          write([ox + pt.x * kx, oy + pt.y * ky])
          ink.set(index, p)
        }
        if (REDUCE || ms <= 0) {
          stop()
          at(1)
          return Promise.resolve()
        }
        return animate(ms, (t) => at(ease(t)))
      },
      hint(text) {
        setHint.current?.(text)
      },
      drift(on, variant) {
        const el = inner.current
        if (!el || REDUCE) return
        el.classList.toggle('drift-a', on && variant === 'a')
        el.classList.toggle('drift-b', on && variant === 'b')
      },
    }),
    [],
  )

  return (
    <div ref={outer} className={`travel ${className}`} aria-hidden>
      <div ref={inner}>
        <CursorArrow color={color} />
        <LiveTag
          ref={(fn) => {
            setHint.current = fn
          }}
          name={name}
          color={color}
          hint={hint}
        />
      </div>
    </div>
  )
}

/**
 * The surface you join by pointing at it.
 *
 * The board already claims two people are live on it; the cheapest way to
 * make that true is to enrol the reader. While the pointer is over the
 * surface the system arrow is hidden and a tagged cursor takes its place,
 * following a beat behind the way a cursor arriving over a wire does.
 * Coarse pointers have no hover to borrow, so they are left alone.
 */
export function LiveSurface({
  children,
  name = 'You',
  color = '#FFCE00',
  hint,
  onJoin,
  className = '',
  style,
}: {
  children: ReactNode
  name?: string
  color?: string
  hint?: string
  /** Once, the first time the visitor's pointer enters. */
  onJoin?: () => void
  className?: string
  style?: CSSProperties
}) {
  const host = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const to = useRef({ x: 0, y: 0 })
  const at = useRef({ x: 0, y: 0 })
  const arrived = useRef(false)
  const [joined, setJoined] = useState(false)
  const { fine, smooth } = usePointerKind()

  // The lag is the point: a networked cursor never sits where the mouse is,
  // it catches up to it.
  useEffect(() => {
    if (!joined) return
    let frame = 0
    const ease = smooth ? 0.22 : 1
    const step = () => {
      at.current.x += (to.current.x - at.current.x) * ease
      at.current.y += (to.current.y - at.current.y) * ease
      if (mark.current) {
        mark.current.style.transform = `translate3d(${at.current.x.toFixed(1)}px, ${at.current.y.toFixed(1)}px, 0)`
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [joined, smooth])

  const track = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = host.current?.getBoundingClientRect()
    if (!box) return
    to.current = { x: e.clientX - box.left, y: e.clientY - box.top }
  }

  return (
    <div
      ref={host}
      className={className}
      style={{ ...style, cursor: fine && joined ? 'none' : undefined }}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return
        track(e)
        at.current = { ...to.current }
        setJoined(true)
        if (!arrived.current) {
          arrived.current = true
          onJoin?.()
        }
      }}
      onPointerMove={track}
      onPointerLeave={() => setJoined(false)}
    >
      {children}

      {fine && (
        <div
          ref={mark}
          className="pointer-events-none absolute top-0 left-0 z-30 will-change-transform"
          style={{ opacity: joined ? 1 : 0, transition: 'opacity 160ms ease' }}
          aria-hidden
        >
          <div
            style={{
              transformOrigin: '0 0',
              transform: joined ? 'scale(1)' : 'scale(0.65)',
              transition: 'transform 200ms cubic-bezier(0.2, 0.9, 0.3, 1.2)',
            }}
          >
            <CursorMark name={name} color={color} hint={hint} />
          </div>
        </div>
      )}
    </div>
  )
}

/* ------------------------------- the pen -------------------------------- */

/** The pen, as a cursor: a pencil with its point on the hotspot. */
const PENCIL = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">' +
    '<path d="M4.4 21.6 L6.3 16.5 L19.4 3.4 L22.6 6.6 L9.5 19.7 Z" fill="#FFCE00" stroke="#1F2430" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M4.4 21.6 L6.3 16.5 L9.5 19.7 Z" fill="#fff" stroke="#fff" stroke-width="0.9" stroke-linejoin="round"/>' +
    '<path d="M4.4 21.6 L5.2 19.4 L6.6 20.8 Z" fill="#1F2430"/>' +
    '</svg>',
)}") 4 22, crosshair`

/** The ink the pen lays down. */
const INK = '#FFCE00'
const NIB = 2.6
/** How long a stroke sits finished before its tail starts going. */
const HOLD = 650
/** And how fast it goes, in pixels of stroke per millisecond. */
const RATE = 0.62
/** The last of a stroke fades rather than blinking out at nothing. */
const FADE = 30
/** A ceiling on simultaneous strokes, for the visitor who scribbles. */
const KEEP = 32

/**
 * The board's freehand smoothing (`smoothPath` in canvas/rough.ts), emitted
 * as path data instead of canvas calls: each sampled point becomes the
 * control of a quadratic that lands on the midpoint of the next segment,
 * which is what turns a jittery pointer trail into a line.
 */
function smoothD(pts: Pt[]): string {
  if (!pts.length) return ''
  const at = ([x, y]: Pt) => `${x.toFixed(1)} ${y.toFixed(1)}`
  if (pts.length === 1) return `M${at(pts[0])} l0.01 0`
  const d = [`M${at(pts[0])}`]
  for (let i = 1; i < pts.length - 1; i++) {
    const mid: Pt = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]
    d.push(`Q${at(pts[i])} ${at(mid)}`)
  }
  d.push(`L${at(pts[pts.length - 1])}`)
  return d.join(' ')
}

const span = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1])

/**
 * Drop `eaten` pixels from the head of a sampled polyline, cutting inside
 * the segment the budget runs out in rather than at the nearest sample —
 * the retreat has to be sub-pixel or it reads as a stutter.
 */
function trim(pts: Pt[], eaten: number): Pt[] {
  if (eaten <= 0) return pts
  let gone = 0
  for (let i = 1; i < pts.length; i++) {
    const seg = span(pts[i - 1], pts[i])
    if (gone + seg > eaten) {
      const f = (eaten - gone) / seg
      const cut: Pt = [
        pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f,
        pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f,
      ]
      return [cut, ...pts.slice(i)]
    }
    gone += seg
  }
  return []
}

/** One stroke, mid-life: what was drawn, when it was last touched, how much of it is gone. */
interface Trail {
  id: number
  pts: Pt[]
  len: number
  eaten: number
  touched: number
  wet: boolean
}

/**
 * A panel you can draw on.
 *
 * The section either side of this claims ink and data share a surface,
 * which is a claim a reader can check in about a second if the surface
 * hands them a pen. The cursor becomes the pencil and the drag becomes a
 * stroke in the brand's ink — then the stroke thinks better of it and
 * withdraws from the tail at the speed of a hand, so a visitor can scrawl
 * over the argument without ever leaving a mess on it.
 */
export function DrawSurface({
  children,
  name = 'You',
  className = '',
  style,
}: {
  children: ReactNode
  name?: string
  className?: string
  style?: CSSProperties
}) {
  const host = useRef<HTMLDivElement>(null)
  const tag = useRef<HTMLDivElement>(null)
  const trails = useRef<Trail[]>([])
  const drawing = useRef(false)
  const pen = useRef(0)
  const frame = useRef(0)
  const last = useRef(0)
  const { fine } = usePointerKind()
  const [holding, setHolding] = useState(false)
  // Nothing about a stroke lives in state; this is only what asks for the
  // next paint while there is any ink left to move.
  const [, redraw] = useState(0)

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const pump = () => {
    if (frame.current) return
    last.current = performance.now()
    const step = (now: number) => {
      // A backgrounded tab hands back one enormous delta; clamp it, or every
      // stroke is gone before the reader has looked back at the page.
      const dt = Math.min(64, now - last.current)
      last.current = now
      for (const t of trails.current) {
        if (!t.wet && now - t.touched > HOLD) t.eaten += dt * RATE
      }
      trails.current = trails.current.filter((t) => t.wet || t.eaten < t.len)
      redraw((n) => n + 1)
      frame.current = trails.current.length ? requestAnimationFrame(step) : 0
    }
    frame.current = requestAnimationFrame(step)
  }

  const spot = (e: ReactPointerEvent<HTMLDivElement>): Pt | null => {
    const box = host.current?.getBoundingClientRect()
    return box ? [e.clientX - box.left, e.clientY - box.top] : null
  }

  /** The tag has no lag: the pencil under it is the system cursor, and a
      label trailing its own pen would read as broken rather than as live. */
  const carry = (at: Pt) => {
    if (tag.current) tag.current.style.transform = `translate3d(${at[0]}px, ${at[1]}px, 0)`
  }

  const start = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Touch drags are how a phone scrolls; the pen is for pointers that hover.
    if (e.pointerType === 'touch') return
    // A Draggable stops its pointerdown before it gets here; this is the
    // belt to that brace, so a pick-up never also lays a stroke.
    if (e.target !== e.currentTarget && (e.target as HTMLElement).closest('[data-drag]')) return
    const at = spot(e)
    if (!at) return
    // A drag here is a stroke, never a text selection; drop any left over.
    window.getSelection()?.removeAllRanges()
    drawing.current = true
    carry(at)
    trails.current = [
      ...trails.current.slice(-(KEEP - 1)),
      { id: ++pen.current, pts: [at], len: 0, eaten: 0, touched: performance.now(), wet: true },
    ]
    e.currentTarget.setPointerCapture(e.pointerId)
    pump()
  }

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const at = spot(e)
    if (!at) return
    carry(at)
    extend(at)
  }

  const extend = (at: Pt) => {
    if (!drawing.current) return
    const trail = trails.current[trails.current.length - 1]
    if (!trail) return
    const tip = trail.pts[trail.pts.length - 1]
    // Sampling below a pixel buys nothing but path length.
    const step = span(tip, at)
    if (step < 1.4) return
    trail.pts.push(at)
    trail.len += step
    trail.touched = performance.now()
  }

  const finish = () => {
    if (!drawing.current) return
    drawing.current = false
    const trail = trails.current[trails.current.length - 1]
    if (!trail) return
    trail.wet = false
    // The wait starts when the pen leaves the paper, not when the line began.
    trail.touched = performance.now()
  }

  return (
    <div
      ref={host}
      className={className}
      style={{ ...style, cursor: PENCIL, touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none' }}
      onPointerEnter={(e) => {
        if (e.pointerType === 'touch') return
        const at = spot(e)
        if (at) carry(at)
        setHolding(true)
      }}
      onPointerLeave={() => setHolding(false)}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
    >
      {children}

      <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full" aria-hidden>
        <g fill="none" stroke={INK} strokeWidth={NIB} strokeLinecap="round" strokeLinejoin="round">
          {trails.current.map((t) => {
            const left = t.len - t.eaten
            const d = smoothD(trim(t.pts, t.eaten))
            if (!d) return null
            return <path key={t.id} d={d} opacity={left < FADE ? Math.max(0, left / FADE) : 1} />
          })}
        </g>
      </svg>

      {/* Whose hand this is. The pencil is the system cursor, so the name
          rides just under its point, clear of the nib and of the stroke. */}
      {fine && (
        <div
          ref={tag}
          className="pointer-events-none absolute top-0 left-0 z-40 will-change-transform"
          style={{ opacity: holding ? 1 : 0, transition: 'opacity 160ms ease' }}
          aria-hidden
        >
          <NameTag
            name={name}
            color={INK}
            hint={drawing.current ? 'drawing' : undefined}
            className="mt-3.5 ml-2.5"
          />
        </div>
      )}
    </div>
  )
}

/* -------------------------------- the hand ------------------------------- */

/** A touch has to stay put this long, and this still, before it is a pick-up. */
const GRIP = 180
const SLOP = 6
/** How far paper may tilt from level: the material law's outer edge. */
const TILT = 7

/** Everything a drag needs, read once when the pointer goes down. */
interface Grip {
  id: number
  /** Pointer and translate when the grip closed. */
  origin: Pt
  start: Pt
  /** The wrapper's screen box at that moment, and the layer's scale. */
  rect: DOMRect
  scale: number
  /** The translate range that keeps the box inside `bounds`. */
  limits: { minX: number; maxX: number; minY: number; maxY: number } | null
}

/**
 * Something on the board the visitor can pick up.
 *
 * The two materials release differently and that difference is the point:
 * paper settles to a seeded angle the way a dropped note lands, a block
 * snaps flat because a card is a card. Nothing is read from layout while
 * the pointer moves — the wrapper's box and the layer's scale are cached
 * when the grip closes and the box handed to `onMove` is arithmetic on
 * them. On touch the grip takes a short hold to close, so a thumb that
 * meant to scroll still scrolls.
 */
export function Draggable({
  material,
  children,
  bounds,
  leash,
  seed = 1,
  baseRotate = 0,
  onMove,
  onRelease,
  disabled = false,
  className = '',
  style,
}: {
  material: 'paper' | 'block'
  children: ReactNode
  /** Clamp inside this element's box. */
  bounds?: RefObject<HTMLElement | null>
  /** If set, the furthest it may go; on release it springs back. */
  leash?: number
  /** Paper: the release angle is seeded and advances with every drop. */
  seed?: number
  /** Paper: the angle the child already sits at; the drop adds to it. */
  baseRotate?: number
  /** Once per frame while held (and while springing back), the wrapper's screen box. */
  onMove?: (box: DOMRect) => void
  onRelease?: () => void
  disabled?: boolean
  className?: string
  style?: CSSProperties
}) {
  const el = useRef<HTMLDivElement>(null)
  const { fine } = usePointerKind()
  const [held, setHeld] = useState(false)
  // The first render's generator is the one that is kept, so every drop of
  // the same paper advances the same seeded sequence.
  const rng = useRef(makeRng(seed))

  const grip = useRef<Grip | null>(null)
  const waiting = useRef<{ id: number; origin: Pt; timer: number } | null>(null)
  const pose = useRef({ x: 0, y: 0, r: 0, s: 1 })
  const target = useRef<Pt>([0, 0])
  const frame = useRef(0)
  const motion = useRef(0)
  const paper = material === 'paper'

  const write = () => {
    const node = el.current
    if (!node) return
    const { x, y, r, s } = pose.current
    node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${r.toFixed(3)}deg) scale(${s})`
  }

  /** The wrapper's box as `getBoundingClientRect` would report it, without asking. */
  const report = (g: Grip) => {
    if (!onMove) return
    const { x, y } = pose.current
    onMove(
      new DOMRect(
        g.rect.left + (x - g.start[0]) * g.scale,
        g.rect.top + (y - g.start[1]) * g.scale,
        g.rect.width,
        g.rect.height,
      ),
    )
  }

  /** The material's lift: the paper's own shadow, or the block's lifted one. */
  const lift = (on: boolean) => {
    const node = el.current
    if (!node) return
    if (paper) {
      const sheet = node.querySelector<HTMLElement>('.paper')
      if (on) sheet?.setAttribute('data-lift', 'true')
      else sheet?.removeAttribute('data-lift')
    } else {
      const card = node.querySelector<HTMLElement>('.block-card')
      if (card) card.style.boxShadow = on ? 'var(--shadow-lift)' : ''
    }
  }

  const stopMotion = () => {
    if (motion.current) cancelAnimationFrame(motion.current)
    motion.current = 0
  }

  const begin = (id: number, cx: number, cy: number) => {
    const node = el.current
    if (!node) return
    stopMotion()
    node.setPointerCapture(id)
    const rect = node.getBoundingClientRect()
    // The box on screen is the layout box scaled by every ancestor and
    // turned by the last drop; undoing both gives the layer's scale.
    const th = (pose.current.r * Math.PI) / 180
    const turned =
      (node.offsetWidth * Math.abs(Math.cos(th)) + node.offsetHeight * Math.abs(Math.sin(th))) * pose.current.s
    const scale = turned > 0 ? rect.width / turned : 1

    let limits: Grip['limits'] = null
    const b = bounds?.current?.getBoundingClientRect()
    if (b) {
      const x0 = (rect.left - b.left) / scale - pose.current.x
      const y0 = (rect.top - b.top) / scale - pose.current.y
      const minX = -x0
      const minY = -y0
      limits = {
        minX,
        maxX: Math.max(minX, (b.width - rect.width) / scale - x0),
        minY,
        maxY: Math.max(minY, (b.height - rect.height) / scale - y0),
      }
    }

    grip.current = { id, origin: [cx, cy], start: [pose.current.x, pose.current.y], rect, scale, limits }
    target.current = [pose.current.x, pose.current.y]
    if (paper) pose.current.s = 1.015
    node.style.willChange = 'transform'
    write()
    lift(true)
    setHeld(true)
  }

  const cancelHold = () => {
    if (!waiting.current) return
    window.clearTimeout(waiting.current.timer)
    waiting.current = null
  }

  const schedule = () => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const g = grip.current
      if (!g) return
      pose.current.x = target.current[0]
      pose.current.y = target.current[1]
      write()
      report(g)
    })
  }

  /** Let go: paper lands at its angle, a block snaps flat, a leash pulls home. */
  const settle = (g: Grip) => {
    const node = el.current
    if (!node) return
    const from = { ...pose.current }
    let r = 0
    if (paper) {
      const delta = (rng.current() * 2 - 1) * 2
      r = clamp(baseRotate + delta, -TILT, TILT) - baseRotate
    }
    const home = leash !== undefined
    const to = { x: home ? 0 : from.x, y: home ? 0 : from.y, r, s: 1 }
    const moving = home && (from.x !== 0 || from.y !== 0)
    const poseMs = paper ? 520 : 180
    const poseEase = paper ? EASE.paper : EASE.flat
    const moveMs = 380

    if (REDUCE) {
      pose.current = to
      write()
      if (moving) report(g)
      node.style.willChange = ''
      return
    }

    const total = Math.max(poseMs, moving ? moveMs : 0)
    const t0 = performance.now()
    const step = (now: number) => {
      const t = now - t0
      const km = EASE.settle(clamp(t / moveMs, 0, 1))
      const kp = poseEase(clamp(t / poseMs, 0, 1))
      pose.current = {
        x: from.x + (to.x - from.x) * km,
        y: from.y + (to.y - from.y) * km,
        r: from.r + (to.r - from.r) * kp,
        s: from.s + (to.s - from.s) * kp,
      }
      write()
      if (moving) report(g)
      if (t < total) {
        motion.current = requestAnimationFrame(step)
      } else {
        motion.current = 0
        pose.current = to
        write()
        node.style.willChange = ''
      }
    }
    motion.current = requestAnimationFrame(step)
  }

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || grip.current || waiting.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // A DrawSurface above must not start a stroke under a pick-up.
    e.stopPropagation()
    if (e.pointerType === 'touch') {
      const { pointerId, clientX, clientY } = e
      waiting.current = {
        id: pointerId,
        origin: [clientX, clientY],
        timer: window.setTimeout(() => {
          waiting.current = null
          begin(pointerId, clientX, clientY)
        }, GRIP),
      }
      return
    }
    begin(e.pointerId, e.clientX, e.clientY)
  }

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const w = waiting.current
    if (w && e.pointerId === w.id) {
      if (Math.hypot(e.clientX - w.origin[0], e.clientY - w.origin[1]) >= SLOP) cancelHold()
      return
    }
    const g = grip.current
    if (!g || e.pointerId !== g.id) return
    let x = g.start[0] + (e.clientX - g.origin[0]) / g.scale
    let y = g.start[1] + (e.clientY - g.origin[1]) / g.scale
    if (g.limits) {
      x = clamp(x, g.limits.minX, g.limits.maxX)
      y = clamp(y, g.limits.minY, g.limits.maxY)
    }
    if (leash !== undefined) {
      const len = Math.hypot(x, y)
      if (len > leash) {
        x *= leash / len
        y *= leash / len
      }
    }
    target.current = [x, y]
    schedule()
  }

  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (waiting.current && e.pointerId === waiting.current.id) {
      cancelHold()
      return
    }
    const g = grip.current
    if (!g || e.pointerId !== g.id) return
    grip.current = null
    if (frame.current) {
      cancelAnimationFrame(frame.current)
      frame.current = 0
      pose.current.x = target.current[0]
      pose.current.y = target.current[1]
    }
    lift(false)
    setHeld(false)
    onRelease?.()
    settle(g)
  }

  // Once the grip has closed the page must not scroll under it. touch-action
  // is decided when a touch starts, so the only thing that still works this
  // late is refusing the move itself.
  useEffect(() => {
    const node = el.current
    if (!node) return
    const refuse = (e: TouchEvent) => {
      if (grip.current) e.preventDefault()
    }
    node.addEventListener('touchmove', refuse, { passive: false })
    return () => node.removeEventListener('touchmove', refuse)
  }, [])

  useEffect(
    () => () => {
      cancelHold()
      cancelAnimationFrame(frame.current)
      stopMotion()
    },
    [],
  )

  return (
    <div
      ref={el}
      className={`relative inline-block align-top ${className}`}
      data-drag=""
      data-held={held}
      data-lift={paper && held}
      style={{
        ...style,
        cursor: fine && !disabled ? (held ? 'grabbing' : 'grab') : undefined,
        touchAction: 'pan-y',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(e) => {
        if (waiting.current || grip.current) e.preventDefault()
      }}
    >
      {children}
    </div>
  )
}

/* ------------------------------- binding -------------------------------- */

/**
 * An arrow bound to two things on a layer.
 *
 * `compute()` reads the two boxes and the layer, which is the one place on
 * the page a rect is read per frame: a drag moves things by transform,
 * which invalidates no layout, so the read is a style recalc and not a
 * reflow. Anchors are the nearest pair of edge midpoints, in the layer's
 * coordinates, and the bow is pushed off the segment toward `side`.
 */
export function useBinding(
  from: RefObject<HTMLElement | null>,
  to: RefObject<HTMLElement | null>,
  host: RefObject<HTMLElement | null>,
  { seed, push = 24, side = 'left' }: { seed: number; push?: number; side?: 'left' | 'right' },
): { compute(): string[] } {
  return useMemo(
    () => ({
      compute() {
        const a = from.current
        const b = to.current
        const h = host.current
        if (!a || !b || !h) return []
        const hr = h.getBoundingClientRect()
        const s = layerScale(h)
        const box = (el: HTMLElement) => {
          const r = el.getBoundingClientRect()
          return { l: (r.left - hr.left) / s, t: (r.top - hr.top) / s, w: r.width / s, h: r.height / s }
        }
        const mids = (r: ReturnType<typeof box>): Pt[] => [
          [r.l, r.t + r.h / 2],
          [r.l + r.w, r.t + r.h / 2],
          [r.l + r.w / 2, r.t],
          [r.l + r.w / 2, r.t + r.h],
        ]
        const A = mids(box(a))
        const B = mids(box(b))
        let best = Infinity
        let p = A[1]
        let q = B[0]
        for (const m of A) {
          for (const n of B) {
            const d = Math.hypot(n[0] - m[0], n[1] - m[1])
            if (d < best) {
              best = d
              p = m
              q = n
            }
          }
        }
        const dx = q[0] - p[0]
        const dy = q[1] - p[1]
        const len = Math.hypot(dx, dy) || 1
        // Of the two normals, `left` is the one that leans toward the
        // screen's left (below it, when the run is level).
        let nx = -dy / len
        let ny = dx / len
        const leftward = nx < 0 || (nx === 0 && ny > 0)
        if ((side === 'left') !== leftward) {
          nx = -nx
          ny = -ny
        }
        const via: Pt = [(p[0] + q[0]) / 2 + nx * push, (p[1] + q[1]) / 2 + ny * push]
        return arrow([p, via, q], { seed, roughness: 1.1 })
      },
    }),
    [from, to, host, seed, push, side],
  )
}

/* ------------------------------- analytics ------------------------------ */

/** A path through normalised data, in a 0→w by 0→h box. */
function series(data: number[], w: number, h: number, pad = 3) {
  const min = Math.min(...data)
  const max = Math.max(...data)
  const span = max - min || 1
  return data.map((v, i) => {
    const x = (i / (data.length - 1)) * w
    const y = h - pad - ((v - min) / span) * (h - pad * 2)
    return [x, y] as const
  })
}

/**
 * A sparkline. With `draw` the line is dashed on over 420 ms using the
 * page's own ink rule — `pathLength` makes the whole path one unit, so the
 * stylesheet's draw needs no measuring — and the fill follows it in once
 * the line has arrived. The card it sits on lands first, which is why the
 * line waits a beat before it starts.
 */
export function Spark({
  data,
  width = 190,
  height = 38,
  color = '#6366F1',
  fill = true,
  draw = false,
}: {
  data: number[]
  width?: number
  height?: number
  color?: string
  /** The area under the line. Off is a plain line chart. */
  fill?: boolean
  draw?: boolean
}) {
  const resolved = useStore((s) => s.resolvedTheme)
  const tint = themed(color, resolved)
  const pts = series(data, width, height)
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const id = `spark-${color.slice(1)}-${width}`
  const drawing = draw && !REDUCE
  const late = useRef<SVGGElement>(null)

  // A transition needs a before and an after; the after is one frame on.
  useEffect(() => {
    if (!drawing) return
    const frame = requestAnimationFrame(() => {
      if (late.current) late.current.style.opacity = '1'
    })
    return () => cancelAnimationFrame(frame)
  }, [drawing])

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`overflow-visible ${draw ? 'ink' : ''}`}
      data-drawn={draw ? 'true' : undefined}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tint} stopOpacity="0.22" />
          <stop offset="100%" stopColor={tint} stopOpacity="0" />
        </linearGradient>
      </defs>
      <g
        ref={late}
        style={drawing ? { opacity: 0, transition: 'opacity 200ms ease 520ms' } : undefined}
      >
        {fill && <path d={`${line} L${width} ${height} L0 ${height} Z`} fill={`url(#${id})`} />}
        <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.6" fill={tint} />
      </g>
      <path
        d={line}
        fill="none"
        stroke={tint}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={draw ? 1 : undefined}
        style={
          draw
            ? ({ '--ink-len': '1px', '--ink-dur': '420ms', '--ink-delay': '100ms' } as CSSProperties)
            : undefined
        }
      />
    </svg>
  )
}

export function Kpi({
  label,
  value,
  delta,
  data,
  color = '#6366F1',
  width = 210,
  spark,
  className = '',
  style,
}: {
  label: string
  value: string
  delta?: string
  data?: number[]
  color?: string
  width?: number
  /** Forwarded to the sparkline. */
  spark?: { draw?: boolean }
  className?: string
  style?: CSSProperties
}) {
  const resolved = useStore((s) => s.resolvedTheme)
  const up = !delta?.startsWith('−') && !delta?.startsWith('-')

  return (
    <div className={`block-card flex flex-col justify-between p-4 ${className}`} style={{ width, ...style }}>
      <div className="flex items-start justify-between gap-2">
        <span className="truncate text-[12px] font-medium text-[var(--color-ink-500)]">{label}</span>
        {delta && (
          <span
            className="tnum shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              background: up
                ? resolved === 'dark' ? 'rgba(16,185,129,0.18)' : 'rgba(16,185,129,0.12)'
                : resolved === 'dark' ? 'rgba(244,63,94,0.18)' : 'rgba(244,63,94,0.12)',
              color: up
                ? resolved === 'dark' ? '#4ADE9A' : '#047857'
                : resolved === 'dark' ? '#FF8A9E' : '#be123c',
            }}
          >
            {delta}
          </span>
        )}
      </div>

      <div className="tnum mt-1 truncate text-[26px] leading-none font-semibold tracking-[-0.02em] text-[var(--color-ink-900)]">
        {value}
      </div>

      {data && (
        <div className="mt-2 -mb-1">
          <Spark data={data} width={width - 32} color={color} draw={spark?.draw} />
        </div>
      )}
    </div>
  )
}

/** Grouped bars, the shape the chart block draws for a two-period compare. */
export function Bars({
  groups,
  width = 200,
  height = 92,
  colors = ['#6366F1', '#0EA5E9'],
}: {
  groups: number[][]
  width?: number
  height?: number
  colors?: string[]
}) {
  const resolved = useStore((s) => s.resolvedTheme)
  const max = Math.max(...groups.flat()) || 1
  const slot = width / groups.length
  const barW = (slot - 6) / groups[0].length - 2

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {groups.map((group, g) =>
        group.map((v, i) => {
          const h = Math.max(3, (v / max) * (height - 8))
          return (
            <rect
              key={`${g}-${i}`}
              x={g * slot + 3 + i * (barW + 2)}
              y={height - h}
              width={barW}
              height={h}
              rx="2.5"
              fill={themed(colors[i % colors.length], resolved)}
            />
          )
        }),
      )}
    </svg>
  )
}

/** A donut, drawn as one dash-offset ring per slice. */
export function Donut({
  slices,
  size = 92,
  colors = ['#6366F1', '#0EA5E9', '#10B981', '#F59E0B'],
}: {
  slices: number[]
  size?: number
  colors?: string[]
}) {
  const resolved = useStore((s) => s.resolvedTheme)
  const total = slices.reduce((a, b) => a + b, 0) || 1
  const r = size / 2 - 8
  const circumference = 2 * Math.PI * r
  let offset = 0

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
      {slices.map((v, i) => {
        const length = (v / total) * circumference
        const node = (
          <circle
            key={i}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={themed(colors[i % colors.length], resolved)}
            strokeWidth="11"
            strokeDasharray={`${Math.max(0, length - 2)} ${circumference}`}
            strokeDashoffset={-offset}
            strokeLinecap="butt"
          />
        )
        offset += length
        return node
      })}
    </svg>
  )
}

/** A half-turn gauge: the track, the arc to `value`, a needle. No text. */
export function Gauge({
  value,
  size = 92,
  color = '#6366F1',
}: {
  /** 0..1 */
  value: number
  size?: number
  color?: string
}) {
  const resolved = useStore((s) => s.resolvedTheme)
  const tint = themed(color, resolved)
  const stroke = 8
  const v = clamp(value, 0, 1)
  const cx = size / 2
  const cy = size / 2 + 1
  const r = size / 2 - stroke / 2 - 1
  const height = cy + stroke / 2 + 1
  const theta = Math.PI + v * Math.PI
  const track = `M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}`

  return (
    <svg width={size} height={height} viewBox={`0 0 ${size} ${height}`} className="overflow-visible">
      <path d={track} fill="none" stroke="var(--color-line-strong)" strokeWidth={stroke} strokeLinecap="round" />
      <path
        d={track}
        fill="none"
        stroke={tint}
        strokeWidth={stroke}
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={`${v} 1`}
      />
      <line
        x1={cx}
        y1={cy}
        x2={cx + Math.cos(theta) * (r - 4)}
        y2={cy + Math.sin(theta) * (r - 4)}
        stroke="var(--color-ink-900)"
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r={2.5} fill="var(--color-ink-900)" />
    </svg>
  )
}

/* -------------------------------- chrome -------------------------------- */

export function Key({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

/** The caption that sits above a section title, in the hand. */
export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`hand text-[20px] leading-none text-[var(--color-brand-text)] ${className}`}>{children}</p>
  )
}

/* -------------------------------- timing -------------------------------- */

/** Step through `count` states on an interval — for the demos that play
    themselves. `paused` holds the current one, for a visitor who chose it. */
export function useCycle(count: number, ms: number, paused = false) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (paused || REDUCE) return
    const timer = window.setInterval(() => setI((v) => (v + 1) % count), ms)
    return () => window.clearInterval(timer)
  }, [count, ms, paused])
  return i
}
