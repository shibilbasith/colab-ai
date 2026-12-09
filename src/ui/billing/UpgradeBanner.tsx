/* ------------------------------------------------------------------ *
 * The strip across the top of the home screen for anyone on Free.
 *
 * It leads with whatever is actually pinching — no boards left, or a few —
 * so it reads as information rather than an advert. Dismissing it holds for
 * the rest of the tab's session; the sidebar meter is still there after.
 * ------------------------------------------------------------------ */

import { useState } from 'react'
import { boardsLeft, useBilling } from '../../state/billing'
import { IconClose, IconCrown } from '../Icons'

const DISMISS_KEY = 'colab-ai:upgrade-banner-dismissed'

export function UpgradeBanner() {
  const summary = useBilling((s) => s.summary)
  const openUpgrade = useBilling((s) => s.openUpgrade)
  const [dismissed, setDismissed] = useState(readDismissed)

  // Nothing loaded yet, or already Premium: nothing to say.
  if (!summary || summary.plan === 'pro' || dismissed) return null

  const left = boardsLeft(summary)
  const message =
    left === 0
      ? 'You have used every board on the Free plan.'
      : left !== null && left <= 1
        ? `${left} board left on the Free plan.`
        : 'You are on the Free plan.'

  const dismiss = () => {
    setDismissed(true)
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // Storage refused: it stays hidden until the next load, which is fine.
    }
  }

  return (
    <div
      role="region"
      aria-label="Upgrade to Premium"
      className="premium-wash flex h-10 shrink-0 items-center justify-center gap-3 px-10 text-[12.5px] relative"
    >
      <IconCrown size={14} className="shrink-0" />
      <p className="min-w-0 truncate">
        <span className="font-semibold">{message}</span>
        <span className="on-wash-dim hidden sm:inline">
          {' '}
          Upgrade for unlimited boards and the AI assistant.
        </span>
      </p>
      <button
        onClick={() => openUpgrade()}
        className="on-wash-tint shrink-0 rounded-full px-3 py-1 text-[11.5px] font-semibold transition hover:opacity-85"
      >
        Upgrade
      </button>
      <button
        onClick={dismiss}
        aria-label="Dismiss"
        title="Dismiss"
        className="on-wash-dim absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 transition hover:opacity-100"
      >
        <IconClose size={14} />
      </button>
    </div>
  )
}

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}
