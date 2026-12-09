/* ------------------------------------------------------------------ *
 * Export as an image, or as a PDF.
 *
 * A board full of charts exists to end up somewhere else — a deck, a doc, a
 * message — so the two ways it gets there, a file and the clipboard, are
 * both one click from here.
 *
 * What can be exported is whatever is already a unit on the board: the
 * selection, the whole thing, or any frame. A frame exports to its own
 * edges rather than to what it contains, because that is what someone drew
 * a frame for — it is the crop.
 *
 * A PDF is the same pictures on pages: one page for a single choice, or —
 * the reason to want a PDF at all — every frame as its own page, in reading
 * order, which is how a board of frames becomes a deck.
 * ------------------------------------------------------------------ */

import { useEffect, useMemo, useState } from 'react'
import {
  copyBlobToClipboard,
  downloadBlob,
  exportFilename,
  exportSize,
  renderPng,
} from '../lib/export'
import { buildPdf, type PdfPage } from '../lib/pdf'
import { boxesIntersect, rotatedBounds, type Box } from '../lib/math'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { IconClose, IconCopy, IconFrame, IconImage } from './Icons'

const SCALES = [
  { value: 1, label: '1×', hint: 'Actual size' },
  { value: 2, label: '2×', hint: 'Sharp on a retina screen — the usual choice' },
  { value: 3, label: '3×', hint: 'For print, or for zooming into on a projector' },
]

interface Scope {
  id: string
  label: string
  hint: string
  /** Null means the whole board. */
  ids: string[] | null
  /** Set for a frame: the exact crop. */
  bounds: Box | null
  /** Appended to the filename. */
  suffix?: string
  /** PDF only: several pages, one per entry. */
  pages?: Scope[]
}

type Format = 'png' | 'pdf'

/** A world unit is a CSS pixel; a PDF point is 1/72 in, a CSS pixel 1/96. */
const PT_PER_UNIT = 0.75

/** Frames in reading order: top to bottom by row, then left to right. */
function readingOrder(a: Scope, b: Scope): number {
  const ab = a.bounds!
  const bb = b.bounds!
  // Frames whose tops are within half the shorter one's height share a row.
  const sameRow = Math.abs(ab.y - bb.y) < Math.min(ab.h, bb.h) / 2
  return sameRow ? ab.x - bb.x : ab.y - bb.y
}

export function ExportDialog() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener('colab:export', show)
    return () => window.removeEventListener('colab:export', show)
  }, [])

  if (!open) return null
  return <Dialog onClose={() => setOpen(false)} />
}

