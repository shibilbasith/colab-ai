/* ------------------------------------------------------------------ *
 * The connectors between frames.
 *
 * The page is one board and scrolling is panning down it. These six lines
 * are the pan's trail: each leaves the bottom of one window, runs down
 * the gutter and turns into the tab of the next, and the nib rides a
 * little above the bottom of the viewport as the visitor scrolls.
 *
 * They are the only ink on the page allowed to un-draw. Everything else
 * draws once and stays (Ink.tsx: a doodle that un-draws itself is a toy)
 * because a reveal that reverses is a reveal that lied; a trail is not a
 * reveal — it follows the thumb, and when the thumb goes back up so does
 * the nib. There is no minimap: the nav's underline already says "you are
 * here", and chrome about the page is not the product.
 *
 * Anchors are the Board and Frame windows, which never move — their
 * content pans inside them — so geometry is read on mount, on resize and
 * when the fonts land, never on scroll. Positions are taken from the
 * layout boxes rather than the painted ones, because a window is still
 * settling under its reveal for the first half second and the line has to
 * point at where it will be.
 * ------------------------------------------------------------------ */

import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react'
import { arrow, bend, elbow, lasso, sketch, type Pt } from '../../lib/sketch'
import { clamp, REDUCE, subscribe, type ClockSub } from './clock'

export interface Link {
  from: string
  to: string
  seed: number
  label?: string
  final?: boolean
}

const WIDE = '(min-width: 1024px)'
/** The board's elbow clearance off each end of a connector. */
const CLEARANCE = 22
/** Where the nib rides: this fraction of the viewport down from its top. */
const NIB = 0.85
/** How much of the gap to the target the drawn length closes per frame. */
const CHASE = 0.35
/** Sampling pitch of the y→length table, in px along the path. */
const STEP = 4
/** The first point of `lasso()`: cos and sin of −0.62 turns. */
const LASSO_X = 0.729
const LASSO_Y = 0.684

interface Route {
  key: string
  final: boolean
  d: string[]
  label?: { x: number; y: number; text: string }
}

interface Run {
  total: number
  drawn: number
  unsub: () => void
}

/* ------------------------------- geometry ------------------------------- */

/**
 * An element's box in `main`'s coordinates from the offset chain, which
 * ignores transforms: a board mid-reveal is 10px low and a hair small, and
 * the connector wants the place it is settling into.
 */
function layoutRect(el: HTMLElement, main: HTMLElement): DOMRect {
  let x = 0
  let y = 0
  let node: HTMLElement | null = el
  while (node && node !== main) {
    x += node.offsetLeft
    y += node.offsetTop
    const parent = node.offsetParent as HTMLElement | null
    if (parent && parent !== main) {
      x += parent.clientLeft
      y += parent.clientTop
    }
    node = parent
  }
  if (node !== main) {
    // Not positioned inside main after all: fall back to the painted box.
    const box = main.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return new DOMRect(r.left - box.left, r.top - box.top, r.width, r.height)
  }
  return new DOMRect(x, y, el.offsetWidth, el.offsetHeight)
}

