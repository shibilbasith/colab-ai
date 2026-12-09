/** Excalidraw-flavoured stroke swatches. */
export const STROKE_SWATCHES = ['#1e1e1e', '#e03131', '#2f9e44', '#1971c2', '#f08c00']

/** Soft washes used as shape fills. */
export const FILL_SWATCHES = ['transparent', '#ffc9c9', '#b2f2bb', '#a5d8ff', '#ffec99']

/** Sticky-note paper colours, tuned to stay readable at low zoom. */
export const STICKY_COLORS = [
  '#FEF3C7',
  '#FFE4E6',
  '#DCFCE7',
  '#DBEAFE',
  '#EDE9FE',
  '#FFEDD5',
  '#F1F5F9',
]

/** Accent ramp shared by analytics blocks and charts. */
export const ACCENTS = {
  indigo: '#6366F1',
  violet: '#8B5CF6',
  blue: '#3B82F6',
  sky: '#0EA5E9',
  emerald: '#10B981',
  amber: '#F59E0B',
  rose: '#F43F5E',
  slate: '#64748B',
} as const

export type AccentName = keyof typeof ACCENTS

export const CHART_PALETTE = [
  ACCENTS.indigo,
  ACCENTS.sky,
  ACCENTS.emerald,
  ACCENTS.amber,
  ACCENTS.rose,
  ACCENTS.violet,
]

/** Distinct, legible cursor colours for collaborators. */
export const PEER_COLORS = [
  '#F43F5E',
  '#8B5CF6',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#14B8A6',
  '#6366F1',
]

export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * Black or white, whichever reads on `hex`. Peer colours are picked for being
 * distinct from one another rather than for carrying white text, and the brand
 * yellow carries none at all, so the label works it out from the fill.
 */
export function onColor(hex: string): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const l =
    0.2126 * lin(parseInt(full.slice(0, 2), 16)) +
    0.7152 * lin(parseInt(full.slice(2, 4), 16)) +
    0.0722 * lin(parseInt(full.slice(4, 6), 16))
  return l > 0.42 ? '#1f2430' : '#ffffff'
}

/** Colour name -> hex, for AI commands like "make it blue". */
export const COLOR_WORDS: Record<string, string> = {
  black: '#1e1e1e',
  grey: '#64748B',
  gray: '#64748B',
  red: '#e03131',
  rose: '#F43F5E',
  pink: '#EC4899',
  orange: '#F59E0B',
  amber: '#F59E0B',
  yellow: '#FEF3C7',
  green: '#2f9e44',
  emerald: '#10B981',
  teal: '#14B8A6',
  blue: '#1971c2',
  sky: '#0EA5E9',
  indigo: '#6366F1',
  purple: '#8B5CF6',
  violet: '#8B5CF6',
}
