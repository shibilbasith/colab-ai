import { useEffect, useRef, useState } from 'react'
import { clearSnapshot } from '../state/persist'
import { buildSeedBoard } from '../state/seed'
import { useStore } from '../state/store'
import type { CanvasPattern } from '../lib/background'
import type { Theme } from '../lib/theme'
import { IconDotGrid, IconGrid, IconImage, IconImport, IconMenu, IconPlain, IconTrash } from './Icons'

type Tile<T> = { value: T; label: string; hint: string; icon: React.ReactNode }

const THEMES: Tile<Theme>[] = [
  { value: 'light', label: 'Light', hint: 'Always light', icon: <SunIcon /> },
  { value: 'dark', label: 'Dark', hint: 'Always dark', icon: <MoonIcon /> },
  { value: 'system', label: 'System', hint: 'Follow the operating system setting', icon: <SystemIcon /> },
]

const PATTERNS: Tile<CanvasPattern>[] = [
  { value: 'grid', label: 'Grid', hint: 'Ruled mesh, every fifth line stronger', icon: <IconGrid size={15} /> },
  { value: 'dots', label: 'Dots', hint: 'Dotted lattice — lighter under dense boards', icon: <IconDotGrid size={15} /> },
  { value: 'plain', label: 'Plain', hint: 'No backdrop at all', icon: <IconPlain size={15} /> },
]

export function MainMenu() {
  const [open, setOpen] = useState(false)
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const pattern = useStore((s) => s.canvasPattern)
  const setCanvasPattern = useStore((s) => s.setCanvasPattern)
  const zoomToFit = useStore((s) => s.zoomToFit)
  const canEdit = useStore((s) => s.canEdit())
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div ref={ref} className="relative" data-interactive>
      <button
        className="tool-btn"
        data-active={open}
        aria-label="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        // The native tip would otherwise sit on top of the panel it opened.
        title={open ? undefined : 'Menu'}
        onClick={() => setOpen((v) => !v)}
      >
        <IconMenu size={18} />
      </button>

      {open && (
        <div className="island island-solid rise absolute top-[46px] left-0 z-40 w-[250px] p-2.5" role="menu">
          <SettingRow label="Theme" hint="Theme (⌥⇧D)" options={THEMES} value={theme} onChange={setTheme} />
          <SettingRow
            label="Background"
            hint="Background (')"
            options={PATTERNS}
            value={pattern}
            onChange={setCanvasPattern}
          />

          <Divider />

          <MenuRow onClick={() => zoomToFit()} icon={<FitIcon />} shortcut="⇧1">
            Zoom to fit
          </MenuRow>

          {canEdit && (
            <MenuRow
              icon={<IconImport size={15} />}
              onClick={() => {
                setOpen(false)
                window.dispatchEvent(new CustomEvent('colab:import-data'))
              }}
            >
              Import a spreadsheet…
            </MenuRow>
          )}

          <MenuRow
            icon={<IconImage size={15} />}
            shortcut="⌘⇧E"
            onClick={() => {
              setOpen(false)
              window.dispatchEvent(new CustomEvent('colab:export'))
            }}
          >
            Export image…
          </MenuRow>

          {canEdit && (
            <>
              <Divider />
              <MenuRow
                danger
                icon={<IconTrash size={15} />}
                onClick={() => {
                  if (!confirm('Reset the board for everyone connected? This cannot be undone.')) return
                  const store = useStore.getState()
                  store.pushHistory('Reset canvas')
                  useStore.setState({ elements: buildSeedBoard().elements, comments: [], selection: [] })
                  if (store.boardId) clearSnapshot(store.boardId)
                  setOpen(false)
                }}
              >
                Reset canvas
              </MenuRow>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/* ------------------------------- pieces -------------------------------- */

function SettingRow<T extends string>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string
  hint: string
  options: Tile<T>[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="setting-row" title={hint}>
      <span className="setting-row-label">{label}</span>
      <div className="icon-seg" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            className="icon-seg-btn"
            data-active={value === o.value}
            aria-pressed={value === o.value}
            aria-label={o.label}
            title={`${o.label} — ${o.hint}`}
            onClick={() => onChange(o.value)}
          >
            {o.icon}
          </button>
        ))}
      </div>
    </div>
  )
}

function Divider() {
  return <div className="my-2.5 h-px bg-[var(--color-line)]" />
}

function MenuRow({
  children,
  icon,
  shortcut,
  onClick,
  danger,
}: {
  children: React.ReactNode
  icon: React.ReactNode
  shortcut?: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-1.5 py-[7px] text-[12.5px] font-medium transition ${
        danger
          ? 'text-rose-500 hover:bg-rose-500/10'
          : 'text-[var(--color-ink-700)] hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-text)]'
      }`}
    >
      <span className="shrink-0 opacity-80">{icon}</span>
      <span className="flex-1 text-left">{children}</span>
      {shortcut && <span className="kbd shrink-0">{shortcut}</span>}
    </button>
  )
}

/* ------------------------------- glyphs -------------------------------- */

function SunIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.6v2M12 19.4v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.6 12h2M19.4 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
      <path d="M20 14.2A8.4 8.4 0 0 1 9.8 4a8.4 8.4 0 1 0 10.2 10.2Z" />
    </svg>
  )
}

function SystemIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M8.5 20h7M12 16.5V20" />
    </svg>
  )
}

function FitIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    </svg>
  )
}