function route(links: Link[], main: HTMLElement, anchorEls: HTMLElement[]): Route[] {
  const anchors = new Map<string, DOMRect>()
  for (const el of anchorEls) anchors.set(el.getAttribute('data-anchor') ?? '', layoutRect(el, main))

  // The gutter sits 32px left of the container's content edge: whatever
  // margin the 1220px container leaves (none below 1268px, where the
  // container is the viewport), plus its 24px padding and the pan column
  // the page opens between 1024 and 1360.
  const panCol = parseFloat(getComputedStyle(main).getPropertyValue('--pan-col')) || 0
  const contentLeft = Math.max(0, (main.clientWidth - 1220) / 2) + 24 + panCol
  const gutterX = Math.max(8, contentLeft - 32)

  const out: Route[] = []
  for (const link of links) {
    const src = anchors.get(link.from)
    const dst = anchors.get(link.to)
    // Sections are built in parallel; a link whose window is not on the page
    // yet is simply not drawn yet.
    if (!src || !dst) continue

    const from: Pt = [src.left + (link.from === 'free-cta' ? 24 : 40), src.bottom]
    const runTop = from[1] + CLEARANCE
    let d: string[]
    let runBottom: number

    if (link.final) {
      // No barb: the line runs straight into the headline's lasso, which
      // closes round the button. The lasso starts lower-left, so the run
      // arrives at that height and stops where the loop begins.
      const cx = dst.left + dst.width / 2
      const cy = dst.top + dst.height / 2
      const rx = dst.width / 2 + 14
      const ry = dst.height / 2 + 10
      const y = cy + LASSO_Y * ry
      const pts: Pt[] = [from, [from[0], runTop], [gutterX, runTop], [gutterX, y], [cx - LASSO_X * rx, y]]
      d = [
        ...sketch(bend(pts), { roughness: 0.9, passes: 1, seed: link.seed }),
        ...lasso(cx, cy, rx, ry, { seed: 12 }),
      ]
      runBottom = y
    } else {
      // Into the tab: its mid-height, just left of the text.
      const to: Pt = [dst.left - 6, dst.top - 12]
      d = arrow(bend(elbow(from, to, { gutterX, clearance: CLEARANCE })), {
        seed: link.seed,
        roughness: 0.9,
        passes: 1,
      })
      runBottom = to[1]
    }

    out.push({
      key: `${link.from}-${link.to}`,
      final: !!link.final,
      d,
      label: link.label
        ? { x: gutterX + 14, y: runTop + (runBottom - runTop) * 0.55, text: link.label }
        : undefined,
    })
  }
  return out
}

const same = (a: Route[] | null, b: Route[]) =>
  !!a &&
  a.length === b.length &&
  a.every(
    (r, i) =>
      r.key === b[i].key &&
      r.d.length === b[i].d.length &&
      r.d.every((s, j) => s === b[i].d[j]) &&
      r.label?.x === b[i].label?.x &&
      r.label?.y === b[i].label?.y,
  )

/* --------------------------------- media -------------------------------- */

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const q = matchMedia(query)
    const read = () => setOn(q.matches)
    read()
    q.addEventListener('change', read)
    return () => q.removeEventListener('change', read)
  }, [query])
  return on
}

/* -------------------------------- the layer ----------------------------- */

