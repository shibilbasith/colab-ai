/* ------------------------------------------------------------------ *
 * A team's settings: its people, the invite link, and its plan.
 *
 * Everyone in the team can open this and see who else is in it. What they
 * can change follows the server's rules (server/teams/routes.ts), and the
 * dialog only offers what the role allows — the server refuses the rest.
 * ------------------------------------------------------------------ */

import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '../../lib/api'
import { copyText } from '../../lib/clipboard'
import { formatPrice } from '../../state/billing'
import { runsTeam, useTeams, type TeamRole } from '../../state/teams'
import { useAuth } from '../../state/auth'
import { IconClose, IconCopy, IconUsers } from '../Icons'
import { Avatar } from './Avatar'
import { ConfirmDialog } from './ConfirmDialog'

interface TeamDetail {
  id: string
  name: string
  role: TeamRole
  plan: 'free' | 'team'
  limits: { members: number | null; boards: number | null }
  usage: { members: number; boards: number }
  inviteUrl: string | null
  inviteEnabled: boolean
  members: { id: string; name: string; email: string | null; color: string; initials: string; role: TeamRole }[]
  billing: {
    sold: ('month' | 'year')[]
    price: { month: number; year: number }
    savingPercent: number
    features: string[]
    subscription: {
      status: string
      interval: string
      seats: number
      currentPeriodEnd: string | null
      cancelAtPeriodEnd: boolean
    } | null
  }
}

const ROLE_LABEL: Record<TeamRole, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' }

