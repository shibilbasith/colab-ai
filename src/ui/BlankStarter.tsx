/* ------------------------------------------------------------------ *
 * What a blank board offers before the first mark.
 *
 * An empty canvas is the hardest place to start, so an editor opening one
 * gets four ways in: a template, the AI, their own data, or just starting.
 * It steps aside for good the moment anything lands on the board, and
 * never shows to someone who could not act on it.
 * ------------------------------------------------------------------ */

import { useState } from 'react'
import { withAi } from '../ai/gate'
import { buildTemplate } from '../state/templates'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { TEMPLATES } from './home/Templates'
import { IconImport, IconSparkle } from './Icons'

export function BlankStarter() {
  const empty = useStore((s) => s.elements.length === 0)
  const canEdit = useStore((s) => s.canEdit())
  // Only once the room has answered: the cached copy can be empty when the
  // board on the server is not.
  const online = useStore((s) => s.connection === 'online' && !!s.boardId && s.me.id !== 'pending')
  const [dismissed, setDismissed] = useState(false)
  // The AI bar is one of the ways in; once it is open, this is in its way.
  const aiOpen = useTransient((s) => s.aiOpen)

  if (!empty || !canEdit || !online || dismissed || aiOpen) return null

  const applyTemplate = (id: string, boardName: string) => {
    const doc = buildTemplate(id)
    const s = useStore.getState()
    s.addElements(doc.elements, { label: `Start from ${boardName}`, select: false })
    if (/^untitled/i.test(s.boardName)) useStore.setState({ boardName })
    requestAnimationFrame(() => useStore.getState().zoomToFit(undefined, 160))
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center p-4">
      <div className="island island-solid rise pointer-events-auto w-full max-w-[520px] p-4" data-interactive>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-[var(--color-ink-900)]">A blank board. Where to start?</h2>
          <button
            className="shrink-0 rounded px-1.5 py-0.5 text-[11.5px] font-medium text-[var(--color-ink-400)] hover:text-[var(--color-ink-900)]"
            onClick={() => setDismissed(true)}
          >
            Start empty
          </button>
        </div>

        <div className="thin-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {TEMPLATES.filter((t) => t.id !== 'blank').map((t) => (
            <button
              key={t.id}
              className="starter-template group shrink-0"
              onClick={() => applyTemplate(t.id, t.boardName)}
            >
              <span className="starter-thumb">{t.thumb}</span>
              <span className="block truncate pt-1.5 text-[11.5px] font-medium text-[var(--color-ink-700)] group-hover:text-[var(--color-ink-900)]">
                {t.name}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            className="starter-action"
            onClick={() =>
              withAi(() => {
                useTransient.getState().setAiOpen(true)
              })
            }
          >
            <IconSparkle size={15} />
            <span>
              <b>Ask AI to draft it</b>
              <span>“Plan a Q3 launch with a roadmap and risks”</span>
            </span>
          </button>
          <button className="starter-action" onClick={() => window.dispatchEvent(new CustomEvent('colab:import-data'))}>
            <IconImport size={15} />
            <span>
              <b>Bring your numbers</b>
              <span>Drop a .csv here, or import one</span>
            </span>
          </button>
        </div>

        <p className="mt-3 text-[11.5px] text-[var(--color-ink-400)]">
          Or just start: <Key>N</Key> for a note, <Key>P</Key> to draw, <Key>⌘</Key>
          <Key>K</Key> for anything else.
        </p>
      </div>
    </div>
  )
}

function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mx-[1px] rounded border border-[var(--color-line)] bg-[var(--color-surface)] px-1 py-[1px] font-sans text-[10px] font-semibold text-[var(--color-ink-700)]">
      {children}
    </kbd>
  )
}
