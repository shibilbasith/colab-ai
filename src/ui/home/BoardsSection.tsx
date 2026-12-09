/* ------------------------------------------------------------------ *
 * The board list itself — the filter bar, and the rows or cards beneath it.
 *
 * Filtering and sorting happen here over the one array the screen already
 * fetched: the list is small by definition (you are a member of every board
 * on it), so a round trip per filter change would buy nothing.
 * ------------------------------------------------------------------ */

import { useState } from 'react'
import { relativeTime } from '../../lib/format'
import {
  IconBoard,
  IconDots,
  IconFolder,
  IconLink,
  IconPlus,
  IconRename,
  IconStar,
  IconStarSolid,
  IconTrash,
  IconUsers,
} from '../Icons'
import { useTeams, type TeamSummary } from '../../state/teams'
import { AvatarStack } from './Avatar'
import { MenuItem, MenuPanel, Select, useDismiss } from './Menu'
import { HIT_LABEL } from '../../lib/searchtext'
import { dayLabel, type BoardMatch, type BoardSummary } from './types'

export type Owner = 'anyone' | 'me' | 'others'
export type Sort = 'opened' | 'modified' | 'name'
export type Layout = 'list' | 'grid'

const OWNERS: { value: Owner; label: string }[] = [
  { value: 'anyone', label: 'Owned by anyone' },
  { value: 'me', label: 'Owned by me' },
  { value: 'others', label: 'Owned by others' },
]

const SORTS: { value: Sort; label: string }[] = [
  { value: 'opened', label: 'Last opened' },
  { value: 'modified', label: 'Last modified' },
  { value: 'name', label: 'Alphabetically' },
]

export interface RowProps {
  boards: BoardSummary[]
  /** Set while searching: where each board matched, to show under its name. */
  matches?: Map<string, BoardMatch> | null
  starred: string[]
  openedAt: Record<string, number>
  onOpen: (board: BoardSummary) => void
  onStar: (board: BoardSummary) => void
  onRename: (board: BoardSummary) => void
  onCopyLink: (board: BoardSummary) => void
  onDelete: (board: BoardSummary) => void
  onMove: (board: BoardSummary, patch: { folderId?: string | null; teamId?: string | null }) => void
}

export function BoardsSection({
  title,
  boards,
  total,
  owner,
  onOwner,
  sort,
  onSort,
  layout,
  onLayout,
  onCreate,
  loading,
  ...rows
}: RowProps & {
  title: string
  total: number
  owner: Owner
  onOwner: (owner: Owner) => void
  sort: Sort
  onSort: (sort: Sort) => void
  layout: Layout
  onLayout: (layout: Layout) => void
  onCreate: () => void
  loading: boolean
}) {
  return (
    <section className="mt-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-[var(--color-ink-900)]">{title}</h2>
        <button
          onClick={onCreate}
          className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] px-3 py-[7px] text-[12.5px] font-medium text-[var(--color-ink-700)] transition hover:border-[var(--color-line-strong)] hover:bg-[var(--color-surface)]"
        >
          <IconPlus size={14} />
          Create new
        </button>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        <span className="text-[12.5px] text-[var(--color-ink-400)]">Filter by</span>
        <Select value={owner} options={OWNERS} onChange={onOwner} />
        <span className="ml-1 text-[12.5px] text-[var(--color-ink-400)]">Sort by</span>
        <Select value={sort} options={SORTS} onChange={onSort} width={150} />

        <div className="ml-auto flex items-center gap-0.5 rounded-lg border border-[var(--color-line)] p-0.5">
          <LayoutButton active={layout === 'grid'} onClick={() => onLayout('grid')} label="Grid view">
            <GridGlyph />
          </LayoutButton>
          <LayoutButton active={layout === 'list'} onClick={() => onLayout('list')} label="List view">
            <ListGlyph />
          </LayoutButton>
        </div>
      </div>

      {loading ? (
        <Skeleton layout={layout} />
      ) : boards.length === 0 ? (
        <Empty filtered={total > 0} onCreate={onCreate} />
      ) : layout === 'list' ? (
        <BoardTable boards={boards} {...rows} />
      ) : (
        <BoardCards boards={boards} {...rows} />
      )}
    </section>
  )
}

