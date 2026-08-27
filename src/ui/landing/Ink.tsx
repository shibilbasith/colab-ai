/* ------------------------------------------------------------------ *
 * Ink on the page, and the two hooks that decide when it appears.
 *
 * Every doodle on the landing page comes out of `lib/sketch.ts`, which is
 * the board's own wobble maths pointed at SVG. Drawing it is a scroll
 * effect: a stroke is dashed out until its section arrives, then it draws
 * itself in the order a person would have drawn it.
 * ------------------------------------------------------------------ */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'

/* ------------------------------- in view ------------------------------- */

/**
 * True once the element has been on screen, and true forever after — a
 * doodle that un-draws itself when you scroll back up is a toy, not a page.
 *
 * Only the bottom edge is pulled in, so a block has to be properly on screen
 * before it draws. Pulling the top edge in as well would mean anything at the
 * very top of the page — the whole hero, on first paint — never triggering.
 */
export function useInView<T extends HTMLElement>(margin = '0px 0px -8% 0px') {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    // No observer (or a very old browser) should mean a page that is simply
    // already drawn, never a page of invisible text.
    if (typeof IntersectionObserver !== 'function') {
      setSeen(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true)
          observer.disconnect()
        }
      },
      { rootMargin: margin, threshold: 0.01 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [margin])

  return { ref, seen }
}

/* -------------------------------- reveal ------------------------------- */

/** Lift a block of the page into place when it arrives. */
export function Reveal({
  children,
  delay = 0,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode
  delay?: number
  className?: string
  as?: 'div' | 'section' | 'li' | 'p' | 'header'
}) {
  const { ref, seen } = useInView<HTMLDivElement>()
  return (
    <Tag
      ref={ref as never}
      className={`reveal ${className}`}
      data-shown={seen}
      style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}
    >
      {children}
    </Tag>
  )
}

/* --------------------------- measuring a stroke -------------------------- */

/**
 * How long a path is *on screen*.
 *
 * These strokes carry `vector-effect: non-scaling-stroke`, which is what
 * keeps a line 2px wide however hard its box has been stretched — but it
 * also moves the dash pattern into screen space, where the path's own
 * coordinates no longer describe it. (`pathLength` normalisation is applied
 * in the other space, so it silently dashes the wrong distance and a stroke
 * stops drawing part of the way along.) Walking the path and adding up the
 * transformed steps gives the number a dash can actually be written in.
 */
function screenLength(path: SVGPathElement, ctm: DOMMatrix, steps = 64): number {
  const total = path.getTotalLength()
  if (!total) return 0
  let sum = 0
  let prev = path.getPointAtLength(0).matrixTransform(ctm)
  for (let i = 1; i <= steps; i++) {
    const point = path.getPointAtLength((total * i) / steps).matrixTransform(ctm)
    sum += Math.hypot(point.x - prev.x, point.y - prev.y)
    prev = point
  }
  return sum
}

/* --------------------------------- ink --------------------------------- */

interface InkProps {
  /** Path data from `lib/sketch.ts`. Drawn in order. */
  paths: string[]
  /** The coordinate space the paths were generated in. */
  width: number
  height: number
  className?: string
  style?: CSSProperties
  /** Anything CSS accepts; defaults to the colour of the surrounding text. */
  stroke?: string
  strokeWidth?: number
  /** Milliseconds before the first stroke starts, and between strokes. */
  delay?: number
  stagger?: number
  duration?: number
  /** Skip the draw-on entirely — for ink that is part of a static layout. */
  instant?: boolean
  /**
   * Draw as soon as this mounts rather than waiting to be scrolled to. For a
   * demo that redraws itself on a timer: the caller has already established
   * that the tile is on screen, and a second observer pass would blank the
   * ink for a frame between one drawing and the next.
   */
  force?: boolean
}

export function Ink({
  paths,
  width,
  height,
  className = '',
  style,
  stroke = 'currentColor',
  strokeWidth = 2,
  delay = 0,
  stagger = 90,
  duration = 620,
  instant = false,
  force = false,
}: InkProps) {
  const { ref, seen } = useInView<HTMLSpanElement>()
  const [lengths, setLengths] = useState<number[] | null>(null)

  // Measured before the first paint, and again whenever the box it is
  // stretched into could have changed size — a resize, or the moment the
  // webfonts land under a stroke that is sized against a word.
  useLayoutEffect(() => {
    const measure = () => {
      const svg = ref.current?.querySelector('svg')
      const ctm = svg?.getScreenCTM()
      if (!svg || !ctm) return
      const found = [...svg.querySelectorAll('path')].map((path) => screenLength(path, ctm))
      setLengths((prev) =>
        prev && prev.length === found.length && prev.every((v, i) => Math.abs(v - found[i]) < 0.5)
          ? prev
          : found,
      )
    }

    measure()
    window.addEventListener('resize', measure)
    void document.fonts?.ready.then(measure)
    return () => window.removeEventListener('resize', measure)
  }, [ref, paths])

  return (
    <span
      ref={ref}
      aria-hidden
      className={`pointer-events-none block ${className}`}
      style={style}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="ink h-full w-full overflow-visible"
        fill="none"
        data-drawn={instant ? 'static' : force || seen}
        preserveAspectRatio="none"
      >
        {paths.map((d, i) => (
          <path
            key={i}
            d={d}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            style={
              {
                // Until it has been measured the stroke is simply not shown;
                // the measurement happens before paint, so nothing flashes.
                '--ink-len': `${lengths?.[i] ?? 5000}px`,
                '--ink-delay': `${delay + i * stagger}ms`,
                '--ink-dur': `${duration}ms`,
              } as CSSProperties
            }
          />
        ))}
      </svg>
    </span>
  )
}
