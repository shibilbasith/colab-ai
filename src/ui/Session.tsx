/* ------------------------------------------------------------------ *
 * Running a session on the board: the shared timer and dot voting.
 *
 * Two pieces, both reading the room's view in state/session.ts:
 *  - SessionButton — the top-bar entry, and the panel an editor runs
 *    the timer from.
 *  - SessionChips — the countdown, where everyone in the room can see it.
 *
 * Nothing here changes state directly: every button sends an intent, and
 * what comes back from the room is what gets drawn.
 * ------------------------------------------------------------------ */

import { useEffect, useRef, useState } from 'react'
import { chime } from '../lib/chime'
import { timeLeft, TIMER_PRESETS, VOTE_PRESETS } from '../state/facilitation'
import { act, serverNow, useSession } from '../state/session'
import { useStore } from '../state/store'
import { IconClose, IconPause, IconPlay, IconTimer, IconVote } from './Icons'
import { rankedTally } from './VoteLayer'

/* -------------------------------- clock --------------------------------- */

const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The timer, re-read four times a second while it runs. */
function useCountdown() {
  const timer = useSession((s) => s.view?.timer ?? null)
  const [, tick] = useState(0)
  const running = !!timer && timer.endsAt !== null

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => tick((n) => n + 1), 250)
    return () => window.clearInterval(id)
  }, [running])

  if (!timer) return null
  const left = timeLeft(timer, serverNow())
  return { timer, left, running: running && left > 0, paused: timer.endsAt === null, done: running && left <= 0 }
}

/* ------------------------------ top-bar entry ---------------------------- */

export function SessionButton() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const live = useSession((s) => !!s.view?.timer || !!s.view?.vote)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        className="tool-btn"
        data-active={open}
        title="Timer & voting"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <IconTimer size={17} />
        {live && (
          <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[var(--color-brand-500)] ring-2 ring-[var(--color-surface)]" />
        )}
      </button>
      {open && <SessionPanel />}
    </div>
  )
}

function SessionPanel() {
  const canRun = useStore((s) => s.canEdit())
  const online = useStore((s) => s.connection === 'online')

  return (
    <div
      className="island island-solid rise absolute top-[46px] right-0 w-[284px] p-3"
      data-interactive
      role="dialog"
      aria-label="Timer and voting"
    >
      {!online && (
        <p className="mb-2 rounded-lg bg-[var(--color-shell)] px-2.5 py-1.5 text-[11.5px] text-[var(--color-ink-500)]">
          Reconnecting — the timer comes back with the connection.
        </p>
      )}
      <TimerSection canRun={canRun && online} />
      <div className="my-3 h-px bg-[var(--color-line)]" />
      <VoteSection canRun={canRun && online} />
      {!canRun && (
        <p className="mt-3 text-[11px] leading-snug text-[var(--color-ink-400)]">
          Only editors can run the timer and start a vote.
        </p>
      )}
    </div>
  )
}

const sectionTitle = 'mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-ink-500)]'
const chipBtn =
  'rounded-lg px-2.5 py-[6px] text-[12px] font-semibold transition disabled:opacity-40 disabled:pointer-events-none'
const quiet = `${chipBtn} bg-[var(--color-shell)] text-[var(--color-ink-700)] hover:bg-[var(--color-brand-50)]`

