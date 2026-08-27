/* ------------------------------------------------------------------ *
 * The template strip.
 *
 * Every card here creates a real board: the id is handed to the server,
 * and the first client to open the board builds that starter document
 * (src/state/templates.ts). The thumbnails are drawn rather than shipped as
 * images so they follow the theme like everything else.
 * ------------------------------------------------------------------ */

import { useState } from 'react'
import type { TemplateId } from '../../state/templates'
import { IconChevronDown, IconPlus } from '../Icons'

export interface Template {
  id: TemplateId
  name: string
  /** The board's name when it is created from this card. */
  boardName: string
  thumb: React.ReactNode
}

export const TEMPLATES: Template[] = [
  { id: 'blank', name: 'Blank board', boardName: 'Untitled', thumb: <BlankThumb /> },
  { id: 'demo', name: 'Business review', boardName: 'Business review', thumb: <ReviewThumb /> },
  { id: 'retro', name: 'Retrospective', boardName: 'Retrospective', thumb: <ColumnsThumb accents={['#10B981', '#3B82F6', '#F59E0B', '#8B5CF6']} /> },
  { id: 'flowchart', name: 'Flowchart', boardName: 'Flowchart', thumb: <FlowThumb /> },
  { id: 'kanban', name: 'Kanban', boardName: 'Kanban', thumb: <ColumnsThumb accents={['#64748B', '#3B82F6', '#F59E0B', '#10B981']} /> },
  { id: 'roadmap', name: 'Roadmap planning', boardName: 'Roadmap', thumb: <RoadmapThumb /> },
  { id: 'mindmap', name: 'Mind map', boardName: 'Mind map', thumb: <MindmapThumb /> },
  { id: 'brainstorm', name: 'Brainstorm', boardName: 'Brainstorm', thumb: <BrainstormThumb /> },
]

export function Templates({
  onPick,
  busy,
}: {
  onPick: (template: Template) => void
  busy: TemplateId | null
}) {
  const [open, setOpen] = useState(true)

  return (
    <section className="island-solid rounded-2xl border border-[var(--color-line)] px-5 py-4">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--color-ink-900)]"
      >
        Start from a template
        <IconChevronDown
          size={16}
          className={`text-[var(--color-ink-400)] transition-transform ${open ? '' : '-rotate-90'}`}
        />
      </button>

      {open && (
        <div className="thin-scroll -mx-1 mt-3.5 flex gap-3 overflow-x-auto px-1 pb-1">
          {TEMPLATES.map((template) => (
            <button
              key={template.id}
              onClick={() => onPick(template)}
              disabled={busy !== null}
              className="group w-[150px] shrink-0 text-left disabled:opacity-60"
            >
              <span className="relative block h-[94px] w-full overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] transition group-hover:border-[var(--color-brand-400)] group-hover:shadow-[var(--shadow-card)]">
                {template.thumb}
                {busy === template.id && (
                  <span className="absolute inset-0 grid place-items-center bg-[var(--color-surface)]/70 text-[11.5px] font-medium text-[var(--color-ink-700)]">
                    Creating…
                  </span>
                )}
              </span>
              <span className="mt-2 block truncate text-[12.5px] font-medium text-[var(--color-ink-700)] group-hover:text-[var(--color-ink-900)]">
                {template.name}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

/* ------------------------------ thumbnails ----------------------------- */

function BlankThumb() {
  return (
    <span className="grid h-full w-full place-items-center text-[var(--color-ink-400)]">
      <IconPlus size={22} />
    </span>
  )
}

function ReviewThumb() {
  return (
    <span className="flex h-full w-full flex-col gap-1 p-2">
      <span className="flex gap-1">
        <span className="h-8 flex-1 rounded bg-[var(--color-brand-100)]" />
        <span className="h-8 flex-1 rounded bg-[color-mix(in_srgb,#0EA5E9_28%,transparent)]" />
        <span className="h-8 flex-1 rounded bg-[color-mix(in_srgb,#10B981_28%,transparent)]" />
      </span>
      <span className="flex flex-1 items-end gap-[3px] rounded bg-[var(--color-shell)] p-1.5">
        {[40, 62, 48, 78, 66, 92].map((h, i) => (
          <span key={i} style={{ height: `${h}%` }} className="flex-1 rounded-[2px] bg-[var(--color-brand-400)]" />
        ))}
      </span>
    </span>
  )
}

function ColumnsThumb({ accents }: { accents: string[] }) {
  return (
    <span className="flex h-full w-full gap-1.5 p-2">
      {accents.map((accent, i) => (
        <span key={i} className="flex flex-1 flex-col gap-1">
          <span style={{ background: accent }} className="h-1 rounded-full opacity-80" />
          <span className="h-5 rounded bg-[var(--color-shell)]" />
          <span className="h-5 rounded bg-[var(--color-shell)]" />
        </span>
      ))}
    </span>
  )
}

function FlowThumb() {
  return (
    <svg viewBox="0 0 150 94" className="h-full w-full" aria-hidden>
      <g stroke="var(--color-ink-300)" strokeWidth="1.2" fill="none">
        <path d="M75 26v10M75 58v10" />
      </g>
      <rect x="52" y="10" width="46" height="16" rx="8" fill="var(--color-brand-100)" />
      <path d="M75 36 96 47 75 58 54 47Z" fill="color-mix(in srgb, #F59E0B 28%, transparent)" />
      <rect x="52" y="68" width="46" height="16" rx="4" fill="color-mix(in srgb, #10B981 28%, transparent)" />
    </svg>
  )
}

function RoadmapThumb() {
  return (
    <span className="flex h-full w-full flex-col justify-center gap-1.5 p-2.5">
      {[
        { w: '86%', c: 'var(--color-brand-400)' },
        { w: '62%', c: '#0EA5E9' },
        { w: '44%', c: '#10B981' },
        { w: '30%', c: 'var(--color-line-strong)' },
      ].map((bar, i) => (
        <span key={i} className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-ink-300)]" />
          <span style={{ width: bar.w, background: bar.c }} className="h-2.5 rounded-full opacity-85" />
        </span>
      ))}
    </span>
  )
}

function MindmapThumb() {
  return (
    <svg viewBox="0 0 150 94" className="h-full w-full" aria-hidden>
      <g stroke="var(--color-ink-300)" strokeWidth="1.2" fill="none">
        <path d="M62 47 34 24M62 47 34 70M88 47l28-23M88 47l28 23" />
      </g>
      <ellipse cx="75" cy="47" rx="16" ry="10" fill="var(--color-brand-400)" />
      {[
        [34, 24],
        [34, 70],
        [116, 24],
        [116, 70],
      ].map(([cx, cy]) => (
        <rect key={`${cx}-${cy}`} x={cx - 15} y={cy - 7} width="30" height="14" rx="4" fill="var(--color-shell)" stroke="var(--color-line-strong)" strokeWidth="1" />
      ))}
    </svg>
  )
}

function BrainstormThumb() {
  const colors = ['#FEF3C7', '#FFE4E6', '#DCFCE7', '#DBEAFE', '#EDE9FE', '#FFEDD5']
  return (
    <span className="grid h-full w-full grid-cols-3 gap-1.5 p-2">
      {colors.map((color) => (
        <span key={color} style={{ background: color }} className="rounded-[3px]" />
      ))}
    </span>
  )
}
