/* ------------------------------------------------------------------ *
 * Board furniture, in miniature.
 *
 * The landing page shows the product rather than screenshots of it, so
 * the pieces it puts on the page — a sticky note, a peer's cursor, a KPI
 * card — are rebuilt here against the same tokens and the same classes
 * the board uses. They take props instead of elements and know nothing
 * about the document, which is what keeps the marketing route from
 * pulling the editor in behind it.
 * ------------------------------------------------------------------ */

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import type { Pt } from '../../lib/sketch'
import { themed } from '../../lib/theme'
import { useStore } from '../../state/store'

/* ------------------------------ sticky note ----------------------------- */

/** The seven papers, in the order the style panel offers them. */
export const PAPERS = ['#FEF3C7', '#FFE4E6', '#DCFCE7', '#DBEAFE', '#EDE9FE', '#FFEDD5', '#F1F5F9'] as const

export function Sticky({
  children,
  paper = PAPERS[0],
  rotate = -2,
  size = 148,
  className = '',
  style,
}: {
  children: ReactNode
  paper?: string
  rotate?: number
  size?: number
  className?: string
  style?: CSSProperties
}) {
  const resolved = useStore((s) => s.resolvedTheme)
  return (
    <div
      className={`sticky-note relative grid place-items-center p-3.5 text-center ${className}`}
      style={{
        width: size,
        minHeight: size * 0.78,
        background: themed(paper, resolved),
        color: resolved === 'dark' ? '#E7E9F0' : '#1f2430',
        transform: `rotate(${rotate}deg)`,
        ...style,
      }}
    >
      <span className="hand text-[19px] leading-[1.15]">{children}</span>
    </div>
  )
}

/* -------------------------------- cursor -------------------------------- */

/** Whether the visitor is pointing with something that hovers, and whether
    they have asked the page to hold still. Both surfaces below need it. */
function usePointerKind() {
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
      className={`flex w-max items-center gap-1 rounded-full px-2 py-[3px] text-[10.5px] font-semibold text-white shadow-sm ${className}`}
      style={{ background: color }}
    >
      {name}
      {hint && <span className="font-normal opacity-80">· {hint}</span>}
    </div>
  )
}

/** The arrow and its name tag — one person, wherever they happen to be. */
function CursorMark({ name, color, hint }: { name: string; color: string; hint?: string }) {
  return (
    <>
      <svg width="18" height="22" viewBox="0 0 18 22" className="drop-shadow-sm">
        <path
          d="M1.5 1.2 L15.4 11.1 L9.2 12.1 L12.1 18.6 L9.4 19.8 L6.5 13.2 L1.5 17.2 Z"
          fill={color}
          stroke="#fff"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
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
  color = '#6B64EF',
  hint,
  className = '',
  style,
}: {
  children: ReactNode
  name?: string
  color?: string
  hint?: string
  className?: string
  style?: CSSProperties
}) {
  const host = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const to = useRef({ x: 0, y: 0 })
  const at = useRef({ x: 0, y: 0 })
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
    '<path d="M4.4 21.6 L6.3 16.5 L19.4 3.4 L22.6 6.6 L9.5 19.7 Z" fill="#6B64EF" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M4.4 21.6 L6.3 16.5 L9.5 19.7 Z" fill="#fff" stroke="#fff" stroke-width="0.9" stroke-linejoin="round"/>' +
    '<path d="M4.4 21.6 L5.2 19.4 L6.6 20.8 Z" fill="#1F2430"/>' +
    '</svg>',
)}") 4 22, crosshair`

/** The ink the pen lays down. */
const INK = '#6B64EF'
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
    const at = spot(e)
    if (!at) return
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
      style={{ ...style, cursor: PENCIL, touchAction: 'pan-y' }}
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

export function Spark({
  data,
  width = 190,
  height = 38,
  color = '#6366F1',
}: {
  data: number[]
  width?: number
  height?: number
  color?: string
}) {
  const resolved = useStore((s) => s.resolvedTheme)
  const tint = themed(color, resolved)
  const pts = series(data, width, height)
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const id = `spark-${color.slice(1)}-${width}`

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tint} stopOpacity="0.22" />
          <stop offset="100%" stopColor={tint} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${width} ${height} L0 ${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={tint} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.6" fill={tint} />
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
  className = '',
  style,
}: {
  label: string
  value: string
  delta?: string
  data?: number[]
  color?: string
  width?: number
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
          <Spark data={data} width={width - 32} color={color} />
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

/* -------------------------------- chrome -------------------------------- */

export function Key({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

/** The caption that sits above a section title, in the hand. */
export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`hand text-[20px] leading-none text-[var(--color-brand-500)] ${className}`}>{children}</p>
  )
}

/* -------------------------------- timing -------------------------------- */

/** Step through `count` states on an interval — for the demos that play themselves. */
export function useCycle(count: number, ms: number) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => setI((v) => (v + 1) % count), ms)
    return () => window.clearInterval(timer)
  }, [count, ms])
  return i
}
