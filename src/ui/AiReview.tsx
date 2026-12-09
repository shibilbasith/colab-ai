/* ------------------------------------------------------------------ *
 * Keep or discard what the AI just did.
 *
 * The change is on the board at once — people can see it, move it, work
 * with it — but it is marked as proposed until someone keeps it: the new
 * items wear a dashed outline and a bar offers Keep and Discard. Carrying
 * on with the board counts as keeping it.
 *
 * Discard steps back through exactly the history the change made when
 * nothing has happened since; after that, stepping back would take other
 * work with it, so it removes only what the AI created.
 * ------------------------------------------------------------------ */

import { useEffect } from 'react'
import { rotatedBounds, worldToScreen } from '../lib/math'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { IconCheck, IconClose, IconSparkle } from './Icons'

export function discardAiChange() {
  const review = useTransient.getState().aiReview
  if (!review) return
  const s = useStore.getState()
  if (s.past.length === review.after) {
    for (let i = review.after; i > review.before; i--) useStore.getState().undo()
  } else {
    const ids = review.ids.filter((id) => s.elements.some((el) => el.id === id))
    if (ids.length) s.deleteElements(ids)
  }
  useTransient.getState().setAiReview(null)
  useTransient.getState().setNotice('Discarded the AI’s change.')
}

export function AiReview() {
  const review = useTransient((s) => s.aiReview)
  const setReview = useTransient((s) => s.setAiReview)
  const camera = useStore((s) => s.camera)
  const elements = useStore((s) => s.elements)
  // With the AI panel open, its reply card carries the two buttons instead.
  const aiOpen = useTransient((s) => s.aiOpen)

  // Any new history of anyone's — a move, an edit, another command — is
  // someone getting on with the board: the change is kept.
  useEffect(() => {
    if (!review) return
    return useStore.subscribe((state, prev) => {
      if (state.past.length !== prev.past.length && state.past.length !== review.after) setReview(null)
    })
  }, [review, setReview])

  if (!review) return null
  const shown = elements.filter((el) => review.ids.includes(el.id))

  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden>
        {shown.map((el) => {
          const box = rotatedBounds(el)
          const p = worldToScreen({ x: box.x, y: box.y }, camera)
          return (
            <span
              key={el.id}
              className="ai-proposed absolute top-0 left-0"
              style={{
                transform: `translate(${p.x - 6}px, ${p.y - 6}px)`,
                width: box.w * camera.zoom + 12,
                height: box.h * camera.zoom + 12,
              }}
            />
          )
        })}
      </div>
      {!aiOpen && (
        <div
          className="island rise pointer-events-auto absolute bottom-[76px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 py-1 pr-1 pl-2.5 text-[12px] text-[var(--color-ink-700)]"
          data-interactive
          role="status"
        >
          <IconSparkle size={13} />
          <span className="mr-1 whitespace-nowrap font-medium">{review.summary}</span>
          <button
            className="flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-[var(--color-ink-900)] transition hover:bg-[var(--color-brand-50)]"
            onClick={() => setReview(null)}
          >
            <IconCheck size={13} /> Keep
          </button>
          <button
            className="flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-[var(--color-ink-500)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
            onClick={discardAiChange}
          >
            <IconClose size={13} /> Discard
          </button>
        </div>
      )}
    </>
  )
}
