import type { CSSProperties } from 'react'
import { CANVAS_TOKENS, type CanvasTokens } from '../lib/theme'
import { useStore } from '../state/store'

const BASE = 20

/**
 * Infinite backdrop drawn with CSS gradients so it costs nothing to scroll.
 * The spacing steps through powers of two as you zoom, which keeps the mesh
 * visually constant instead of dissolving into moiré.
 */
export function GridBackground() {
  const camera = useStore((s) => s.camera)
  const pattern = useStore((s) => s.canvasPattern)
  const theme = useStore((s) => s.resolvedTheme)
  const tokens = CANVAS_TOKENS[theme]
  // Light marks on a dark canvas need less opacity to read as the same mesh.
  const strength = theme === 'dark' ? 0.7 : 1

  if (pattern === 'plain') return <div className="absolute inset-0 bg-[var(--color-canvas)]" />

  let step = BASE * camera.zoom
  while (step < 14) step *= 2
  while (step > 90) step /= 2

  const major = step * 5
  // Fade the mesh out as the cells crowd together, so a zoomed-out board
  // does not turn into a flat wash of ink.
  const k = Math.min(1, Math.max(0.35, (step - 12) / 26)) * strength

  return (
    <div
      className="absolute inset-0 bg-[var(--color-canvas)]"
      style={{
        ...(pattern === 'dots' ? dotted(tokens, step, major, k) : ruled(tokens, step, major, k)),
        backgroundPosition: `${-camera.x * camera.zoom}px ${-camera.y * camera.zoom}px`,
      }}
    />
  )
}

function ruled(tokens: CanvasTokens, step: number, major: number, k: number): CSSProperties {
  return {
    backgroundImage: `
      linear-gradient(to right, rgba(${tokens.gridMajor},${0.055 * k}) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(${tokens.gridMajor},${0.055 * k}) 1px, transparent 1px),
      linear-gradient(to right, rgba(${tokens.gridMinor},${0.028 * k}) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(${tokens.gridMinor},${0.028 * k}) 1px, transparent 1px)
    `,
    backgroundSize: `${major}px ${major}px, ${major}px ${major}px, ${step}px ${step}px, ${step}px ${step}px`,
  }
}

/**
 * Dots lay down far less ink than lines at the same alpha, so they run much
 * darker to read as the same weight of mesh. Both layers share one origin:
 * the major tile is five cells across, so its centre lands exactly on a minor
 * centre and the emphasis stacks instead of ringing.
 */
function dotted(tokens: CanvasTokens, step: number, major: number, k: number): CSSProperties {
  const r = Math.min(1.5, Math.max(0.8, step / 30))
  const R = r + 0.5
  return {
    backgroundImage: `
      radial-gradient(circle at center, rgba(${tokens.gridMajor},${0.34 * k}) ${R}px, transparent ${R + 0.7}px),
      radial-gradient(circle at center, rgba(${tokens.gridMinor},${0.27 * k}) ${r}px, transparent ${r + 0.7}px)
    `,
    backgroundSize: `${major}px ${major}px, ${step}px ${step}px`,
  }
}
