/* ------------------------------------------------------------------ *
 * The table's own panel.
 *
 * The twin of the chart panel, for the same reason: a table carries data,
 * not just style, and the left style island speaks stroke and fill. Cells
 * are typed into on the board itself — this is for the structure around
 * them: which columns exist, which of them are numbers, how many rows, and
 * which hand the ruling is drawn in.
 * ------------------------------------------------------------------ */

import { useRef } from 'react'
import {
  addColumn,
  addRow,
  removeColumn,
  removeRow,
  renameColumn,
  squareRows,
  toggleNumeric,
} from '../lib/table'
import { placeChartFromTable } from '../state/insert'
import { useStore } from '../state/store'
import type { CanvasElement, TableElement } from '../types'
import { IconChart, IconClose, IconPlus, IconTrash } from './Icons'
import { SourceSection } from './Sources'

export function TablePanel() {
  const selection = useStore((s) => s.selection)
  const elements = useStore((s) => s.elements)
  const canEdit = useStore((s) => s.canEdit())
  const rightPanel = useStore((s) => s.rightPanel)
  const showStylePanel = useStore((s) => s.showStylePanel)

  const picked = selection.length === 1 ? elements.find((e) => e.id === selection[0]) : undefined
  const el = picked && picked.family === 'block' && picked.kind === 'table' ? picked : null

  if (!el || !canEdit || rightPanel !== 'none' || !showStylePanel) return null

  return <Panel el={el} />
}