/* -------------------------------- list --------------------------------- */

function BoardTable({ boards, starred, openedAt, onOpen, matches, ...actions }: RowProps) {
  return (
    <div className="mt-4">
      <div className="grid grid-cols-[minmax(0,1fr)_140px_130px_150px_72px] items-center gap-3 border-b border-[var(--color-line)] px-3 pb-2.5 text-[11.5px] font-medium text-[var(--color-ink-400)]">
        <span>Name</span>
        <span>Online users</span>
        <span>Last opened</span>
        <span>Owner</span>
        <span />
      </div>

      <ul>
        {boards.map((board) => (
          <li key={board.id}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => onOpen(board)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen(board)}
              className="grid cursor-pointer grid-cols-[minmax(0,1fr)_140px_130px_150px_72px] items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-[var(--color-surface)]"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--color-brand-50)] text-[var(--color-brand-text)]">
                  <IconBoard size={18} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-semibold text-[var(--color-ink-900)]">
                    {board.name}
                  </span>
                  {matches?.get(board.id)?.hits.length ? (
                    <MatchLine match={matches.get(board.id)!} />
                  ) : (
                    <span className="block truncate text-[11.5px] text-[var(--color-ink-400)]">
                      Modified by {board.owner.name}, {dayLabel(new Date(board.updatedAt).getTime())}
                    </span>
                  )}
                </span>
              </span>

              <span>
                {board.online.length > 0 ? (
                  <AvatarStack people={board.online} />
                ) : (
                  <span className="text-[12px] text-[var(--color-ink-300)]">—</span>
                )}
              </span>

              <span className="text-[12.5px] text-[var(--color-ink-500)]">
                {dayLabel(openedAt[board.id])}
              </span>

              <span className="truncate text-[12.5px] text-[var(--color-ink-500)]">
                {board.role === 'owner' ? 'You' : board.owner.name}
              </span>

              <span className="flex items-center justify-end gap-0.5">
                <StarButton starred={starred.includes(board.id)} onClick={() => actions.onStar(board)} />
                <RowMenu board={board} {...actions} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* -------------------------------- grid --------------------------------- */

function BoardCards({ boards, starred, openedAt, onOpen, matches, ...actions }: RowProps) {
  return (
    <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {boards.map((board) => (
        <li key={board.id}>
          <div
            role="button"
            tabIndex={0}
            onClick={() => onOpen(board)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen(board)}
            className="island-solid group flex h-full cursor-pointer flex-col rounded-2xl border border-[var(--color-line)] transition hover:border-[var(--color-line-strong)] hover:shadow-[var(--shadow-card)]"
          >
            <span className="relative grid h-[112px] place-items-center rounded-t-2xl border-b border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-brand-400)]">
              <IconBoard size={30} />
              <span className="absolute top-2 right-2 opacity-0 transition group-hover:opacity-100">
                <StarButton starred={starred.includes(board.id)} onClick={() => actions.onStar(board)} />
              </span>
              {starred.includes(board.id) && (
                <span className="absolute top-2 right-2 text-[var(--color-brand-text)] group-hover:opacity-0">
                  <IconStarSolid size={16} />
                </span>
              )}
            </span>

            <span className="flex min-w-0 flex-1 items-start gap-2 px-3.5 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold text-[var(--color-ink-900)]">
                  {board.name}
                </span>
                {matches?.get(board.id)?.hits.length ? (
                  <MatchLine match={matches.get(board.id)!} />
                ) : (
                  <span className="block truncate text-[11.5px] text-[var(--color-ink-400)]">
                    {board.role === 'owner' ? 'You' : board.owner.name} ·{' '}
                    {relativeTime(new Date(board.updatedAt).getTime())}
                  </span>
                )}
                <span className="mt-2 flex h-[26px] items-center">
                  {board.online.length > 0 ? (
                    <AvatarStack people={board.online} size={24} />
                  ) : (
                    <span className="text-[11.5px] text-[var(--color-ink-300)]">
                      {openedAt[board.id]
                        ? `Opened ${dayLabel(openedAt[board.id]).toLowerCase()}`
                        : 'Not opened here yet'}
                    </span>
                  )}
                </span>
              </span>
              <RowMenu board={board} {...actions} />
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------- pieces -------------------------------- */

function StarButton({ starred, onClick }: { starred: boolean; onClick: () => void }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      aria-label={starred ? 'Remove star' : 'Star this board'}
      aria-pressed={starred}
      className={`grid h-7 w-7 place-items-center rounded-lg transition hover:bg-[var(--color-shell)] ${
        starred ? 'text-[var(--color-brand-text)]' : 'text-[var(--color-ink-400)]'
      }`}
    >
      {starred ? <IconStarSolid size={16} /> : <IconStar size={16} />}
    </button>
  )
}

/**
 * The first match inside a board, with the matched words marked, and how
 * many more there are. Opening the board goes to this one.
 */
function MatchLine({ match }: { match: BoardMatch }) {
  const hit = match.hits[0]
  const more = match.total - 1
  return (
    <span className="block truncate text-[11.5px] text-[var(--color-ink-500)]" title={hit.snippet}>
      <span className="font-medium text-[var(--color-ink-400)]">{HIT_LABEL[hit.kind]}: </span>
      {hit.snippet.slice(0, hit.start)}
      <mark className="rounded-[3px] bg-[var(--color-brand-100)] px-[1px] text-[var(--color-ink-900)]">
        {hit.snippet.slice(hit.start, hit.end)}
      </mark>
      {hit.snippet.slice(hit.end)}
      {more > 0 && <span className="text-[var(--color-ink-400)]"> · {more} more</span>}
    </span>
  )
}

function RowMenu({
  board,
  onStar,
  onRename,
  onCopyLink,
  onDelete,
  onMove,
}: {
  board: BoardSummary
  onStar: (board: BoardSummary) => void
  onRename: (board: BoardSummary) => void
  onCopyLink: (board: BoardSummary) => void
  onDelete: (board: BoardSummary) => void
  onMove: (board: BoardSummary, patch: { folderId?: string | null; teamId?: string | null }) => void
}) {
  const [open, setOpen] = useState(false)
  const teams = useTeams((s) => s.teams)
  const team = board.teamId ? teams?.find((t) => t.id === board.teamId) : undefined
  const ref = useDismiss(open, () => setOpen(false))
  const canRename = board.role === 'owner' || board.role === 'editor'
  // Deleting takes the board away from everyone on it, so only its owner may.
  const canDelete = board.role === 'owner'

  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions for ${board.name}`}
        className="grid h-7 w-7 place-items-center rounded-lg text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
      >
        <IconDots size={16} />
      </button>

      {open && (
        <MenuPanel align="right" width={212} className="thin-scroll max-h-[60vh] overflow-y-auto">
          <MenuItem
            icon={<IconStar size={15} />}
            onClick={() => {
              onStar(board)
              setOpen(false)
            }}
          >
            Star
          </MenuItem>
          <MenuItem
            icon={<IconLink size={15} />}
            onClick={() => {
              onCopyLink(board)
              setOpen(false)
            }}
          >
            Copy link
          </MenuItem>
          {canRename && (
            <MenuItem
              icon={<IconRename size={15} />}
              onClick={() => {
                onRename(board)
                setOpen(false)
              }}
            >
              Rename
            </MenuItem>
          )}
          <MoveItems board={board} team={team} teams={teams ?? []} onMove={(patch) => {
            onMove(board, patch)
            setOpen(false)
          }} />
          {canDelete && (
            <>
              <div className="my-1.5 h-px bg-[var(--color-line)]" />
              <MenuItem
                danger
                icon={<IconTrash size={15} />}
                onClick={() => {
                  onDelete(board)
                  setOpen(false)
                }}
              >
                Delete board
              </MenuItem>
            </>
          )}
        </MenuPanel>
      )}
    </div>
  )
}

/**
 * Where a board can go from here. Anyone who can edit a team board files it
 * in a folder; only a board's owner moves it into a team or back out — the
 * same rules the server enforces.
 */
function MoveItems({
  board,
  team,
  teams,
  onMove,
}: {
  board: BoardSummary
  team: TeamSummary | undefined
  teams: TeamSummary[]
  onMove: (patch: { folderId?: string | null; teamId?: string | null }) => void
}) {
  const editor = board.role === 'owner' || board.role === 'editor'
  const folders = team && editor ? team.folders.filter((f) => f.id !== board.folderId) : []
  const intoTeams = board.role === 'owner' && !board.teamId ? teams : []
  const outOfTeam = board.role === 'owner' && !!board.teamId
  if (!folders.length && !(team && board.folderId && editor) && !intoTeams.length && !outOfTeam) return null

  return (
    <>
      <div className="my-1.5 h-px bg-[var(--color-line)]" />
      <p className="menu-label px-2 pb-1">Move to</p>
      {folders.map((f) => (
        <MenuItem key={f.id} icon={<IconFolder size={15} />} onClick={() => onMove({ folderId: f.id })}>
          {f.name}
        </MenuItem>
      ))}
      {team && board.folderId && editor && (
        <MenuItem icon={<IconFolder size={15} />} onClick={() => onMove({ folderId: null })}>
          Out of the folder
        </MenuItem>
      )}
      {intoTeams.map((t) => (
        <MenuItem key={t.id} icon={<IconUsers size={15} />} onClick={() => onMove({ teamId: t.id })}>
          {t.name}
        </MenuItem>
      ))}
      {outOfTeam && (
        <MenuItem icon={<IconUsers size={15} />} onClick={() => onMove({ teamId: null })}>
          My personal boards
        </MenuItem>
      )}
    </>
  )
}

function LayoutButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      data-active={active}
      className="grid h-7 w-7 place-items-center rounded-md text-[var(--color-ink-400)] transition hover:text-[var(--color-ink-900)] data-[active=true]:bg-[var(--color-brand-50)] data-[active=true]:text-[var(--color-brand-text)]"
    >
      {children}
    </button>
  )
}

function Empty({ filtered, onCreate }: { filtered: boolean; onCreate: () => void }) {
  return (
    <div className="island-solid mt-4 rounded-2xl border border-[var(--color-line)] px-8 py-14 text-center">
      <p className="text-[15px] font-medium text-[var(--color-ink-900)]">
        {filtered ? 'Nothing matches those filters' : 'No boards yet'}
      </p>
      <p className="mx-auto mt-1.5 max-w-[400px] text-[13.5px] leading-relaxed text-[var(--color-ink-500)]">
        {filtered
          ? 'Try a different owner or clear the search in the sidebar.'
          : 'Start from a template above, or create an empty board and share its link — anyone signed in can work on it with you.'}
      </p>
      {!filtered && (
        <button
          onClick={onCreate}
          className="mt-5 rounded-xl bg-[var(--color-brand-500)] px-4 py-2 text-[13px] font-semibold text-[var(--color-on-brand)] transition hover:bg-[var(--color-brand-600)]"
        >
          Create a board
        </button>
      )}
    </div>
  )
}

function Skeleton({ layout }: { layout: Layout }) {
  const tiles = Array.from({ length: layout === 'grid' ? 4 : 3 })
  return (
    <ul
      className={
        layout === 'grid'
          ? 'mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
          : 'mt-4 flex flex-col gap-2'
      }
    >
      {tiles.map((_, i) => (
        <li
          key={i}
          className={`animate-pulse rounded-2xl bg-[var(--color-surface)] ${
            layout === 'grid' ? 'h-[196px]' : 'h-[62px]'
          }`}
        />
      ))}
    </ul>
  )
}

function GridGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="4" y="4" width="7" height="7" rx="1.6" />
      <rect x="13" y="4" width="7" height="7" rx="1.6" />
      <rect x="4" y="13" width="7" height="7" rx="1.6" />
      <rect x="13" y="13" width="7" height="7" rx="1.6" />
    </svg>
  )
}

function ListGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="3" y="5" width="18" height="2.6" rx="1.3" />
      <rect x="3" y="10.7" width="18" height="2.6" rx="1.3" />
      <rect x="3" y="16.4" width="18" height="2.6" rx="1.3" />
    </svg>
  )
}
