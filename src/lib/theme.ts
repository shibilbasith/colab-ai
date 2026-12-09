/* ------------------------------------------------------------------ *
 * Theming.
 *
 * The document stores canonical (light) colours and never records a theme.
 * Everything dark happens at render time through the maps below, which means
 * two collaborators can sit in different themes and still be looking at the
 * same board — a stroke someone picks in dark mode is not white for everyone
 * else.
 *
 * Colours the app ships get an exact, hand-checked counterpart. Anything else
 * — a hex typed in, or one the AI chose — falls through to a perceptual
 * mapping in OKLCH so it still lands somewhere readable.
 * ------------------------------------------------------------------ */

export type Theme = 'light' | 'dark' | 'system'
export type Resolved = 'light' | 'dark'

const STORAGE_KEY = 'colab-ai:theme'

/* ----------------------------- OKLCH bridge ---------------------------- */

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255,
  ]
}

function toOklch(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map(toLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI]
}

function fromOklch(L: number, C: number, hDeg: number): string {
  const h = (hDeg * Math.PI) / 180
  const a = C * Math.cos(h)
  const b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(v))) * 255))
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/**
 * Perceptual fallback for a colour the app does not ship a pair for.
 * Greys flip across the lightness axis; hues are lifted into the band that
 * stays legible on a dark surface without glowing.
 */
function derivedDark(hex: string): string {
  const [L, C, h] = toOklch(hex)
  if (C < 0.035) return fromOklch(Math.min(0.95, 0.97 - L * 0.86), C, h)
  return fromOklch(Math.min(0.7, Math.max(0.56, L)), Math.min(C, 0.19), h)
}

/* ------------------------------ exact pairs ---------------------------- */

/**
 * Categorical chart series. Same slot order in both modes so a chart keeps its
 * identity when the theme flips; indigo, rose and violet already sit inside the
 * dark lightness band, so only sky, emerald and amber are restepped.
 *
 * Validated with the data-viz palette checker: light passes every gate; dark
 * passes lightness, chroma, normal-vision (ΔE 15.1) and 3:1 contrast, with CVD
 * separation at ΔE 7.0 — inside the 6–8 band that is legal only alongside
 * secondary encoding, which every chart here carries (a legend for two or more
 * series, direct labels on peaks and line ends, and 2px surface gaps).
 */
export const SERIES_LIGHT = ['#6366F1', '#0EA5E9', '#10B981', '#F59E0B', '#F43F5E', '#8B5CF6']
export const SERIES_DARK = ['#6366F1', '#179DDD', '#14AC78', '#AD6F0F', '#F43F5E', '#8B5CF6']

/** Named accents used by analytics blocks, keyed by their light value. */
const ACCENT_PAIRS: Record<string, string> = {
  '#6366F1': '#6366F1',
  '#8B5CF6': '#8B5CF6',
  '#3B82F6': '#5B92F7',
  '#0EA5E9': '#179DDD',
  '#10B981': '#14AC78',
  '#F59E0B': '#AD6F0F',
  '#F43F5E': '#F43F5E',
  '#64748B': '#8A93A3',
}

/** Excalidraw-style stroke swatches. */
const STROKE_PAIRS: Record<string, string> = {
  '#1e1e1e': '#E3E5EC',
  '#33383f': '#C6CAD4',
  '#e03131': '#FF8A8A',
  '#2f9e44': '#5FD08A',
  '#1971c2': '#6FB6F5',
  '#f08c00': '#F5B547',
  '#b08600': '#ffd95c',
}

/** Shape fills — washes in light, deep tints in dark. */
const FILL_PAIRS: Record<string, string> = {
  '#ffc9c9': '#5A2B2B',
  '#b2f2bb': '#204A31',
  '#a5d8ff': '#1C3A5E',
  '#ffec99': '#4C4318',
}