function Dialog({ onClose }: { onClose: () => void }) {
  const elements = useStore((s) => s.elements)
  const selection = useStore((s) => s.selection)
  const boardName = useStore((s) => s.boardName)
  const theme = useStore((s) => s.resolvedTheme)
  const setNotice = useTransient((s) => s.setNotice)

  const [format, setFormat] = useState<Format>('png')
  const [scale, setScale] = useState(2)
  const [background, setBackground] = useState(true)
  const [busy, setBusy] = useState<'copy' | 'file' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const scopes = useMemo<Scope[]>(() => {
    const out: Scope[] = []
    if (selection.length) {
      out.push({
        id: 'selection',
        label: `Selection — ${selection.length} item${selection.length > 1 ? 's' : ''}`,
        hint: 'Just what is selected, trimmed to fit it',
        ids: selection,
        bounds: null,
        suffix: 'selection',
      })
    }
    out.push({
      id: 'board',
      label: 'Whole board',
      hint: `Everything on it — ${elements.length} item${elements.length === 1 ? '' : 's'}`,
      ids: null,
      bounds: null,
    })
    for (const el of elements) {
      if (el.family !== 'block' || el.kind !== 'frame') continue
      const box = { x: el.x, y: el.y, w: el.w, h: el.h }
      // Anything the frame overlaps, not only what it wholly contains: the
      // crop cuts a half-in element off at the edge, which is what the frame
      // looks like on the board.
      const inside = elements
        .filter((other) => other.id !== el.id && boxesIntersect(box, rotatedBounds(other)))
        .map((other) => other.id)
      out.push({
        id: el.id,
        label: el.name || 'Frame',
        hint: `Cut to the frame — ${inside.length} item${inside.length === 1 ? '' : 's'} in it`,
        ids: inside,
        bounds: box,
        suffix: el.name || 'frame',
      })
    }
    return out
  }, [elements, selection])

  // For a PDF, "every frame, one per page" leads the list when there are frames.
  const choices = useMemo<Scope[]>(() => {
    if (format !== 'pdf') return scopes
    const frames = scopes.filter((s) => s.bounds && s.ids && s.ids.length).sort(readingOrder)
    if (!frames.length) return scopes
    return [
      {
        id: 'frames',
        label: `All frames — ${frames.length} page${frames.length === 1 ? '' : 's'}`,
        hint: 'Each frame on its own page, top to bottom, left to right',
        ids: null,
        bounds: null,
        suffix: 'frames',
        pages: frames,
      },
      ...scopes,
    ]
  }, [scopes, format])

  const [scopeId, setScopeId] = useState(scopes[0]?.id ?? 'board')
  const scope = choices.find((s) => s.id === scopeId) ?? choices[0]
  const size = scope && !scope.pages ? exportSize({ ids: scope.ids, bounds: scope.bounds, scale }) : null
  const empty = scope?.pages ? false : !size || (scope.ids !== null && scope.ids.length === 0)

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  /** Every page drawn as a JPEG, then bound into one file. */
  const runPdf = async () => {
    const pages = scope.pages ?? [scope]
    const out: PdfPage[] = []
    for (const page of pages) {
      const result = await renderPng({ ids: page.ids, bounds: page.bounds, scale, background: true, format: 'image/jpeg' })
      out.push({
        jpeg: new Uint8Array(await result.blob.arrayBuffer()),
        width: result.width,
        height: result.height,
        pageWidth: (result.width / result.scale) * PT_PER_UNIT,
        pageHeight: (result.height / result.scale) * PT_PER_UNIT,
      })
    }
    downloadBlob(buildPdf(out, boardName), exportFilename(boardName, scope.suffix).replace(/\.png$/i, '.pdf'))
    setNotice(`Saved a PDF of ${out.length} page${out.length === 1 ? '' : 's'}.`)
    onClose()
  }

  const run = async (mode: 'copy' | 'file') => {
    if (!scope || empty) return
    setBusy(mode)
    setProblem(null)
    try {
      if (format === 'pdf') return await runPdf()
      const result = await renderPng({
        ids: scope.ids,
        bounds: scope.bounds,
        scale,
        background,
      })
      const measured = `${result.width} × ${result.height}`

      if (mode === 'file') {
        downloadBlob(result.blob, exportFilename(boardName, scope.suffix))
        setNotice(`Saved ${measured} as a PNG.`)
        onClose()
        return
      }

      if (await copyBlobToClipboard(result.blob)) {
        setNotice(`Copied ${measured} to the clipboard.`)
        onClose()
        return
      }
      setProblem('This browser would not take an image on the clipboard. Download it instead.')
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The export did not finish.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div
      className="scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Export as an image"
      data-interactive
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="island island-solid rise w-[min(420px,100%)] p-0">
        <header className="flex items-center justify-between border-b border-[var(--color-line)] px-4 py-3">
          <h2 className="text-[13.5px] font-semibold text-[var(--color-ink-900)]">Export</h2>
          <button
            className="grid h-6 w-6 place-items-center rounded-md text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
            onClick={onClose}
            aria-label="Close"
          >
            <IconClose size={15} />
          </button>
        </header>

        <div className="space-y-4 p-4">
          <section>
            <span className="menu-label">Format</span>
            <div className="seg-track mt-1.5" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
              <button className="seg-tile" data-active={format === 'png'} onClick={() => setFormat('png')}>
                PNG image
              </button>
              <button
                className="seg-tile"
                data-active={format === 'pdf'}
                onClick={() => {
                  setFormat('pdf')
                  // A PDF is usually wanted for its pages; start there when there are frames.
                  setScopeId('frames')
                }}
              >
                PDF
              </button>
            </div>
          </section>

          <section>
            <span className="menu-label">What</span>
            <div className="thin-scroll mt-1.5 max-h-[188px] space-y-0.5 overflow-y-auto">
              {choices.map((s) => (
                <button
                  key={s.id}
                  className="menu-row"
                  data-active={s.id === scopeId}
                  onClick={() => setScopeId(s.id)}
                >
                  {s.bounds || s.pages ? <IconFrame size={14} /> : <IconImage size={14} />}
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate">{s.label}</span>
                    <span className="block truncate text-[10.5px] font-normal text-[var(--color-ink-400)]">
                      {s.hint}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <span className="menu-label">Size</span>
            <div className="seg-track mt-1.5" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
              {SCALES.map((s) => (
                <button
                  key={s.value}
                  className="seg-tile"
                  data-active={scale === s.value}
                  title={s.hint}
                  onClick={() => setScale(s.value)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </section>

          {format === 'png' && (
          <section>
            <span className="menu-label">Background</span>
            <div className="seg-track mt-1.5" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
              <button className="seg-tile" data-active={background} onClick={() => setBackground(true)}>
                Paper
              </button>
              <button className="seg-tile" data-active={!background} onClick={() => setBackground(false)}>
                Transparent
              </button>
            </div>
          </section>
          )}

          <p className="text-[11px] leading-relaxed text-[var(--color-ink-400)]">
            {scope?.pages
              ? `${scope.pages.length} page${scope.pages.length === 1 ? '' : 's'}, each the size of its frame, drawn in the ${theme} theme. Empty frames are left out.`
              : empty
              ? scope.bounds
                ? 'Nothing to draw — this frame is empty.'
                : 'Nothing to draw — the board is empty.'
              : `${size!.width} × ${size!.height} pixels, drawn in the ${theme} theme it is wearing now.`}
            {size && size.scale < scale && ' Reduced to keep the image inside what browsers will write.'}
          </p>

          {problem && (
            <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-[11.5px] leading-relaxed text-rose-500">
              {problem}
            </p>
          )}

          <div className="flex items-center gap-2">
            {format === 'png' && (
            <button
              className="panel-btn flex-1"
              disabled={empty || busy !== null}
              onClick={() => run('copy')}
            >
              <IconCopy size={14} />
              {busy === 'copy' ? 'Copying…' : 'Copy image'}
            </button>
            )}
            <button
              className="panel-btn flex-1"
              data-solid="true"
              disabled={empty || busy !== null}
              onClick={() => run('file')}
            >
              {busy === 'file' ? 'Drawing…' : format === 'pdf' ? 'Download PDF' : 'Download PNG'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
