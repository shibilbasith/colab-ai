/* ------------------------------------------------------------------ *
 * The three menus the home screen needs: a dropdown shell, the rows that
 * go in it, and the pill-shaped select the filter bar is built from.
 * ------------------------------------------------------------------ */

import { useEffect, useRef, useState } from 'react'
import { IconCheck, IconChevronDown } from '../Icons'

/** Close on a click elsewhere or on Escape — the two ways every menu shuts. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open, close])

  return ref
}

export function MenuPanel({
  align = 'left',
  width = 200,
  className = '',
  children,
}: {
  align?: 'left' | 'right'
  width?: number
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      role="menu"
      style={{ width }}
      className={`island island-solid rise absolute top-[calc(100%+6px)] z-50 p-1.5 ${
        align === 'right' ? 'right-0' : 'left-0'
      } ${className}`}
    >
      {children}
    </div>
  )
}

export function MenuItem({
  children,
  icon,
  onClick,
  danger,
  selected,
}: {
  children: React.ReactNode
  icon?: React.ReactNode
  onClick: () => void
  danger?: boolean
  selected?: boolean
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-[7px] text-left text-[12.5px] font-medium transition ${
        danger
          ? 'text-rose-500 hover:bg-rose-500/10'
          : 'text-[var(--color-ink-700)] hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-text)]'
      }`}
    >
      {icon && <span className="shrink-0 opacity-80">{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {selected && <IconCheck size={14} className="shrink-0 text-[var(--color-brand-text)]" />}
    </button>
  )
}

/* ------------------------------- select -------------------------------- */

export interface Choice<T extends string> {
  value: T
  label: string
}

/** A labelled dropdown: the filter bar's "All boards", "Last opened", … */
export function Select<T extends string>({
  value,
  options,
  onChange,
  width = 170,
}: {
  value: T
  options: Choice<T>[]
  onChange: (value: T) => void
  width?: number
}) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const current = options.find((o) => o.value === value)

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        style={{ width }}
        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-[7px] text-[12.5px] font-medium text-[var(--color-ink-700)] transition hover:border-[var(--color-line-strong)]"
      >
        <span className="truncate">{current?.label ?? ''}</span>
        <IconChevronDown size={14} className="shrink-0 text-[var(--color-ink-400)]" />
      </button>

      {open && (
        <MenuPanel width={Math.max(width, 180)}>
          {options.map((o) => (
            <MenuItem
              key={o.value}
              selected={o.value === value}
              onClick={() => {
                onChange(o.value)
                setOpen(false)
              }}
            >
              {o.label}
            </MenuItem>
          ))}
        </MenuPanel>
      )}
    </div>
  )
}