export function TeamDialog({ teamId, onClose, onGone }: { teamId: string; onClose: () => void; onGone: () => void }) {
  const me = useAuth((s) => s.user)
  const reloadTeams = useTeams((s) => s.load)
  const [team, setTeam] = useState<TeamDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState<'delete' | 'leave' | null>(null)
  const [name, setName] = useState('')

  const load = useCallback(async () => {
    try {
      const { team } = await api<{ team: TeamDetail }>(`/api/teams/${teamId}`)
      setTeam(team)
      setName(team.name)
    } catch {
      setError('Could not load this team.')
    }
  }, [teamId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !confirm && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose, confirm])

  /** Every change: call, then re-read both this dialog and the rail. */
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await Promise.all([load(), reloadTeams()])
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not go through.')
    } finally {
      setBusy(false)
    }
  }

  const go = async (path: string, body?: unknown) => {
    setBusy(true)
    setError(null)
    try {
      const { url } = await api<{ url: string }>(path, { method: 'POST', body })
      location.assign(url)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Billing could not be opened.')
      setBusy(false)
    }
  }

  const admin = runsTeam(team?.role)
  const owner = team?.role === 'owner'
  const full = team ? team.limits.members !== null && team.usage.members >= team.limits.members : false

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Team settings"
      className="fixed inset-0 z-[55] grid place-items-center bg-black/35 px-5"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="island island-solid rise thin-scroll max-h-[88vh] w-full max-w-[520px] overflow-y-auto p-5">
        <header className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--color-brand-500)] text-[var(--color-on-brand)]">
            <IconUsers size={18} />
          </span>
          {admin ? (
            <input
              className="field min-w-0 flex-1 !text-[15px] font-semibold"
              value={name}
              aria-label="Team name"
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                const next = name.trim()
                if (team && next && next !== team.name) void act(() => api(`/api/teams/${teamId}`, { method: 'PATCH', body: { name: next } }))
              }}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          ) : (
            <h2 className="min-w-0 flex-1 truncate text-[15.5px] font-semibold text-[var(--color-ink-900)]">{team?.name ?? 'Team'}</h2>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid h-7 w-7 place-items-center rounded-lg text-[var(--color-ink-400)] hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
          >
            <IconClose size={16} />
          </button>
        </header>

        {error && <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-[12.5px] text-rose-600">{error}</p>}
        {!team && !error && <p className="mt-4 text-[13px] text-[var(--color-ink-400)]">Loading…</p>}

        {team && (
          <>
            {/* ------------------------------ people ------------------------------ */}
            <Section title={`People · ${team.usage.members}${team.limits.members ? ` of ${team.limits.members}` : ''}`}>
              <ul className="space-y-1">
                {team.members.map((m) => {
                  const self = m.id === me?.id
                  const removable = !self && admin && m.role !== 'owner' && (owner || m.role === 'member')
                  return (
                    <li key={m.id} className="flex items-center gap-2.5 rounded-lg px-1 py-1.5">
                      <Avatar person={m} size={28} ring={false} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-[var(--color-ink-900)]">
                          {m.name}
                          {self && <span className="text-[var(--color-ink-400)]"> (you)</span>}
                        </span>
                        {m.email && <span className="block truncate text-[11.5px] text-[var(--color-ink-400)]">{m.email}</span>}
                      </span>
                      {owner && !self ? (
                        <select
                          className="field !w-auto !py-1 text-[12px]"
                          value={m.role}
                          disabled={busy}
                          aria-label={`Role for ${m.name}`}
                          onChange={(e) =>
                            void act(() => api(`/api/teams/${teamId}/members/${m.id}`, { method: 'PATCH', body: { role: e.target.value } }))
                          }
                        >
                          <option value="admin">Admin</option>
                          <option value="member">Member</option>
                        </select>
                      ) : (
                        <span className="text-[12px] text-[var(--color-ink-500)]">{ROLE_LABEL[m.role]}</span>
                      )}
                      {removable && (
                        <button
                          className="rounded-md px-1.5 py-1 text-[12px] text-[var(--color-ink-400)] hover:bg-rose-500/10 hover:text-rose-600"
                          disabled={busy}
                          onClick={() => void act(() => api(`/api/teams/${teamId}/members/${m.id}`, { method: 'DELETE' }))}
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
              <p className="mt-2 text-[11.5px] leading-snug text-[var(--color-ink-400)]">
                Everyone here can open every board in the team. Admins can also share, rename and delete them.
              </p>
            </Section>

            {/* ------------------------------ invite ------------------------------ */}
            {admin && (
              <Section title="Invite link">
                {team.inviteEnabled && team.inviteUrl ? (
                  <>
                    <div className="flex gap-1.5">
                      <input readOnly className="field min-w-0 flex-1 text-[12px]" value={`${location.origin}${team.inviteUrl}`} onFocus={(e) => e.target.select()} />
                      <button
                        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-ink-900)] px-3 text-[12px] font-semibold text-[var(--color-on-ink)]"
                        onClick={() => {
                          void copyText(`${location.origin}${team.inviteUrl}`).then((ok) => {
                            if (!ok) return
                            setCopied(true)
                            window.setTimeout(() => setCopied(false), 1600)
                          })
                        }}
                      >
                        <IconCopy size={13} /> {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    {full && (
                      <p className="mt-1.5 text-[11.5px] text-amber-700">
                        The team is full on the free plan — the link will turn people away until it is upgraded.
                      </p>
                    )}
                    <div className="mt-2 flex gap-3 text-[12px]">
                      <button className="text-[var(--color-ink-500)] underline-offset-2 hover:underline" disabled={busy} onClick={() => void act(() => api(`/api/teams/${teamId}/invite/rotate`, { method: 'POST' }))}>
                        Make a new link
                      </button>
                      <button className="text-[var(--color-ink-500)] underline-offset-2 hover:underline" disabled={busy} onClick={() => void act(() => api(`/api/teams/${teamId}`, { method: 'PATCH', body: { inviteEnabled: false } }))}>
                        Turn the link off
                      </button>
                    </div>
                  </>
                ) : (
                  <button className="panel-btn" disabled={busy} onClick={() => void act(() => api(`/api/teams/${teamId}`, { method: 'PATCH', body: { inviteEnabled: true } }))}>
                    Turn the invite link on
                  </button>
                )}
              </Section>
            )}

            {/* ------------------------------- plan ------------------------------- */}
            <Section title="Plan">
              <PlanBlock team={team} admin={admin} busy={busy} onCheckout={(interval) => void go(`/api/teams/${teamId}/checkout`, { interval })} onPortal={() => void go(`/api/teams/${teamId}/portal`)} />
            </Section>

            {/* ------------------------------- leave ------------------------------ */}
            <div className="mt-5 flex justify-end gap-2 border-t border-[var(--color-line)] pt-4">
              {owner ? (
                <button className="rounded-xl px-3 py-2 text-[12.5px] font-medium text-rose-600 hover:bg-rose-500/10" onClick={() => setConfirm('delete')}>
                  Delete team
                </button>
              ) : (
                <button className="rounded-xl px-3 py-2 text-[12.5px] font-medium text-rose-600 hover:bg-rose-500/10" onClick={() => setConfirm('leave')}>
                  Leave team
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {confirm && team && (
        <ConfirmDialog
          title={confirm === 'delete' ? `Delete “${team.name}”?` : `Leave “${team.name}”?`}
          confirmLabel={confirm === 'delete' ? 'Delete team' : 'Leave team'}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            void act(async () => {
              if (confirm === 'delete') await api(`/api/teams/${teamId}`, { method: 'DELETE' })
              else await api(`/api/teams/${teamId}/members/${me?.id}`, { method: 'DELETE' })
              setConfirm(null)
              onGone()
            })
          }
          body={
            confirm === 'delete' ? (
              <>
                The team, its folders and its invite link are removed for all {team.usage.members} people. Its{' '}
                {team.usage.boards} boards are <b>not</b> deleted: each goes back to the person who made it, as a personal
                board.
              </>
            ) : (
              <>You will lose access to the team’s boards, except any that were also shared with you directly.</>
            )
          }
        />
      )}
    </div>
  )
}

function PlanBlock({
  team,
  admin,
  busy,
  onCheckout,
  onPortal,
}: {
  team: TeamDetail
  admin: boolean
  busy: boolean
  onCheckout: (interval: 'month' | 'year') => void
  onPortal: () => void
}) {
  const { billing, usage, limits } = team
  const sub = billing.subscription
  const price = (interval: 'month' | 'year') => formatPrice({ interval, amount: billing.price[interval], currency: 'usd' })

  if (team.plan === 'team') {
    return (
      <div className="rounded-xl bg-[var(--color-shell)] px-3.5 py-3">
        <p className="text-[13px] font-semibold text-[var(--color-ink-900)]">Team plan</p>
        <p className="mt-0.5 text-[12px] text-[var(--color-ink-500)]">
          {sub
            ? `${sub.seats} ${sub.seats === 1 ? 'seat' : 'seats'}, billed ${sub.interval === 'year' ? 'yearly' : 'monthly'}${
                sub.currentPeriodEnd
                  ? ` · ${sub.cancelAtPeriodEnd ? 'ends' : 'renews'} ${new Date(sub.currentPeriodEnd).toLocaleDateString()}`
                  : ''
              }. Seats follow the number of people in the team.`
            : 'Unlimited boards and people, and AI for everyone.'}
        </p>
        {admin && sub && (
          <button className="panel-btn mt-2.5" disabled={busy} onClick={onPortal}>
            Manage billing
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-[var(--color-line)] px-3.5 py-3">
      <p className="text-[13px] font-semibold text-[var(--color-ink-900)]">Free team</p>
      <p className="mt-0.5 text-[12px] text-[var(--color-ink-500)]">
        {usage.members} of {limits.members} people · {usage.boards} of {limits.boards} boards · AI from each person’s own plan
      </p>

      <div className="mt-3 rounded-lg bg-[var(--color-shell)] px-3 py-2.5">
        <p className="text-[12.5px] font-semibold text-[var(--color-ink-900)]">
          Team plan — {price('month')} per person a month
          {billing.savingPercent > 0 && (
            <span className="font-normal text-[var(--color-ink-500)]">
              {' '}
              · or {price('year')} a year, {billing.savingPercent}% less
            </span>
          )}
        </p>
        <ul className="mt-1.5 space-y-0.5 text-[12px] text-[var(--color-ink-500)]">
          {billing.features.map((f) => (
            <li key={f}>· {f}</li>
          ))}
        </ul>
        {admin ? (
          billing.sold.length ? (
            <div className="mt-2.5 flex gap-1.5">
              {billing.sold.map((interval) => (
                <button key={interval} className="panel-btn" disabled={busy} onClick={() => onCheckout(interval)}>
                  Upgrade — {interval === 'month' ? 'monthly' : 'yearly'}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-[11.5px] text-[var(--color-ink-400)]">
              The Team plan is not on sale on this server yet — it needs STRIPE_TEAM_PRICE_MONTHLY or _YEARLY.
            </p>
          )
        ) : (
          <p className="mt-2 text-[11.5px] text-[var(--color-ink-400)]">Ask a team admin to upgrade.</p>
        )}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="menu-label mb-2">{title}</h3>
      {children}
    </section>
  )
}