function TimerSection({ canRun }: { canRun: boolean }) {
  const countdown = useCountdown()

  return (
    <section>
      <h3 className={sectionTitle}>
        <IconTimer size={13} /> Timer
      </h3>

      {!countdown ? (
        <div className="flex flex-wrap gap-1.5">
          {TIMER_PRESETS.map((min) => (
            <button
              key={min}
              className={quiet}
              disabled={!canRun}
              onClick={() => act({ a: 'timer.start', ms: min * 60_000 })}
            >
              {min} min
            </button>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="min-w-[64px] text-[22px] font-semibold tabular-nums text-[var(--color-ink-900)]">
            {countdown.done ? '0:00' : clock(countdown.left)}
          </span>
          <div className="ml-auto flex gap-1.5">
            {!countdown.done && (
              <button
                className={quiet}
                disabled={!canRun}
                title={countdown.paused ? 'Resume' : 'Pause'}
                onClick={() => act({ a: countdown.paused ? 'timer.resume' : 'timer.pause' })}
              >
                {countdown.paused ? <IconPlay size={14} /> : <IconPause size={14} />}
              </button>
            )}
            <button className={quiet} disabled={!canRun} onClick={() => act({ a: 'timer.add', ms: 60_000 })}>
              +1 min
            </button>
            <button className={quiet} disabled={!canRun} title="Stop" onClick={() => act({ a: 'timer.stop' })}>
              <IconClose size={14} />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function VoteSection({ canRun }: { canRun: boolean }) {
  const vote = useSession((s) => s.view?.vote ?? null)
  const elements = useStore((s) => s.elements)

  return (
    <section>
      <h3 className={sectionTitle}>
        <IconVote size={13} /> Dot voting
      </h3>

      {!vote && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {VOTE_PRESETS.map((per) => (
              <button
                key={per}
                className={quiet}
                disabled={!canRun}
                onClick={() => act({ a: 'vote.start', per })}
              >
                {per} dots each
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-snug text-[var(--color-ink-400)]">
            Everyone spends their dots on the notes and blocks that matter most. Nobody sees the count until you reveal it.
          </p>
        </>
      )}

      {vote?.phase === 'open' && (
        <>
          <p className="text-[12px] text-[var(--color-ink-700)]">
            <span className="font-semibold tabular-nums">{vote.voters}</span> {vote.voters === 1 ? 'person has' : 'people have'} voted
            · <span className="tabular-nums">{vote.cast}</span> dots cast
          </p>
          <div className="mt-2 flex gap-1.5">
            <button className={quiet} disabled={!canRun} onClick={() => act({ a: 'vote.reveal' })}>
              Reveal results
            </button>
            <button className={quiet} disabled={!canRun} onClick={() => act({ a: 'vote.end' })}>
              Cancel
            </button>
          </div>
        </>
      )}

      {vote?.phase === 'revealed' && (
        <>
          <ol className="flex flex-col gap-0.5">
            {rankedTally(vote.tally, elements).slice(0, 6).map((row, i) => (
              <li key={row.id}>
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[12px] transition hover:bg-[var(--color-brand-50)]"
                  onClick={() => {
                    const s = useStore.getState()
                    s.setSelection([row.id])
                    s.zoomToFit([row.id], 160)
                  }}
                >
                  <span className="w-3 text-right font-semibold tabular-nums text-[var(--color-ink-400)]">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[var(--color-ink-900)]">{row.label}</span>
                  <span className="font-semibold tabular-nums text-[var(--color-ink-700)]">{row.count}</span>
                </button>
              </li>
            ))}
          </ol>
          {!vote.cast && <p className="text-[12px] text-[var(--color-ink-500)]">Nobody voted.</p>}
          <button className={`${quiet} mt-2`} disabled={!canRun} onClick={() => act({ a: 'vote.end' })}>
            End voting
          </button>
        </>
      )}
    </section>
  )
}

/* ------------------------------- status chips ---------------------------- */

/** The countdown, where the whole room can see it. */
export function SessionChips() {
  const countdown = useCountdown()

  // One chime per run, and only for a run this tab watched count down — a
  // timer that ran out before the page was opened is not news.
  const armed = useRef<number | null>(null)
  const endsAt = countdown?.timer.endsAt ?? null
  const done = !!countdown?.done
  useEffect(() => {
    if (endsAt === null) armed.current = null
    else if (!done) armed.current = endsAt
    else if (armed.current === endsAt) {
      armed.current = null
      chime()
    }
  }, [endsAt, done])

  const vote = useSession((s) => s.view?.vote ?? null)

  return (
    <>
      {countdown && <TimerChip countdown={countdown} />}
      {vote && (
        <span className="island rise pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 text-[12.5px] font-semibold text-[var(--color-ink-700)]">
          <IconVote size={13} />
          {vote.phase === 'open' ? (
            <>
              Voting · <span className="tabular-nums">{vote.per - vote.mine.length}</span> of {vote.per} dots left
            </>
          ) : (
            'Voting results are on the board'
          )}
        </span>
      )}
    </>
  )
}

function TimerChip({ countdown }: { countdown: NonNullable<ReturnType<typeof useCountdown>> }) {
  return (
    <span
      className={`island rise pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 text-[12.5px] font-semibold tabular-nums ${
        countdown.done ? 'session-done text-[var(--color-ink-900)]' : 'text-[var(--color-ink-700)]'
      }`}
      role="timer"
      aria-live={countdown.done ? 'assertive' : 'off'}
    >
      <Ring fraction={countdown.done ? 0 : countdown.left / countdown.timer.duration} />
      {countdown.done ? 'Time’s up' : clock(countdown.left)}
      {countdown.paused && <span className="font-medium text-[var(--color-ink-400)]">· paused</span>}
    </span>
  )
}

function Ring({ fraction }: { fraction: number }) {
  const r = 6
  const c = 2 * Math.PI * r
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="-rotate-90">
      <circle cx="8" cy="8" r={r} fill="none" stroke="var(--color-line)" strokeWidth="2.2" />
      <circle
        cx="8"
        cy="8"
        r={r}
        fill="none"
        stroke="var(--color-brand-500)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.max(0, Math.min(1, fraction)))}
      />
    </svg>
  )
}
