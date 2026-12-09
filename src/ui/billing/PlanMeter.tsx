/* ------------------------------------------------------------------ *
 * The sidebar's footer: how much of the plan is left.
 *
 * A meter rather than a sentence, because the number that matters — how many
 * boards remain — should be readable without being counted. On Premium there
 * is no ceiling to draw, so it says so and gets out of the way.
 * ------------------------------------------------------------------ */

import { boardsLeft, useBilling } from '../../state/billing'
import { IconCrown } from '../Icons'

export function PlanMeter() {
  const summary = useBilling((s) => s.summary)
  const openUpgrade = useBilling((s) => s.openUpgrade)

  if (!summary) return null

  if (summary.plan === 'pro') {
    return (
      <button
        onClick={() => openUpgrade()}
        className="mx-3 mb-4 flex w-[calc(100%-24px)] items-center gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-[var(--color-shell)]"
      >
        <IconCrown size={14} className="shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-semibold text-[var(--color-ink-900)]">Premium</span>
          <span className="block truncate text-[11px] text-[var(--color-ink-400)]">
            Unlimited boards · AI unlocked
          </span>
        </span>
      </button>
    )
  }

  const limit = summary.limits.boards
  const used = summary.usage.boards
  const left = boardsLeft(summary)
  const full = left === 0
  const aiLimit = summary.limits.ai ? summary.limits.aiPerMonth : 0
  const aiLeft = aiLimit === null ? null : Math.max(0, (aiLimit ?? 0) - summary.usage.ai)
  const aiLine =
    aiLeft === null ? 'AI included' : aiLimit ? `${aiLeft} AI command${aiLeft === 1 ? '' : 's'} left` : 'AI is locked'

  return (
    <div className="mx-3 mb-4 rounded-xl border border-[var(--color-line)] p-3">
      <p className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-semibold text-[var(--color-ink-900)]">Free plan</span>
        <span className="tnum text-[11px] text-[var(--color-ink-400)]">
          {used} / {limit}
        </span>
      </p>

      <div className="meter mt-2">
        <div
          className="meter-fill"
          data-full={full}
          style={{ width: `${limit ? Math.min(100, (used / limit) * 100) : 0}%` }}
        />
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-ink-400)]">
        {full
          ? 'You have used every board on the Free plan.'
          : `${left} board${left === 1 ? '' : 's'} left · ${aiLine}`}
      </p>

      <button
        onClick={() => openUpgrade()}
        className="premium-wash mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg py-[7px] text-[11.5px] font-semibold transition"
      >
        <IconCrown size={13} />
        Upgrade to Premium
      </button>
    </div>
  )
}
