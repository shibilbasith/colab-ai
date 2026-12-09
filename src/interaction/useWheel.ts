import { useEffect } from 'react'
import { useStore } from '../state/store'

/**
 * Trackpad-first navigation: two-finger scroll pans, pinch (which arrives as
 * ctrl+wheel) zooms around the pointer, and a mouse wheel zooms because that
 * is what people expect from a canvas.
 */
export function useWheel(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = ref.current
    if (!node) return

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const s = useStore.getState()
      const rect = node.getBoundingClientRect()
      const anchor = { x: e.clientX - rect.left, y: e.clientY - rect.top }

      if (e.ctrlKey || e.metaKey) {
        // deltaY is in pixels for pinch, lines for some mice — normalise.
        const scale = Math.exp(-e.deltaY * 0.01)
        s.zoomBy(scale, anchor)
        return
      }

      const factor = e.deltaMode === 1 ? 16 : 1
      const dx = (e.shiftKey ? e.deltaY : e.deltaX) * factor
      const dy = (e.shiftKey ? 0 : e.deltaY) * factor
      useStore.setState({
        camera: { ...s.camera, x: s.camera.x + dx / s.camera.zoom, y: s.camera.y + dy / s.camera.zoom },
        following: null,
      })
    }

    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [ref])
}