function Panel({ el }: { el: TableElement }) {
  const setStylePanel = useStore((s) => s.setStylePanel)
  const openField = useRef<string | null>(null)

  /** Patches are built from the live element — see the chart panel for why. */
  const live = () => {
    const found = useStore.getState().elements.find((e) => e.id === el.id)
    return found && found.family === 'block' && found.kind === 'table' ? found : el
  }

  const type = (field: string, label: string, patch: (t: TableElement) => Partial<TableElement>) => {
    const s = useStore.getState()
    if (openField.current !== field) {
      openField.current = field
      s.pushHistory(label)
    }
    s.updateElement(el.id, patch(live()) as Partial<CanvasElement>)
  }

  const act = (label: string, patch: (t: TableElement) => Partial<TableElement>) => {
    openField.current = null
    const s = useStore.getState()
    s.pushHistory(label)
    s.updateElement(el.id, patch(live()) as Partial<CanvasElement>)
  }

  const drawn = el.sketch !== false
  const rows = squareRows(el.rows, el.columns.length)

  return (
    <aside
      data-interactive
      className="island island-solid thin-scroll rise pointer-events-auto absolute top-[74px] right-3 bottom-[92px] z-20 flex w-[326px] flex-col overflow-hidden"
    >
      <header className="flex items-center justify-between border-b border-[var(--color-line)] px-3.5 py-2.5">
        <h2 className="text-[13px] font-semibold text-[var(--color-ink-900)]">Table</h2>
        <button
          className="grid h-6 w-6 place-items-center rounded-md text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
          onClick={() => setStylePanel(false)}
          title="Hide panels"
        >
          <IconClose size={15} />
        </button>
      </header>

      <div className="thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5">
        <Section label="Title">
          <input
            className="field"
            value={el.title}
            placeholder="Table title"
            onChange={(e) => type('title', 'Rename table', () => ({ title: e.target.value }))}
            onBlur={() => (openField.current = null)}
            {...typingProps}
          />
        </Section>

        <Section label="Live data">
          <SourceSection el={el} />
        </Section>

        <Section label="Chart">
          <button
            className="panel-btn w-full"
            disabled={!el.numeric.length}
            title={
              el.numeric.length
                ? 'A chart of the number columns, placed beside the table'
                : 'Mark a column as numbers with the 123 button first — a chart needs readings'
            }
            onClick={() => {
              const chart = placeChartFromTable(live())
              if (chart) useStore.getState().setSelection([chart.id])
            }}
          >
            <IconChart size={14} />
            Chart this table
          </button>
        </Section>

        <Section
          label="Columns"
          action={
            <button className="ghost-btn" onClick={() => act('Add column', (t) => addColumn(t))}>
              + Column
            </button>
          }
        >
          <div className="space-y-1">
            {el.columns.map((name, c) => (
              <div key={c} className="flex items-center gap-1.5">
                <input
                  className="field min-w-0 flex-1"
                  value={name}
                  placeholder={`Column ${c + 1}`}
                  onChange={(e) => type(`col-${c}`, 'Rename column', (t) => renameColumn(t, c, e.target.value))}
                  onBlur={() => (openField.current = null)}
                  {...typingProps}
                />
                <button
                  className="seg h-6 w-8 shrink-0 rounded-md text-[10.5px] font-semibold"
                  data-active={el.numeric.includes(c)}
                  title={
                    el.numeric.includes(c)
                      ? 'A number column — right aligned'
                      : 'A text column — click to read it as numbers'
                  }
                  onClick={() => act('Change column type', (t) => toggleNumeric(t, c))}
                >
                  123
                </button>
                <button
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--color-ink-400)] transition enabled:hover:bg-rose-50 enabled:hover:text-rose-500 disabled:opacity-30"
                  title="Remove column"
                  disabled={el.columns.length < 2}
                  onClick={() => act('Remove column', (t) => removeColumn(t, c))}
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))}
          </div>
        </Section>

        <Section
          label={`Rows — ${rows.length}`}
          action={
            <button className="ghost-btn" onClick={() => act('Add row', (t) => addRow(t))}>
              + Row
            </button>
          }
        >
          <div className="space-y-1">
            {rows.map((row, r) => (
              <div key={r} className="flex items-center gap-1.5">
                <span className="tnum w-5 shrink-0 text-right text-[10.5px] font-semibold text-[var(--color-ink-400)]">
                  {r + 1}
                </span>
                {/* A preview, not a field: cells are typed into on the board. */}
                <span className="min-w-0 flex-1 truncate text-[11.5px] text-[var(--color-ink-500)]">
                  {row.some((cell) => String(cell).trim() !== '')
                    ? row.map((cell) => String(cell)).filter(Boolean).join(' · ')
                    : 'Empty — double-click the table to type'}
                </span>
                <button
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--color-ink-400)] transition hover:bg-rose-50 hover:text-rose-500"
                  title="Remove row"
                  onClick={() => act('Remove row', (t) => removeRow(t, r))}
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))}
            {rows.length === 0 && (
              <button className="ghost-btn flex w-full items-center justify-center gap-1" onClick={() => act('Add row', (t) => addRow(t))}>
                <IconPlus size={11} /> First row
              </button>
            )}
          </div>
        </Section>

        <Section label="Hand">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--color-shell)] p-1">
            <button
              className="seg text-[11px] font-medium"
              data-active={drawn}
              title="Ruled with the same pen as the rectangle and ellipse tools"
              onClick={() => act('Draw table by hand', () => ({ sketch: true }))}
            >
              Doodle
            </button>
            <button
              className="seg text-[11px] font-medium"
              data-active={!drawn}
              title="Ruled lines and set type"
              onClick={() => act('Rule table', () => ({ sketch: false }))}
            >
              Clean
            </button>
          </div>
          {drawn && (
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-[var(--color-shell)] p-1">
              {[
                { value: 0.5, label: 'Tidy' },
                { value: 1, label: 'Hand' },
                { value: 1.8, label: 'Loose' },
              ].map((o) => (
                <button
                  key={o.label}
                  className="seg text-[11px] font-medium"
                  data-active={(el.roughness ?? 1) === o.value}
                  onClick={() => act('Change sloppiness', () => ({ roughness: o.value }))}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </Section>

        <Section label="Widths">
          <button
            className="ghost-btn w-full"
            title="Give every column the same share of the table again"
            onClick={() => act('Even column widths', () => ({ widths: undefined }))}
          >
            Even out columns
          </button>
        </Section>
      </div>
    </aside>
  )
}

/* -------------------------------- helpers ------------------------------- */

/** Keep the board's shortcut layer and pointer machine off the form. */
const typingProps = {
  'data-typing': true,
  onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
}

function Section({
  label,
  action,
  children,
}: {
  label: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">{label}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}
