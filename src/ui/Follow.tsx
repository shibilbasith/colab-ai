/* ------------------------------------------------------------------ *
 * Following someone: this camera shows what theirs shows.
 *
 * Each peer publishes the world rectangle on their screen as presence.
 * While `following` names one of them, their rectangle is fitted into this
 * viewport every time either side changes. The camera is written straight
 * to the store rather than through setCamera, because every camera action
 * of our own — a pan, a zoom, a fit — clears `following`, and that is the
 * whole "move to stop" rule.
 * ------------------------------------------------------------------ */

import { useEffect } from 'react'
import { onColor } from '../lib/colors'
import { useStore } from '../state/store'
import type { Camera, ViewRect } from '../types'

/** Frame `view` in a viewport of `w` × `h`, centred, keeping all of it visible. */
export function cameraFor(view: ViewRect, w: number, h: number): Camera {
  const zoom = Math.min(8, Math.max(0.05, Math.min(w / view.w, h / view.h)))
  return {
    x: view.x + view.w / 2 - w / 2 / zoom,
    y: view.y + view.h / 2 - h / 2 / zoom,
    zoom,
  }
}

/** Keeps the camera on the followed peer. Mounted once per board. */
export function useFollowCamera() {
  useEffect(() => {
    const track = () => {
      const { following, peers, viewport, camera } = useStore.getState()
      if (!following) return
      const view = peers[following]?.view
      if (!view) return
      const next = cameraFor(view, viewport.w, viewport.h)
      if (
        Math.abs(next.x - camera.x) < 0.5 &&
        Math.abs(next.y - camera.y) < 0.5 &&
        Math.abs(next.zoom - camera.zoom) < 0.001
      ) {
        return
      }
      useStore.setState({ camera: next })
    }
    track()
    return useStore.subscribe((state, prev) => {
      if (state.following !== prev.following || state.peers !== prev.peers || state.viewport !== prev.viewport) {
        track()
      }
    })
  }, [])
}

/** The coloured edge that says whose eyes you are looking through. */
export function FollowFrame() {
  const peer = useStore((s) => (s.following ? s.peers[s.following] : undefined))
  const stop = useStore((s) => s.setFollowing)
  if (!peer) return null

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[25]"
      style={{ boxShadow: `inset 0 0 0 3px ${peer.color}` }}
      aria-live="polite"
    >
      <div
        className="pointer-events-auto absolute bottom-[72px] left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full py-1 pr-1 pl-3 text-[12px] font-semibold shadow-[var(--shadow-island)]"
        style={{ background: peer.color, color: onColor(peer.color) }}
        data-interactive
      >
        Following {peer.name}
        <button
          className="rounded-full px-2 py-0.5 text-[11.5px] font-semibold transition"
          style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)' }}
          onClick={() => stop(null)}
        >
          Stop
        </button>
      </div>
    </div>
  )
}
