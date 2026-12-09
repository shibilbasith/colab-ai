/* ------------------------------------------------------------------ *
 * The home rail: who you are working as, the search box, and the four
 * views the board list can be narrowed to.
 *
 * Every entry here is a filter over the one list the screen already
 * holds — no navigation, no second fetch.
 * ------------------------------------------------------------------ */

import { useState } from 'react'
import { useAuth } from '../../state/auth'
import { useTeams, type TeamSummary } from '../../state/teams'
import { PlanMeter } from '../billing/PlanMeter'
import { IconClose, IconDots, IconFolder, IconHome, IconPlus, IconSearch, IconShare, IconStar, IconUsers } from '../Icons'

export type View = 'home' | 'recent' | 'starred' | 'shared' | 'team'

/** Which team — and which of its folders, if one — the 'team' view shows. */
export interface Scope {
  teamId: string
  folderId: string | null
}

const VIEWS: { value: Exclude<View, 'team'>; label: string; icon: React.ReactNode }[] = [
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
  scope,
  onScope,
  onTeamSettings,
  onError,
}: {
  view: View
  onView: (view: View) => void
  query: string
  onQuery: (query: string) => void
  counts: Record<Exclude<View, 'team'>, number>
  onCreate: () => void
  scope: Scope | null
  onScope: (scope: Scope) => void
  onTeamSettings: (teamId: string) => void
  onError: (message: string) => void
}) {
  const user = useAuth((s) => s.user)

  return (
    <aside className="flex w-[260px] shrink-0 flex-col border-r border-[var(--color-line)] bg-[var(--color-surface)]">
      {/* -------------------------- the workspace ------------------------- */}
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--color-brand-500)] text-[12px] font-bold text-[var(--color-on-brand)]">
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
            className="group flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium text-[var(--color-ink-700)] transition hover:bg-[var(--color-shell)] data-[active=true]:bg-[var(--color-brand-50)] data-[active=true]:font-semibold data-[active=true]:text-[var(--color-brand-text)]"
          >
            <span className="shrink-0 text-[var(--color-ink-400)] group-data-[active=true]:text-[var(--color-brand-text)]">
              {item.icon}
            </span>
            <span className="flex-1 text-left">{item.label}</span>
            {counts[item.value as Exclude<View, 'team'>] > 0 && (
              <span className="tnum text-[11.5px] text-[var(--color-ink-400)]">
                {counts[item.value]}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* ------------------------------ teams ----------------------------- */}
      <Teams view={view} scope={scope} onScope={onScope} onTeamSettings={onTeamSettings} onError={onError} />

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
        placeholder="Search boards and what’s on them"
        aria-label="Search boards and their contents"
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

/* ------------------------------- teams -------------------------------- */

const rowClass =
  'group flex w-full items-center gap-2 rounded-xl px-2.5 py-[7px] text-left text-[13px] font-medium text-[var(--color-ink-700)] transition hover:bg-[var(--color-shell)] data-[active=true]:bg-[var(--color-brand-50)] data-[active=true]:font-semibold data-[active=true]:text-[var(--color-brand-text)]'

function Teams({
  view,
  scope,
  onScope,
  onTeamSettings,
  onError,
}: {
  view: View
  scope: Scope | null
  onScope: (scope: Scope) => void
  onTeamSettings: (teamId: string) => void
  onError: (message: string) => void
}) {
  const teams = useTeams((s) => s.teams)
  const createTeam = useTeams((s) => s.createTeam)
  const [naming, setNaming] = useState(false)

  const add = async (name: string) => {
    setNaming(false)
    if (!name.trim()) return
    try {
      const id = await createTeam(name.trim())
      onScope({ teamId: id, folderId: null })
    } catch {
      onError('Could not create the team.')
    }
  }

  return (
    <div className="thin-scroll mt-6 min-h-0 overflow-y-auto px-3">
      <div className="flex items-center justify-between px-2.5 pb-2">
        <p className="menu-label">Teams</p>
        <button
          onClick={() => setNaming(true)}
          title="New team"
          aria-label="New team"
          className="grid h-6 w-6 place-items-center rounded-md text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
        >
          <IconPlus size={14} />
        </button>
      </div>

      {naming && <NameInput placeholder="Team name" onDone={(name) => void add(name)} />}

      {teams?.length === 0 && !naming && (
        <button
          onClick={() => setNaming(true)}
          className="w-full rounded-xl border border-dashed border-[var(--color-line)] px-3 py-3 text-left transition hover:border-[var(--color-line-strong)]"
        >
          <span className="flex items-center gap-2 text-[12px] font-medium text-[var(--color-ink-500)]">
            <IconUsers size={15} /> Start a team
          </span>
          <span className="mt-1 block text-[11.5px] leading-relaxed text-[var(--color-ink-400)]">
            A shared place for boards: everyone in it sees them all, sorted into folders.
          </span>
        </button>
      )}

      <nav className="flex flex-col gap-0.5">
        {teams?.map((team) => (
          <TeamRow
            key={team.id}
            team={team}
            active={view === 'team' && scope?.teamId === team.id ? scope : null}
            onScope={onScope}
            onSettings={() => onTeamSettings(team.id)}
            onError={onError}
          />
        ))}
      </nav>
    </div>
  )
}

function TeamRow({
  team,
  active,
  onScope,
  onSettings,
  onError,
}: {
  team: TeamSummary
  active: Scope | null
  onScope: (scope: Scope) => void
  onSettings: () => void
  onError: (message: string) => void
}) {
  const { createFolder, renameFolder, deleteFolder } = useTeams.getState()
  const [naming, setNaming] = useState(false)
  const open = !!active

  const guard = (fn: () => Promise<unknown>, message: string) => () => void fn().catch(() => onError(message))

  return (
    <div>
      <div className="flex items-center" data-active={open && !active?.folderId}>
        <button
          className={rowClass}
          data-active={open && !active?.folderId}
          onClick={() => onScope({ teamId: team.id, folderId: null })}
        >
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[var(--color-ink-900)] text-[9.5px] font-bold text-[var(--color-on-ink)]">
            {team.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 truncate">{team.name}</span>
          {team.plan === 'team' && (
            <span className="rounded-full bg-[var(--color-brand-500)] px-1.5 text-[9.5px] font-bold text-[var(--color-on-brand)]">TEAM</span>
          )}
          <span className="tnum text-[11.5px] text-[var(--color-ink-400)]">{team.boards || ''}</span>
        </button>
        <button
          onClick={onSettings}
          title="Team settings"
          aria-label={`Settings for ${team.name}`}
          className="ml-0.5 grid h-7 w-6 shrink-0 place-items-center rounded-md text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
        >
          <IconDots size={14} />
        </button>
      </div>

      {open && (
        <div className="mt-0.5 ml-4 flex flex-col gap-0.5 border-l border-[var(--color-line)] pl-2">
          {team.folders.map((folder) => (
            <div key={folder.id} className="group/folder flex items-center">
              <button
                className={rowClass}
                data-active={active?.folderId === folder.id}
                onClick={() => onScope({ teamId: team.id, folderId: folder.id })}
                onDoubleClick={() => {
                  const name = window.prompt('Rename folder', folder.name)?.trim()
                  if (name && name !== folder.name) guard(() => renameFolder(folder.id, name), 'Could not rename the folder.')()
                }}
                title="Double-click to rename"
              >
                <IconFolder size={15} className="shrink-0 text-[var(--color-ink-400)]" />
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
              </button>
              <button
                title="Remove folder — its boards stay in the team"
                aria-label={`Remove folder ${folder.name}`}
                className="ml-0.5 grid h-7 w-6 shrink-0 place-items-center rounded-md text-[var(--color-ink-400)] opacity-0 transition group-hover/folder:opacity-100 hover:bg-[var(--color-shell)] hover:text-rose-500"
                onClick={guard(async () => {
                  await deleteFolder(folder.id)
                  if (active?.folderId === folder.id) onScope({ teamId: team.id, folderId: null })
                }, 'Could not remove the folder.')}
              >
                <IconClose size={12} />
              </button>
            </div>
          ))}
          {naming ? (
            <NameInput
              placeholder="Folder name"
              onDone={(name) => {
                setNaming(false)
                if (name.trim())
                  guard(async () => onScope({ teamId: team.id, folderId: await createFolder(team.id, name.trim()) }), 'Could not create the folder.')()
              }}
            />
          ) : (
            <button className={`${rowClass} text-[12px] !font-normal text-[var(--color-ink-400)]`} onClick={() => setNaming(true)}>
              <IconPlus size={13} className="shrink-0" /> New folder
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** An inline name field: Enter or blur keeps it, Escape drops it. */
function NameInput({ placeholder, onDone }: { placeholder: string; onDone: (name: string) => void }) {
  return (
    <input
      autoFocus
      placeholder={placeholder}
      maxLength={120}
      className="mb-1 w-full rounded-lg border border-[var(--color-brand-400)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[12.5px] text-[var(--color-ink-900)] outline-none"
      onBlur={(e) => onDone(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          ;(e.target as HTMLInputElement).value = ''
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}