export function ConnectorLayer({ links }: { links: Link[] }): JSX.Element | null {
  const wide = useMedia(WIDE)
  const svgRef = useRef<SVGSVGElement>(null)
  const [routes, setRoutes] = useState<Route[] | null>(null)
  const runs = useRef(new Map<string, Run>())

  // Geometry: on mount, when the fonts land, on resize, and whenever main
  // or any anchor's section changes size — all folded into one frame.
  useLayoutEffect(() => {
    const svg = svgRef.current
    const main = svg?.parentElement
    if (!svg || !main) return
    let frame = 0
    const watched = new Set<Element>()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => schedule()) : null

    const compute = () => {
      frame = 0
      const anchorEls = [...main.querySelectorAll<HTMLElement>('[data-anchor]')]
      for (const el of anchorEls) {
        const section = el.closest('section')
        if (section && !watched.has(section)) {
          watched.add(section)
          observer?.observe(section)
        }
      }
      const next = route(links, main, anchorEls)
      setRoutes((prev) => (same(prev, next) ? prev : next))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(compute)
    }

    compute()
    observer?.observe(main)
    window.addEventListener('resize', schedule)
    void document.fonts?.ready.then(schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', schedule)
    }
  }, [links, wide])

  // Lengths and the scrub: measured before paint whenever the routes change,
  // then each group rides the clock. The drawn length survives a re-route
  // as a fraction, so a resize does not redraw a line from nothing.
  useLayoutEffect(() => {
    const svg = svgRef.current
    if (!svg || !routes) return
    const live = runs.current
    const seen = new Set<string>()

    for (const g of svg.querySelectorAll<SVGGElement>('g[data-key]')) {
      const key = g.dataset.key ?? ''
      seen.add(key)
      const paths = [...g.querySelectorAll('path')]
      const label = g.querySelector('text')
      const lens = paths.map((p) => p.getTotalLength())
      const total = lens.reduce((a, b) => a + b, 0)
      paths.forEach((p, i) => p.setAttribute('stroke-dasharray', `${lens[i]}`))

      const prev = live.get(key)
      prev?.unsub()

      if (REDUCE) {
        for (const p of paths) p.style.strokeDashoffset = '0'
        if (label) label.style.opacity = '1'
        live.set(key, { total, drawn: total, unsub: () => {} })
        continue
      }

      // y → length, sampled every STEP px along the gesture. Only a new low
      // point adds a row, so the barb's return and the loop's tail belong to
      // the y they were reached at and draw as the nib passes it.
      const top = g.getBBox().y
      const ys: number[] = []
      const ls: number[] = []
      let maxY = -Infinity
      let offset = 0
      paths.forEach((p, i) => {
        for (let l = 0; l <= lens[i]; l += STEP) {
          const y = p.getPointAtLength(l).y - top
          if (y > maxY) {
            maxY = y
            ys.push(y)
            ls.push(offset + l)
          }
        }
        offset += lens[i]
      })
      const lengthAt = (y: number) => {
        if (!ys.length || y <= ys[0]) return 0
        if (y >= ys[ys.length - 1]) return total
        let lo = 0
        let hi = ys.length - 1
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1
          if (ys[mid] <= y) lo = mid
          else hi = mid - 1
        }
        return ls[lo] + (ls[lo + 1] - ls[lo]) * ((y - ys[lo]) / (ys[lo + 1] - ys[lo]))
      }
      const labelAt = label && routes.find((r) => r.key === key)?.label
      const labelLen = labelAt ? lengthAt(labelAt.y - top) : 0

      const run: Run = { total, drawn: prev ? (prev.drawn / (prev.total || 1)) * total : 0, unsub: () => {} }
      let written = -1
      const write = (drawn: number) => {
        if (Math.abs(drawn - written) < 0.05) return
        written = drawn
        let off = 0
        paths.forEach((p, i) => {
          const part = clamp(drawn - off, 0, lens[i])
          p.style.strokeDashoffset = `${(lens[i] - part).toFixed(2)}px`
          off += lens[i]
        })
        if (label) label.style.opacity = drawn >= labelLen ? '1' : '0'
      }

      const sub: ClockSub = {
        el: g,
        alwaysOn: false,
        onFrame: (rect, vh) => {
          const target = lengthAt(vh * NIB - rect.top)
          const gap = target - run.drawn
          if (Math.abs(gap) > 0.5) {
            run.drawn += gap * CHASE
            sub.alwaysOn = true
          } else {
            run.drawn = target
            sub.alwaysOn = false
          }
          write(run.drawn)
        },
      }
      run.unsub = subscribe(sub)
      live.set(key, run)
    }

    for (const key of live.keys()) if (!seen.has(key)) live.delete(key)
    return () => {
      for (const run of live.values()) run.unsub()
    }
  }, [routes, wide])

  if (!wide) return null

  return (
    <svg ref={svgRef} className="connectors" aria-hidden="true">
      {routes?.map((r) => (
        <g key={r.key} data-key={r.key} data-final={r.final || undefined}>
          {r.d.map((d, i) => (
            <path
              key={i}
              d={d}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {r.label && (
            <text className="con-label hand" x={r.label.x} y={r.label.y}>
              {r.label.text}
            </text>
          )}
        </g>
      ))}
    </svg>
  )
}
