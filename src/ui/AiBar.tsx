import { useEffect, useMemo, useRef, useState } from 'react'
import { runAiCommand, selectionActions } from '../ai/actions'
import type { Engine } from '../ai/client'
import { revealAi } from '../ai/gate'
import { useBilling } from '../state/billing'
import { useStore, type AiLock } from '../state/store'
import { useTransient } from '../state/transient'
import { discardAiChange } from './AiReview'
import { IconChart, IconChevronDown, IconCrown, IconLock, IconSend, IconSparkle } from './Icons'

/** The badge on a reply. Naming the actual provider matters — a board built
 *  by the local interpreter must never wear a model's name. */
const ENGINE_LABELS: Record<Engine, string> = {
  local: 'Built-in',
  claude: 'Claude',
  openai: 'OpenAI',
}

const SUGGESTIONS = [
  'Show a report of our monthly recurring revenue',
  'Create a chart comparing Q1 and Q2',
  'Summarise the important insights from this canvas',
  'Create sticky notes from: pricing, onboarding, churn risk',
  'Chart active users for the last 6 months',
  'Add a table of our top accounts',
  'Organise these items into groups',
]

const SOURCES = [
  { id: 'warehouse', label: 'Warehouse', hint: '18 months of SaaS metrics' },
  { id: 'canvas', label: 'This canvas', hint: 'Blocks and notes on the board' },
]

