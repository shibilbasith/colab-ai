import { useEffect, useRef } from 'react'

/**
 * Focus an input that mounts in the middle of a click.
 *
 * React flushes state between pointerdown and click, so a field created by a
 * canvas click is born just in time for the click itself to hand focus back to
 * the (unfocusable) canvas. Re-asserting across the next frame fixes it without
 * fighting the user if they deliberately click elsewhere.
 */
export function useAutoFocus<T extends HTMLInputElement | HTMLTextAreaElement>() {
  const ref = useRef<T>(null)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const grab = () => {
      if (document.activeElement === node) return
      node.focus({ preventScroll: true })
      const end = node.value.length
      node.setSelectionRange?.(end, end)
    }
    grab()
    const raf = requestAnimationFrame(grab)
    const timer = window.setTimeout(grab, 80)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
    }
  }, [])

  return ref
}
