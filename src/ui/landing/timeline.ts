/* ------------------------------------------------------------------ *
 * The wall clock.
 *
 * A board scene is choreographed as beats on one clock: a KPI lands at
 * 1100, a cursor arrives at 1500, an arrow is traced from 2800. One rAF
 * drives all of them and lets go the moment the last beat has fired, so
 * a scene that has finished costs nothing. The clock pauses with the tab
 * and picks up where it left off, and it can be told to `finish()` — every
 * remaining beat applied at once, in order — when the scene has scrolled
 * out of view or the visitor has asked for a still page.
 *
 * The easings are the page's CSS curves as functions, so a beat driven
 * from here and a transition driven by the stylesheet land the same way.
 * ------------------------------------------------------------------ */

export type Ease = (t: number) => number

/* -------------------------------- easings ------------------------------- */

/**
 * `cubic-bezier(x1, y1, x2, y2)` as a function: Newton's method on x,
 * falling back to bisection where the curve is flat — the same solver the
 * browser uses, so the numbers here match the numbers in the stylesheet.
 */
function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx

  const solve = (x: number) => {
    let t = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x
      if (Math.abs(err) < 1e-6) return t
      const d = slopeX(t)
      if (Math.abs(d) < 1e-6) break
      t -= err / d
    }
    let lo = 0
    let hi = 1
    for (let i = 0; i < 24; i++) {
      t = (lo + hi) / 2
      if (sampleX(t) < x) lo = t
      else hi = t
    }
    return t
  }

  return (p) => (p <= 0 ? 0 : p >= 1 ? 1 : sampleY(solve(p)))
}

export const EASE: { settle: Ease; draw: Ease; land: Ease; paper: Ease; flat: Ease; linear: Ease } = {
  settle: bezier(0.16, 1, 0.3, 1),
  draw: bezier(0.4, 0.06, 0.2, 1),
  land: bezier(0.2, 0.9, 0.3, 1.15),
  paper: bezier(0.2, 0.9, 0.25, 1.04),
  flat: bezier(0.2, 0.8, 0.3, 1),
  linear: (t) => t,
}

/* -------------------------------- timeline ------------------------------ */

export interface Beat {
  /** ms from t0 */
  at: number
  /** duration; omitted = fires once with p = 1 */
  for?: number
  /** default EASE.linear */
  ease?: Ease
  /** called each frame while active with eased p in [0,1]; once with 1 for instant beats */
  run: (p: number) => void
}

export interface Timeline {
  finish(): void
  pause(): void
  resume(): void
  stop(): void
  readonly done: boolean
}

export function runTimeline(
  beats: Beat[],
  opts: { reduce: boolean; host: Element | null; onDone?: () => void },
): Timeline {
  // Sorted by `at` and stable, so `finish()` replays the choreography in
  // the order it was written even when two beats share a start.
  const order = beats
    .map((beat, i) => ({ beat, i, done: false }))
    .sort((a, b) => a.beat.at - b.beat.at || a.i - b.i)
  let pending = order.length
  let started = performance.now()
  let frame = 0
  let pausedAt = 0
  let byHand = false
  let over = false
  let observer: IntersectionObserver | null = null

  const end = (fire: boolean) => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    frame = 0
    document.removeEventListener('visibilitychange', onVisibility)
    observer?.disconnect()
    observer = null
    if (fire) opts.onDone?.()
  }

  const step = (now: number) => {
    frame = 0
    const t = now - started
    for (const b of order) {
      if (b.done) continue
      const { at, for: dur, ease = EASE.linear, run } = b.beat
      // Nothing later in the order is due either.
      if (t < at) break
      // An instant beat, or a window a long frame has already skipped past:
      // it fires once, complete, rather than never.
      if (dur === undefined || t >= at + dur) {
        run(dur === undefined ? 1 : ease(1))
        b.done = true
        pending--
        continue
      }
      run(ease((t - at) / dur))
    }
    if (!pending) {
      end(true)
      return
    }
    frame = requestAnimationFrame(step)
  }

  const finish = () => {
    if (over) return
    for (const b of order) {
      if (b.done) continue
      b.beat.run(1)
      b.done = true
    }
    pending = 0
    end(true)
  }

  const pause = () => {
    if (over || pausedAt) return
    pausedAt = performance.now()
    cancelAnimationFrame(frame)
    frame = 0
  }

  const resume = () => {
    if (over || !pausedAt) return
    // The clock did not run while paused, so t0 moves forward by exactly
    // that much and the next frame lands where the last one left off.
    started += performance.now() - pausedAt
    pausedAt = 0
    frame = requestAnimationFrame(step)
  }

  // The tab hiding pauses the clock; the tab returning resumes it — unless
  // the caller had paused it by hand, in which case that is the caller's.
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (!pausedAt) pause()
    } else if (pausedAt && !byHand) {
      resume()
    }
  }

  const api: Timeline = {
    finish,
    pause: () => {
      byHand = true
      pause()
    },
    resume: () => {
      byHand = false
      resume()
    },
    stop: () => end(false),
    get done() {
      return over
    },
  }

  if (opts.reduce) {
    // A still page: the finished state, before anything has painted.
    finish()
    return api
  }

  document.addEventListener('visibilitychange', onVisibility)
  if (opts.host && typeof IntersectionObserver === 'function') {
    // Fully out of view — never merely partly — is the only thing that ends
    // a scene early, so a board the visitor is still looking at keeps going.
    observer = new IntersectionObserver(
      (records) => {
        if (records.some((r) => !r.isIntersecting)) finish()
      },
      { threshold: 0 },
    )
    observer.observe(opts.host)
  }
  frame = requestAnimationFrame(step)
  return api
}
