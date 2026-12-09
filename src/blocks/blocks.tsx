/* ------------------------------------------------------------------ *
 * Block renderers.
 *
 * Blocks are ordinary DOM, positioned in world space by the layer above and
 * scaled by the camera transform. They are pointer-inert by default so the
 * geometric picker stays authoritative; only editors and hoverable chart
 * internals opt back in.
 * ------------------------------------------------------------------ */

import { useRef } from 'react'
import { Chart, Sparkline } from '../charts/Chart'
import { HandFrame } from '../charts/marks'
import { hashSeed } from '../lib/id'
import { useAutoFocus } from '../lib/useAutoFocus'
import { onPaper, themed } from '../lib/theme'
import { withAlpha } from '../lib/colors'
import { describeEmoji } from '../lib/emoji'
import { signedPercent } from '../lib/format'
import { useStore } from '../state/store'
import type {
  ChartElement,
  EmojiElement,
  FrameElement,
  ImageElement,
  InsightElement,
  KpiElement,
  RevenueElement,
  StickyElement,
  TextElement,
} from '../types'
import { BlockEditor } from './BlockEditor'
import { useStaticRender } from './StaticRender'
import { LiveBadge } from '../ui/Sources'

/* -------------------------------- sticky -------------------------------- */

export function StickyNote({ el, editing }: { el: StickyElement; editing: boolean }) {
  const update = useStore((s) => s.updateElement)
  const theme = useStore((s) => s.resolvedTheme)
  const ink = onPaper(theme)
  // The invitation is for people who can take it up — not a viewer, not the public page.
  const canEdit = useStore((s) => s.canEdit())

  return (
    <div
      className="sticky-note relative flex h-full w-full flex-col p-4"
      style={{ background: themed(el.color, theme) }}
    >
      {editing ? (
        <BlockEditor
          value={el.text}
          onChange={(text) => update(el.id, { text } as Partial<StickyElement>)}
          historyLabel="Edit note"
          placeholder="Type…"
          className={el.handwritten ? 'hand' : ''}
          style={{
            fontSize: el.fontSize,
            lineHeight: 1.32,
            color: ink,
            fontWeight: el.handwritten ? 600 : 450,
          }}
        />
      ) : (
        <div
          className={`h-full w-full overflow-hidden whitespace-pre-wrap break-words ${el.handwritten ? 'hand' : ''}`}
          style={{
            fontSize: el.fontSize,
            lineHeight: 1.32,
            color: el.text ? ink : 'var(--color-ink-400)',
            fontWeight: el.handwritten ? 600 : 450,
          }}
        >
          {el.text || (canEdit ? 'Double-click to write' : '')}
        </div>
      )}
    </div>
  )
}

/* --------------------------------- text --------------------------------- */

export function TextBlock({ el, editing }: { el: TextElement; editing: boolean }) {
  const update = useStore((s) => s.updateElement)
  const theme = useStore((s) => s.resolvedTheme)

  const shared: React.CSSProperties = {
    fontSize: el.fontSize,
    fontWeight: el.handwritten ? 600 : el.weight,
    color: themed(el.color, theme),
    textAlign: el.align,
    lineHeight: 1.28,
  }

  return (
    <div className="h-full w-full">
      {editing ? (
        <BlockEditor
          value={el.text}
          onChange={(text) => update(el.id, { text } as Partial<TextElement>)}
          historyLabel="Edit text"
          placeholder="Text"
          className={el.handwritten ? 'hand' : ''}
          style={shared}
          autoGrow={(h) => {
            // Only write back when the box genuinely needs to change size.
            const next = Math.max(h, el.fontSize * 1.3)
            if (Math.abs(next - el.h) > 1) update(el.id, { h: next } as Partial<TextElement>)
          }}
        />
      ) : (
        <div
          className={`h-full w-full whitespace-pre-wrap break-words ${el.handwritten ? 'hand' : ''}`}
          style={{ ...shared, color: el.text ? themed(el.color, theme) : 'var(--color-ink-300)' }}
        >
          {el.text || 'Text'}
        </div>
      )}
    </div>
  )
}

/* ---------------------------------- kpi --------------------------------- */

