/* ------------------------------------------------------------------ *
 * The door to the AI command bar.
 *
 * Every way in goes through here — the toolbar button, ⌘/, anything added
 * later — so "AI is a Premium feature" is one decision rather than a check
 * repeated at each entry point and eventually forgotten at one of them.
 * ------------------------------------------------------------------ */

import { useBilling } from '../state/billing'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'

/**
 * Locked by the plan: open the pricing card instead of the command bar.
 *
 * A quota lock is deliberately not handled here. That account did buy the
 * feature and has simply spent the month's allowance — there is nothing to
 * sell them, so the bar opens as usual and says when it comes back.
 */
function sellInstead(): boolean {
  const lock = useStore.getState().aiLock
  if (lock?.reason !== 'plan') return false

  // Re-read in the background: the card is about to quote a price, and a
  // summary fetched when the board loaded may be minutes old.
  void useBilling.getState().load(true)
  useBilling.getState().openUpgrade(lock.message)
  return true
}

/** The toolbar button: opens the bar, or the pricing card. */
export const askAi = () => {
  if (!sellInstead()) useTransient.getState().toggleAi()
}

/** ⌘/ — always reveals rather than toggles, so the shortcut cannot close it. */
export const revealAi = () => {
  if (!sellInstead()) useTransient.getState().setAiOpen(true)
}
