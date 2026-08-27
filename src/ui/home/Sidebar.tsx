/* ------------------------------------------------------------------ *
 * The home rail: who you are working as, the search box, and the four
 * views the board list can be narrowed to.
 *
 * Every entry here is a filter over the one list the screen already
 * holds — no navigation, no second fetch.
 * ------------------------------------------------------------------ */

import { useAuth } from '../../state/auth'
import { PlanMeter } from '../billing/PlanMeter'
import { IconClose, IconFolder, IconHome, IconPlus, IconSearch, IconShare, IconStar } from '../Icons'

export type View = 'home' | 'recent' | 'starred' | 'shared'

const VIEWS: { value: View; label: string; icon: React.ReactNode }[] = [
  { value: 'home', label: 'Home', icon: <IconHome size={17} /> },
  { value: 'recent', label: 'Recent', icon: <ClockGlyph /> },
  { value: 'starred', label: 'Starred', icon: <IconStar size={17} /> },
  { value: 'shared', label: 'Shared with me', icon: <IconShare size={17} /> },
]

export function Sidebar({
  view,
  onView,
  query,
  onQuery,
  counts,
  onCreate,
}: {
  view: View
  onView: (view: View) => void
  query: string
  onQuery: (query: string) => void
  counts: Record<View, number>
  onCreate: () => void
}) {
  const user = useAuth((s) => s.user)

  return (
    <aside className="flex w-[260px] shrink-0 flex-col border-r border-[var(--color-line)] bg-[var(--color-surface)]">
      {/* -------------------------- the workspace ------------------------- */}
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--color-brand-500)] text-[12px] font-bold text-white">
          {(user?.name ?? '?').slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold text-[var(--color-ink-900)]">
            {user?.name ?? 'Your workspace'}
          </span>
          <span className="block truncate text-[11.5px] text-[var(--color-ink-400)]">
            {user?.email}
          </span>
        </span>
        <button
          onClick={onCreate}
          title="New board"
          aria-label="New board"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[var(--color-line)] text-[var(--color-ink-500)] transition hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink-900)]"
        >
          <IconPlus size={15} />
        </button>
      </div>

      {/* ----------------------------- search ----------------------------- */}
      <div className="px-3 pb-3">
        <SearchBox value={query} onChange={onQuery} />
      </div>

      {/* ------------------------------ views ----------------------------- */}
      <nav className="flex flex-col gap-0.5 px-3">
        {VIEWS.map((item) => (
          <button
            key={item.value}
            onClick={() => onView(item.value)}
            data-active={view === item.value}
            className="group flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium text-[var(--color-ink-700)] transition hover:bg-[var(--color-shell)] data-[active=true]:bg-[var(--color-brand-50)] data-[active=true]:font-semibold data-[active=true]:text-[var(--color-brand-600)]"
          >
            <span className="shrink-0 text-[var(--color-ink-400)] group-data-[active=true]:text-[var(--color-brand-500)]">
              {item.icon}
            </span>
            <span className="flex-1 text-left">{item.label}</span>
            {counts[item.value] > 0 && (
              <span className="tnum text-[11.5px] text-[var(--color-ink-400)]">
                {counts[item.value]}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* ----------------------------- spaces ----------------------------- */}
      <div className="mt-6 px-3">
        <p className="menu-label px-2.5 pb-2">Spaces</p>
        <div className="rounded-xl border border-dashed border-[var(--color-line)] px-3 py-3.5">
          <p className="flex items-center gap-2 text-[12px] font-medium text-[var(--color-ink-500)]">
            <IconFolder size={15} />
            No spaces yet
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--color-ink-400)]">
            Boards you share land in your list directly — grouping comes later.
          </p>
        </div>
      </div>

      <div className="flex-1" />

      <PlanMeter />
    </aside>
  )
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <IconSearch
        size={15}
        className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--color-ink-400)]"
      />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search boards"
        aria-label="Search boards"
        className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-shell)] py-[7px] pr-8 pl-8 text-[12.5px] text-[var(--color-ink-900)] outline-none transition placeholder:text-[var(--color-ink-400)] focus:border-[var(--color-brand-400)] focus:bg-[var(--color-surface)]"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--color-ink-400)] transition hover:text-[var(--color-ink-900)]"
        >
          <IconClose size={14} />
        </button>
      )}
    </div>
  )
}

function ClockGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.6V12l2.8 1.7" />
    </svg>
  )
}
