/* ------------------------------------------------------------------ *
 * Dot voting on the canvas.
 *
 * While a round is open, every votable item wears a small ballot button
 * at its top-right corner: click to spend a dot, the minus to take one
 * back. Once an editor reveals the result, the buttons become counts and
 * the leaders are marked. Screen-space, like the comment pins, so it stays
 * legible at any zoom.
 * ------------------------------------------------------------------ */

import { useMemo } from 'react'
import { worldToScreen } from '../lib/math'
import { act, useSession } from '../state/session'
import { useStore } from '../state/store'
import type { CanvasElement } from '../types'

/** What a dot can land on: the things people write or chart, not the scaffolding. */
export function votable(el: CanvasElement): boolean {
  if (el.family === 'block') return el.kind !== 'frame'
  return el.kind === 'rect' || el.kind === 'ellipse' || el.kind === 'diamond'
}

/** A short name for an item in the results list. */
export function labelOf(el: CanvasElement | undefined): string {
  if (!el) return 'Something since deleted'
  const pick = (() => {
    if (el.family === 'shape') return el.label || `${el.kind[0].toUpperCase()}${el.kind.slice(1)}`
    switch (el.kind) {
      case 'sticky':
      case 'text':
        return el.text
      case 'chart':
      case 'table':
      case 'insight':
      case 'revenue':
        return el.title
      case 'kpi':
        return el.label
      case 'image':
        return el.caption || 'Image'
      case 'emoji':
        return el.emoji
      case 'frame':
        return el.name
    }
  })()
  const line = (pick ?? '').replace(/\s+/g, ' ').trim()
  return line || 'Untitled'
}

export function rankedTally(tally: Record<string, number> | null, elements: CanvasElement[]) {
  if (!tally) return []
  const byId = new Map(elements.map((e) => [e.id, e]))
  return Object.entries(tally)
    .map(([id, count]) => ({ id, count, label: labelOf(byId.get(id)) }))
    .sort((a, b) => b.count - a.count)
}

export function VoteLayer() {
  const vote = useSession((s) => s.view?.vote ?? null)
  const elements = useStore((s) => s.elements)
  const camera = useStore((s) => s.camera)
  const canVote = useStore((s) => s.canComment())

  const mine = useMemo(() => {
    const counts = new Map<string, number>()
    for (const id of vote?.mine ?? []) counts.set(id, (counts.get(id) ?? 0) + 1)
    return counts
  }, [vote?.mine])

  const top = useMemo(() => {
    if (!vote?.tally) return 0
    return Math.max(0, ...Object.values(vote.tally))
  }, [vote?.tally])

  if (!vote) return null
  const left = vote.per - vote.mine.length

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-label="Voting">
      {elements.map((el) => {
        if (!votable(el)) return null
        const p = worldToScreen({ x: el.x + el.w, y: el.y }, camera)
        if (p.x < -40 || p.y < -40 || p.x > window.innerWidth + 40 || p.y > window.innerHeight + 40) return null

        if (vote.phase === 'revealed') {
          const count = vote.tally?.[el.id] ?? 0
          if (!count) return null
          const lead = count === top
          return (
            <span
              key={el.id}
              className="vote-count absolute top-0 left-0"
              data-lead={lead}
              style={{ transform: `translate(${p.x - 14}px, ${p.y - 14}px)` }}
              title={`${count} dot${count === 1 ? '' : 's'}`}
            >
              {count}
            </span>
          )
        }

        const n = mine.get(el.id) ?? 0
        return (
          <span
            key={el.id}
            className="absolute top-0 left-0 flex items-center gap-0.5"
            style={{ transform: `translate(${p.x - 14}px, ${p.y - 14}px)` }}
          >
            <button
              data-interactive
              className="vote-dot pointer-events-auto"
              data-mine={n > 0}
              disabled={!canVote || left <= 0}
              title={
                !canVote
                  ? 'Viewers cannot vote'
                  : left <= 0
                    ? 'No dots left — take one back to move it'
                    : `Spend a dot here (${left} left)`
              }
              aria-label={`Vote for ${labelOf(el)}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => act({ a: 'vote.cast', id: el.id })}
            >
              {n > 0 ? n : '+'}
            </button>
            {n > 0 && (
              <button
                data-interactive
                className="vote-undo pointer-events-auto"
                title="Take a dot back"
                aria-label={`Remove a vote from ${labelOf(el)}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => act({ a: 'vote.retract', id: el.id })}
              >
                −
              </button>
            )}
          </span>
        )
      })}
    </div>
  )
}
