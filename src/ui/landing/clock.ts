/* ------------------------------------------------------------------ *
 * The scroll clock.
 *
 * Everything on the page that answers to the scroll position answers to
 * this one loop: it reads layout once per frame and writes once per
 * frame, and a section that is off screen costs nothing because an
 * observer switches its subscribers off. It ticks only while something
 * has changed — a scroll, a resize, an activation — or while a subscriber
 * is still chasing a target; the rest of the time no frame is requested.
 *
 * The one deliberate exception to "everything happens in a frame": the
 * first tick after subscribing runs synchronously inside `subscribe`, so a
 * section reached by anchor is laid out before its first paint.
 * ------------------------------------------------------------------ */

import { useLayoutEffect, useRef, type RefObject } from 'react'

export interface ClockSub {
  el: Element
  onFrame: (rect: DOMRect, vh: number, scrollY: number) => void
  /**
   * Called every tick while active even when nothing scrolled (for lerps).
   * Default false. Read every tick, so a subscriber may toggle it on its own
   * object while it chases a target and clear it once it has arrived.
   */
  alwaysOn?: boolean
}

interface Entry {
  sub: ClockSub
  active: boolean
}

const hasWindow = typeof window !== 'undefined'
const canMatch = hasWindow && typeof matchMedia === 'function'

/** The visitor asked for less motion. Read once; a still page never restarts. */
export const REDUCE = canMatch && matchMedia('(prefers-reduced-motion: reduce)').matches
/** No hover to borrow: a finger, or a browser that cannot say. Read once. */
export const COARSE = canMatch && !matchMedia('(pointer: fine)').matches

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** 0 when the top edge enters at the bottom of the viewport; 1 when the bottom edge leaves the top. */
export const traversal = (rect: DOMRect, vh: number) => clamp((vh - rect.top) / (vh + rect.height), 0, 1)

export const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1)

/* -------------------------------- the loop ------------------------------ */

/** A subscriber is switched on this far outside the viewport, in either direction. */
const REACH = 0.25

const entries = new Set<Entry>()
let dirty = false
let frame = 0
let observer: IntersectionObserver | null = null
let listening = false

function tick() {
  frame = 0
  dirty = false
  const vh = window.innerHeight
  const scrollY = window.scrollY

  // Read everything, then write everything: a subscriber that writes a
  // transform must never make the next one's rect a forced layout.
  const batch: [Entry, DOMRect][] = []
  for (const entry of entries) {
    if (entry.active) batch.push([entry, entry.sub.el.getBoundingClientRect()])
  }
  let chasing = false
  for (const [entry, rect] of batch) {
    entry.sub.onFrame(rect, vh, scrollY)
    if (entry.active && entry.sub.alwaysOn) chasing = true
  }
  if (dirty || chasing) frame = requestAnimationFrame(tick)
}

const schedule = () => {
  if (!frame) frame = requestAnimationFrame(tick)
}

const mark = () => {
  dirty = true
  schedule()
}

const onIntersect = (records: IntersectionObserverEntry[]) => {
  for (const record of records) {
    for (const entry of entries) {
      if (entry.sub.el === record.target) entry.active = record.isIntersecting
    }
  }
  mark()
}

function attach() {
  if (listening) return
  listening = true
  window.addEventListener('scroll', mark, { passive: true })
  window.addEventListener('resize', mark, { passive: true })
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver(onIntersect, { rootMargin: `${REACH * 100}% 0px`, threshold: 0 })
  }
}

function detach() {
  if (!listening) return
  listening = false
  window.removeEventListener('scroll', mark)
  window.removeEventListener('resize', mark)
  observer?.disconnect()
  observer = null
  cancelAnimationFrame(frame)
  frame = 0
  dirty = false
}

/** Put an element on the clock. Returns the unsubscribe. */
export function subscribe(sub: ClockSub): () => void {
  if (!hasWindow) return () => {}
  attach()

  // The observer answers asynchronously, so the first answer is worked out
  // from the same rect the first tick uses; nothing waits a frame to appear.
  const vh = window.innerHeight
  const rect = sub.el.getBoundingClientRect()
  const entry: Entry = { sub, active: rect.bottom >= -vh * REACH && rect.top <= vh * (1 + REACH) }
  entries.add(entry)
  observer?.observe(sub.el)

  sub.onFrame(rect, vh, window.scrollY)
  if (entry.active && sub.alwaysOn) schedule()

  return () => {
    entries.delete(entry)
    let shared = false
    for (const other of entries) if (other.sub.el === sub.el) shared = true
    if (!shared) observer?.unobserve(sub.el)
    if (!entries.size) detach()
  }
}

/* --------------------------------- hooks -------------------------------- */

/** Put a ref on the clock for the life of the component. `onFrame` may change freely. */
export function useScrollClock<T extends Element>(
  ref: RefObject<T | null>,
  onFrame: ClockSub['onFrame'],
  opts?: { alwaysOn?: boolean },
): void {
  const latest = useRef(onFrame)
  const alwaysOn = opts?.alwaysOn ?? false

  // Kept current in a layout effect declared first, so the synchronous tick
  // inside `subscribe` already sees this render's callback.
  useLayoutEffect(() => {
    latest.current = onFrame
  })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    return subscribe({ el, alwaysOn, onFrame: (rect, vh, y) => latest.current(rect, vh, y) })
  }, [ref, alwaysOn])
}

/**
 * Write the element's traversal to its own `--t` each tick — the one number
 * a board's canvas pans by. Wide, fine-pointer, full-motion pages only; on
 * every other page `--t` is left alone and the CSS default of 0.5 holds the
 * canvas still.
 */
export function useTraversalVar(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || REDUCE || COARSE || !canMatch) return
    const wide = matchMedia('(min-width: 1024px)')
    let off: (() => void) | null = null
    let last = ''

    const apply = () => {
      off?.()
      off = null
      if (!wide.matches) {
        last = ''
        el.style.setProperty('--t', '0.5')
        return
      }
      off = subscribe({
        el,
        onFrame: (rect, vh) => {
          const t = traversal(rect, vh).toFixed(4)
          if (t === last) return
          last = t
          el.style.setProperty('--t', t)
        },
      })
    }

    apply()
    wide.addEventListener('change', apply)
    return () => {
      wide.removeEventListener('change', apply)
      off?.()
      el.style.removeProperty('--t')
    }
  }, [ref])
}
