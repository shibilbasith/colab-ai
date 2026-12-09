/* ------------------------------------------------------------------ *
 * Holding still.
 *
 * Blocks lay their ink down on mount — a chart draws itself in. That is
 * right on the board and wrong everywhere the tree is rendered to be
 * captured rather than watched, because a picture taken while a stroke is
 * still arriving is a picture of half a stroke.
 *
 * The export wraps its render in this; blocks that animate ask for it.
 * ------------------------------------------------------------------ */

import { createContext, useContext, type ReactNode } from 'react'

const Context = createContext(false)

/** True when this tree is being rendered for an image rather than the screen. */
export const useStaticRender = () => useContext(Context)

export function StaticRender({ value, children }: { value: boolean; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>
}