export function AiBar() {
  const [value, setValue] = useState('')
  const [source, setSource] = useState(SOURCES[0])
  const [sourceOpen, setSourceOpen] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const open = useTransient((s) => s.aiOpen)
  const setOpen = useTransient((s) => s.setAiOpen)
  const busy = useStore((s) => s.aiBusy)
  const messages = useStore((s) => s.aiMessages)
  const aiAvailable = useStore((s) => s.aiAvailable)
  const aiLock = useStore((s) => s.aiLock)
  const canEdit = useStore((s) => s.canEdit())
  const selection = useStore((s) => s.selection)
  const elements = useStore((s) => s.elements)
  const forSelection = useMemo(
    () => selectionActions(elements.filter((el) => selection.includes(el.id))),
    [elements, selection],
  )

  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant')
  const review = useTransient((s) => s.aiReview)

  // ⌘/ opens the panel as well as focusing it — or, on a plan without AI,
  // opens the pricing card instead. Same door as the toolbar button.
  useEffect(() => {
    window.addEventListener('colab:focus-ai', revealAi)
    return () => window.removeEventListener('colab:focus-ai', revealAi)
  }, [])

  // Focus the box whenever the panel appears — it only mounts while open.
  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const submit = async (raw?: string) => {
    const prompt = (raw ?? value).trim()
    if (!prompt || busy) return
    setValue('')
    setShowSuggestions(false)
    await runAiCommand(prompt)
  }

  if (!canEdit || !open) return null

  // Locked by the plan: the panel still opens — ⌘/ should show what it is
  // you do not have rather than doing nothing — but it sells instead of
  // taking a command.
  if (aiLock) return <LockedBar lock={aiLock} onClose={() => setOpen(false)} />

  return (
    <div className="pointer-events-none absolute bottom-[96px] left-1/2 z-30 w-[min(660px,max(calc(100vw-320px),calc(100%-24px)))] -translate-x-1/2">
      {/* Last reply floats above the bar, then gets out of the way. */}
      {lastReply && !showSuggestions && (
        <div className="island rise pointer-events-auto mb-2 flex items-start gap-2.5 px-3 py-2.5" data-interactive>
          <span
            className={`mt-[1px] grid h-5 w-5 shrink-0 place-items-center rounded-md text-[var(--color-on-brand)] ${
              busy ? 'ai-thinking' : ''
            }`}
            style={busy ? undefined : { background: 'var(--color-brand-500)' }}
          >
            <IconSparkle size={12} />
          </span>
          <p data-ai-reply className="min-w-0 flex-1 text-[12.5px] leading-snug text-[var(--color-ink-700)]">
            {lastReply.text}
          </p>
          {review && (
            <>
              <button
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink-900)] hover:bg-[var(--color-brand-50)]"
                onClick={() => useTransient.getState().setAiReview(null)}
              >
                Keep
              </button>
              <button
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink-500)] hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
                onClick={discardAiChange}
              >
                Discard
              </button>
            </>
          )}
          {lastReply.elementIds && lastReply.elementIds.length > 0 && (
            <button
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-brand-text)] hover:bg-[var(--color-brand-50)]"
              onClick={() => useStore.getState().zoomToFit(lastReply.elementIds, 160)}
            >
              Show me
            </button>
          )}
          <span className="shrink-0 rounded-full bg-[var(--color-shell)] px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
            {ENGINE_LABELS[lastReply.engine ?? 'local']}
          </span>
        </div>
      )}

      {showSuggestions && (
        <div className="island rise pointer-events-auto mb-2 p-1.5" data-interactive>
          {forSelection.length > 0 && (
            <>
              <div className="px-2 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
                With the selection
              </div>
              {forSelection.map((action) => (
                <button
                  key={action.id}
                  className="block w-full truncate rounded-lg px-2 py-1.5 text-left text-[12.5px] font-medium text-[var(--color-ink-900)] transition hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-text)]"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setShowSuggestions(false)
                    action.run()
                  }}
                >
                  {action.label}
                </button>
              ))}
              <div className="ctx-divider" role="separator" />
            </>
          )}
          <div className="px-2 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
            Try one of these
          </div>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              className="block w-full truncate rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--color-ink-700)] transition hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-text)]"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => submit(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="island rise pointer-events-auto flex items-center gap-2 p-1.5" data-interactive>
        <div className="relative">
          <button
            className="flex items-center gap-1.5 rounded-[9px] bg-[var(--color-shell)] px-2.5 py-2 text-[12px] font-semibold text-[var(--color-ink-700)] transition hover:bg-[var(--color-brand-50)]"
            onClick={() => setSourceOpen((v) => !v)}
          >
            <IconChart size={14} className="text-[var(--color-brand-text)]" />
            {source.label}
            <IconChevronDown size={13} className="text-[var(--color-ink-400)]" />
          </button>
          {sourceOpen && (
            <div className="island rise absolute bottom-[46px] left-0 w-56 p-1.5">
              {SOURCES.map((s) => (
                <button
                  key={s.id}
                  className="block w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-[var(--color-brand-50)]"
                  onClick={() => {
                    setSource(s)
                    setSourceOpen(false)
                  }}
                >
                  <span className="block text-[12.5px] font-semibold text-[var(--color-ink-900)]">{s.label}</span>
                  <span className="block text-[11px] text-[var(--color-ink-400)]">{s.hint}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <input
          ref={inputRef}
          data-typing
          value={value}
          disabled={busy}
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => setShowSuggestions(!value)}
          onBlur={() => window.setTimeout(() => setShowSuggestions(false), 120)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') submit()
            if (e.key === 'Escape') {
              ;(e.target as HTMLInputElement).blur()
              setOpen(false)
            }
          }}
          placeholder={busy ? 'Working on it…' : 'E.g. "Show a report of our MRR"'}
          className="min-w-0 flex-1 bg-transparent px-1 text-[13.5px] text-[var(--color-ink-900)] outline-none placeholder:text-[var(--color-ink-400)] disabled:opacity-60"
        />

        {!aiAvailable && (
          <span
            className="hidden shrink-0 rounded-full bg-[var(--color-shell)] px-2 py-0.5 text-[9.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase sm:block"
            title="Set ANTHROPIC_API_KEY in .env and restart to route commands through Claude. Until then the built-in interpreter handles them."
          >
            Built-in
          </span>
        )}

        <button
          onClick={() => submit()}
          disabled={busy || !value.trim()}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-[9px] text-[var(--color-on-brand)] transition disabled:opacity-35 ${
            busy ? 'ai-thinking' : 'bg-[var(--color-brand-500)] hover:bg-[var(--color-brand-600)]'
          }`}
          title="Send — ⌘/ focuses this box"
        >
          <IconSend size={15} />
        </button>
      </div>
    </div>
  )
}


/* ------------------------------------------------------------------ *
 * The command bar, locked.
 *
 * Same footprint and the same place on screen as the real one, so the thing
 * being sold is recognisably the thing that was just reached for.
 * ------------------------------------------------------------------ */

function LockedBar({
  lock,
  onClose,
}: {
  lock: AiLock
  onClose: () => void
}) {
  const openUpgrade = useBilling((s) => s.openUpgrade)
  const loadBilling = useBilling((s) => s.load)
  const plan = lock.reason === 'plan'
  // Free's taster ran out: the allowance is spent, and Premium is the way on.
  const sells = lock.upgrade ?? plan

  return (
    <div className="pointer-events-none absolute bottom-[96px] left-1/2 z-30 w-[min(660px,max(calc(100vw-320px),calc(100%-24px)))] -translate-x-1/2">
      <div className="island rise pointer-events-auto overflow-hidden" data-interactive>
        <div className="premium-wash flex items-center gap-2 px-3.5 py-2">
          {plan ? <IconCrown size={13} /> : <IconSparkle size={13} />}
          <span className="text-[11.5px] font-semibold tracking-wide uppercase">
            {plan ? 'Premium feature' : sells ? 'Free AI commands used' : 'Monthly allowance used'}
          </span>
        </div>

        <div className="flex items-start gap-3 p-3.5">
          <span
            className={`mt-[1px] grid h-8 w-8 shrink-0 place-items-center rounded-[9px] ${
              plan
                ? 'bg-[var(--color-brand-50)] text-[var(--color-brand-text)]'
                : 'bg-[var(--color-shell)] text-[var(--color-ink-400)]'
            }`}
          >
            {plan ? <IconCrown size={16} /> : <IconLock size={16} />}
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[var(--color-ink-900)]">
              {plan
                ? 'Ask Claude to build your board'
                : sells
                  ? 'You have used this month’s free AI commands'
                  : 'You have used this month’s AI commands'}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--color-ink-500)]">
              {lock.message}
            </p>

            <div className="mt-3 flex items-center gap-2">
              {sells ? (
                <button
                  onClick={() => {
                    void loadBilling(true)
                    openUpgrade(lock.message)
                  }}
                  className="premium-wash flex items-center gap-1.5 rounded-lg px-3 py-[7px] text-[12px] font-semibold transition"
                >
                  <IconCrown size={13} />
                  See Premium
                </button>
              ) : (
                <span className="text-[11.5px] text-[var(--color-ink-400)]">
                  Your allowance resets on the 1st.
                </span>
              )}
              <button
                onClick={onClose}
                className="rounded-lg px-2.5 py-[7px] text-[12px] font-medium text-[var(--color-ink-500)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
              >
                Not now
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