export function KpiCard({ el }: { el: KpiElement }) {
  const theme = useStore((s) => s.resolvedTheme)
  const drawn = el.sketch !== false
  const seed = hashSeed(el.id)
  // For an inverted metric like churn, a fall is the good news.
  const good = el.invertDelta ? (el.delta ?? 0) <= 0 : (el.delta ?? 0) >= 0
  return (
    <div
      className={`block-card relative flex h-full w-full flex-col justify-between p-4 ${drawn ? 'block-card-drawn' : ''}`}
    >
      {drawn && <HandFrame w={el.w} h={el.h} seed={seed} color="var(--color-line-strong)" />}
      <div className="flex items-start justify-between gap-2">
        <span
          className={`truncate text-[var(--color-ink-500)] ${drawn ? 'hand text-[15px] font-semibold' : 'text-[12px] font-medium'}`}
        >
          {el.label}
        </span>
        {el.delta !== null && (
          <span
            className={`tnum shrink-0 px-1.5 py-0.5 text-[10px] font-semibold ${drawn ? 'hand-chip text-[12px]' : 'rounded-full'}`}
            style={{
              background: good
                ? theme === 'dark' ? 'rgba(16,185,129,0.18)' : 'rgba(16,185,129,0.12)'
                : theme === 'dark' ? 'rgba(244,63,94,0.18)' : 'rgba(244,63,94,0.12)',
              color: good
                ? theme === 'dark' ? '#4ADE9A' : '#047857'
                : theme === 'dark' ? '#FF8A9E' : '#be123c',
            }}
          >
            {signedPercent(el.delta)}
          </span>
        )}
      </div>

      <div
        className={`mt-1 truncate leading-none font-semibold text-[var(--color-ink-900)] ${
          drawn ? 'hand text-[34px]' : 'tnum text-[26px] tracking-[-0.02em]'
        }`}
      >
        {el.value}
      </div>

      {el.spark ? (
        <div className="mt-2 -mb-1">
          <Sparkline
            data={el.spark}
            width={Math.max(40, el.w - 32)}
            height={34}
            color={el.accent}
            sketchy={drawn}
            seed={seed}
          />
        </div>
      ) : (
        <div className={`text-[var(--color-ink-400)] ${drawn ? 'hand text-[13px]' : 'text-[11px]'}`}>
          {el.caption ?? ''}
        </div>
      )}
    </div>
  )
}

/* -------------------------------- revenue ------------------------------- */

