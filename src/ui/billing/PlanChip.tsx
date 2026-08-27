/* The plan a person is on, in the header. Clicking it is how you get to the
 * pricing card without having hit a limit first. */

import { useBilling } from '../../state/billing'
import { IconCrown } from '../Icons'

export function PlanChip() {
  const summary = useBilling((s) => s.summary)
  const openUpgrade = useBilling((s) => s.openUpgrade)

  // Nothing loaded yet: leave the space empty rather than claim a plan.
  if (!summary) return null

  if (summary.plan === 'pro') {
    return (
      <button className="premium-chip" onClick={() => openUpgrade()} title="Manage your subscription">
        <IconCrown size={12} />
        Premium
      </button>
    )
  }

  return (
    <button
      onClick={() => openUpgrade()}
      className="rounded-full bg-[var(--color-shell)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--color-ink-500)] transition hover:text-[var(--color-ink-900)]"
      title="See what Premium adds"
    >
      Free plan
    </button>
  )
}
