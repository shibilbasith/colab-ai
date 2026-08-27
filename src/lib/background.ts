/* ------------------------------------------------------------------ *
 * Canvas backdrop.
 *
 * Personal, like the theme: the board never records which mesh you are
 * looking through, so two collaborators can sit on a grid and a dot
 * lattice and still be editing the same document.
 * ------------------------------------------------------------------ */

export type CanvasPattern = 'grid' | 'dots' | 'plain'

/** The two patterns `'` cycles back to; `plain` is the off state. */
export type DrawnPattern = Exclude<CanvasPattern, 'plain'>

const STORAGE_KEY = 'colab-ai:background'

const isPattern = (v: unknown): v is CanvasPattern =>
  v === 'grid' || v === 'dots' || v === 'plain'

export function loadPattern(): CanvasPattern {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (isPattern(stored)) return stored
  } catch {
    /* private mode — fall back to the default mesh */
  }
  return 'grid'
}

export function savePattern(pattern: CanvasPattern) {
  try {
    localStorage.setItem(STORAGE_KEY, pattern)
  } catch {
    /* nothing to do; the choice just will not persist */
  }
}