/** Sticky paper. */
const STICKY_PAIRS: Record<string, string> = {
  '#FEF3C7': '#4A3B12',
  '#FFE4E6': '#4C2028',
  '#DCFCE7': '#17402B',
  '#DBEAFE': '#17324F',
  '#EDE9FE': '#302653',
  '#FFEDD5': '#4A2F16',
  '#F1F5F9': '#2A2E36',
}

const ALL_PAIRS: Record<string, string> = {
  ...ACCENT_PAIRS,
  ...STROKE_PAIRS,
  ...FILL_PAIRS,
  ...STICKY_PAIRS,
}

// Series slots map by position, so a restepped hue resolves to its own pair.
SERIES_LIGHT.forEach((hex, i) => {
  ALL_PAIRS[hex.toLowerCase()] = SERIES_DARK[i]
})

const LOOKUP = new Map(Object.entries(ALL_PAIRS).map(([k, v]) => [k.toLowerCase(), v]))
const derivedCache = new Map<string, string>()

/** Map a stored (canonical, light) colour into the active theme. */
export function themed(hex: string, resolved: Resolved): string {
  if (resolved === 'light') return hex
  if (!hex || hex === 'transparent' || !hex.startsWith('#')) return hex
  const key = hex.toLowerCase()
  const exact = LOOKUP.get(key)
  if (exact) return exact
  let derived = derivedCache.get(key)
  if (!derived) {
    derived = derivedDark(hex)
    derivedCache.set(key, derived)
  }
  return derived
}

/** Ink that sits *on* a sticky note or a filled shape. */
export const onPaper = (resolved: Resolved) => (resolved === 'dark' ? '#E7E9F0' : '#1f2430')

/* ------------------------------ chart tokens --------------------------- */

export interface ChartTokens {
  primary: string
  secondary: string
  muted: string
  surface: string
  grid: string
  series: string[]
}

export const CHART_TOKENS: Record<Resolved, ChartTokens> = {
  light: {
    primary: '#191714',
    secondary: '#726d63',
    muted: '#9b9689',
    surface: '#ffffff',
    grid: '#f0efe7',
    series: SERIES_LIGHT,
  },
  dark: {
    primary: '#f2f0ea',
    secondary: '#a29d92',
    muted: '#7d786e',
    surface: '#211f1b',
    grid: '#322f29',
    series: SERIES_DARK,
  },
}

/* ------------------------------- canvas -------------------------------- */

export interface CanvasTokens {
  /** Grid line colours, major then minor. */
  gridMajor: string
  gridMinor: string
  /** Backdrop behind an arrow label so the line does not run through it. */
  labelKnockout: string
  /** Selection chrome — the frame, its handles, the marquee, the hover dash.
      Ink rather than the brand yellow, so it holds against pale artwork. */
  brand: string
  snapGuide: string
  frameBorder: string
}

export const CANVAS_TOKENS: Record<Resolved, CanvasTokens> = {
  light: {
    gridMajor: '25,23,20',
    gridMinor: '25,23,20',
    labelKnockout: '#ffffff',
    brand: '#191714',
    snapGuide: '#f4761f',
    frameBorder: '#dedbcf',
  },
  dark: {
    gridMajor: '214,209,198',
    gridMinor: '214,209,198',
    labelKnockout: '#211f1b',
    brand: '#f2f0ea',
    snapGuide: '#f59e4b',
    frameBorder: '#443f37',
  },
}

/* ------------------------------ preference ----------------------------- */

export function loadTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  } catch {
    /* private mode — fall back to following the OS */
  }
  return 'system'
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    /* nothing to do; the choice just will not persist */
  }
}

export const systemPrefersDark = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches

export const resolveTheme = (theme: Theme): Resolved =>
  theme === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : theme

/** Stamp the choice on <html>. `system` leaves no stamp so the media query wins. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement
  if (theme === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', theme)
  root.style.colorScheme = resolveTheme(theme)
}

/** Watch the OS preference; only meaningful while the choice is `system`. */
export function watchSystemTheme(onChange: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => {}
  const query = matchMedia('(prefers-color-scheme: dark)')
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