export function RevenueCard({ el }: { el: RevenueElement }) {
  const theme = useStore((s) => s.resolvedTheme)
  const accent = themed(el.accent, theme)
  const drawn = el.sketch !== false
  const seed = hashSeed(el.id)
  return (
    <div className={`block-card relative flex h-full w-full flex-col p-4 ${drawn ? 'block-card-drawn' : ''}`}>
      {drawn && <HandFrame w={el.w} h={el.h} seed={seed} color="var(--color-line-strong)" />}

      <div
        className={`relative overflow-hidden p-4 ${
          drawn ? 'hand-box' : 'rounded-xl border border-[var(--color-line)]'
        }`}
      >
        <div className={`text-[var(--color-ink-500)] ${drawn ? 'hand text-[15px] font-semibold' : 'text-[12px] font-medium'}`}>
          {el.title}
        </div>
        <div
          className={`mt-1.5 leading-none font-semibold text-[var(--color-ink-900)] ${
            drawn ? 'hand text-[38px]' : 'tnum text-[30px] tracking-[-0.025em]'
          }`}
        >
          {el.total}
        </div>
        {/* A coin in the corner. Ruled: a gradient tile. Drawn: a scrawled
            circle with the currency mark inside it, the way anyone doodles
            money in a margin. */}
        {drawn ? (
          <div
            className="pointer-events-none absolute -right-2 -bottom-3 grid h-16 w-16 -rotate-6 place-items-center"
            style={{
              border: `2px solid ${accent}`,
              borderRadius: '48% 52% 45% 55% / 55% 45% 55% 45%',
              color: accent,
            }}
          >
            <span className="hand text-[26px] font-bold">$</span>
          </div>
        ) : (
          <>
            <div
              className="pointer-events-none absolute -right-3 -bottom-4 h-20 w-20 rotate-12 rounded-2xl"
              style={{ background: `linear-gradient(140deg, ${accent}, ${withAlpha(accent, 0.55)})`, opacity: 0.9 }}
            />
            <div className="pointer-events-none absolute right-6 bottom-4 text-[22px] font-bold text-white/90">$</div>
          </>
        )}
      </div>

      <div className="mt-3 grid flex-1 grid-cols-3 gap-2.5">
        {el.breakdown.slice(0, 3).map((b, i) => (
          <div
            key={b.label}
            className={`px-3 py-2.5 ${
              drawn
                ? i % 2
                  ? 'hand-box-alt'
                  : 'hand-box'
                : 'rounded-xl border border-[var(--color-line)]'
            }`}
          >
            <div className={`truncate text-[var(--color-ink-500)] ${drawn ? 'hand text-[13px]' : 'text-[11px]'}`}>
              {b.label}
            </div>
            <div
              className={`mt-1 truncate font-semibold text-[var(--color-ink-900)] ${
                drawn ? 'hand text-[20px]' : 'tnum text-[17px]'
              }`}
            >
              {b.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* --------------------------------- chart -------------------------------- */

export function ChartBlock({ el }: { el: ChartElement }) {
  const headerH = el.subtitle ? 46 : 30
  // An export catches one instant, so the ink has to already be down.
  const still = useStaticRender()
  // Undefined reads as drawn: boards made before the drawn hand existed pick
  // it up, and only an explicit `false` puts the ruler back.
  const drawn = el.sketch !== false
  const seed = hashSeed(el.id)
  return (
    <div className={`block-card relative flex h-full w-full flex-col p-4 ${drawn ? 'block-card-drawn' : ''}`}>
      {drawn && (
        <HandFrame w={el.w} h={el.h} seed={seed} roughness={el.roughness ?? 1} color="var(--color-line-strong)" />
      )}
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span
          className={`truncate font-semibold text-[var(--color-ink-900)] ${drawn ? 'hand text-[17px]' : 'text-[13px]'}`}
        >
          {el.title}
        </span>
        <LiveBadge source={el.source} />
        {el.subtitle && (
          <span
            className={`shrink-0 truncate text-[var(--color-ink-400)] ${drawn ? 'hand text-[13px]' : 'text-[11px]'}`}
          >
            {el.subtitle}
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1">
        <Chart
          kind={el.chart}
          labels={el.labels}
          series={el.series}
          width={Math.max(60, el.w - 32)}
          height={Math.max(60, el.h - 32 - headerH)}
          accent={el.accent}
          centerLabel={el.centerLabel}
          centerValue={el.centerValue}
          xTitle={el.xTitle}
          yTitle={el.yTitle}
          sketchy={drawn}
          seed={seed}
          roughness={el.roughness ?? 1}
          animate={!still}
        />
      </div>
    </div>
  )
}

/* -------------------------------- insight ------------------------------- */

export function InsightBlock({ el }: { el: InsightElement }) {
  const theme = useStore((s) => s.resolvedTheme)
  const accent = themed(el.accent, theme)
  return (
    <div
      className="block-card flex h-full w-full flex-col overflow-hidden p-4"
      style={{
        borderColor: withAlpha(accent, 0.28),
        background: `linear-gradient(168deg, ${withAlpha(accent, theme === 'dark' ? 0.12 : 0.05)}, var(--color-surface) 55%)`,
      }}
    >
      <div className="mb-2 flex items-center gap-2">
        <span
          className="grid h-5 w-5 place-items-center rounded-md text-[10px] font-bold text-white"
          style={{ background: accent }}
        >
          {el.source === 'ai' ? '✦' : '“'}
        </span>
        <span className="truncate text-[13px] font-semibold text-[var(--color-ink-900)]">{el.title}</span>
        {el.source === 'ai' && (
          <span
            className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold tracking-wide uppercase"
            style={{ background: withAlpha(accent, theme === 'dark' ? 0.2 : 0.12), color: accent }}
          >
            AI
          </span>
        )}
      </div>

      {el.body && (
        <p className="text-[12.5px] leading-[1.55] text-[var(--color-ink-700)]">{el.body}</p>
      )}

      {el.bullets.length > 0 && (
        <ul className="thin-scroll mt-2 min-h-0 flex-1 space-y-1.5 overflow-auto pr-1">
          {el.bullets.map((b, i) => (
            <li key={i} className="flex gap-2 text-[12.5px] leading-[1.45] text-[var(--color-ink-700)]">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full" style={{ background: accent }} />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* --------------------------------- image -------------------------------- */

export function ImageBlock({ el }: { el: ImageElement }) {
  return (
    <figure className="block-card h-full w-full overflow-hidden p-0">
      <img src={el.src} alt={el.caption ?? ''} className="h-full w-full object-cover" draggable={false} />
      {el.caption && (
        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent px-3 py-2 text-[11px] font-medium text-white">
          {el.caption}
        </figcaption>
      )}
    </figure>
  )
}

/* --------------------------------- emoji -------------------------------- */

export function EmojiBlock({ el }: { el: EmojiElement }) {
  return (
    <div
      className="grid h-full w-full place-items-center select-none"
      role="img"
      aria-label={describeEmoji(el.emoji)}
      style={{
        // Cap the glyph on the shorter side so a stretched box never clips it.
        fontSize: Math.max(8, Math.min(el.w, el.h) * 0.86),
        lineHeight: 1,
        // Colour fonts ignore `color`, but the family choice matters: ask for
        // the platform's emoji face so no text font gets to render a box.
        fontFamily:
          '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif',
      }}
    >
      {el.emoji}
    </div>
  )
}

/* --------------------------------- frame -------------------------------- */

export function FrameBlock({ el, editing }: { el: FrameElement; editing: boolean }) {
  const update = useStore((s) => s.updateElement)
  const nameRef = useAutoFocus<HTMLInputElement>()
  const opened = useRef(false)

  return (
    <div className="relative h-full w-full">
      <div
        className="absolute -top-6 left-0 max-w-full truncate text-[12px] font-semibold text-[var(--color-ink-500)]"
        style={{ pointerEvents: editing ? 'auto' : 'none' }}
      >
        {editing ? (
          <input
            ref={nameRef}
            data-interactive
            data-typing
            className="w-40 rounded border border-[var(--color-line)] bg-[var(--color-surface)] px-1.5 py-0.5 text-[12px] outline-none"
            value={el.name}
            onChange={(e) => {
              if (!opened.current) {
                opened.current = true
                useStore.getState().pushHistory('Rename frame')
              }
              update(el.id, { name: e.target.value } as Partial<FrameElement>)
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter' || e.key === 'Escape') useStore.getState().setEditing(null)
            }}
          />
        ) : (
          el.name
        )}
      </div>
      <div className="h-full w-full rounded-2xl border-2 border-dashed border-[var(--color-line-strong)] bg-[color-mix(in_srgb,var(--color-surface)_35%,transparent)]" />
    </div>
  )
}
