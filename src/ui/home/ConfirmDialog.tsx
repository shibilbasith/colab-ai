/* ------------------------------------------------------------------ *
 * A modal for the one action on this screen that cannot be undone.
 *
 * Deliberately not window.confirm: deleting a board takes it away from
 * everyone on it, which is worth stating in the dialog rather than in a
 * browser chrome string nobody reads.
 * ------------------------------------------------------------------ */

import { useEffect, useRef } from 'react'

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string
  body: React.ReactNode
  confirmLabel: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    confirmRef.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onCancel])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[60] grid place-items-center bg-black/35 px-5"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="island island-solid rise w-full max-w-[420px] p-5">
        <h2 className="text-[15.5px] font-semibold text-[var(--color-ink-900)]">{title}</h2>
        <div className="mt-2 text-[13px] leading-relaxed text-[var(--color-ink-500)]">{body}</div>

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            onClick={onCancel}
            className="rounded-xl border border-[var(--color-line)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--color-ink-700)] transition hover:bg-[var(--color-shell)]"
          >
            Cancel
          </button>
          <button
            ref={confirmRef}
            onClick={onConfirm}
            disabled={busy}
            className="rounded-xl bg-rose-500 px-3.5 py-2 text-[12.5px] font-semibold text-white transition hover:bg-rose-600 disabled:opacity-60"
          >
            {busy ? 'Deleting…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
