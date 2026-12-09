/* ------------------------------------------------------------------ *
 * The bar across the top of the home screen: the wordmark and plan on the
 * left, and on the right the two things you actually do from here —
 * start a board, and manage the account you are signed in as.
 * ------------------------------------------------------------------ */

import { useState } from 'react'
import { navigate } from '../../lib/router'
import type { Theme } from '../../lib/theme'
import { useAuth } from '../../state/auth'
import { useStore } from '../../state/store'
import { PlanChip } from '../billing/PlanChip'
import { IconMoon, IconPlus, IconSignOut, IconSun, IconSystem } from '../Icons'
import { Avatar } from './Avatar'
import { Inbox } from './Inbox'
import { MenuItem, MenuPanel, useDismiss } from './Menu'

const THEMES: { value: Theme; label: string; icon: React.ReactNode }[] = [
  { value: 'light', label: 'Light', icon: <IconSun size={15} /> },
  { value: 'dark', label: 'Dark', icon: <IconMoon size={15} /> },
  { value: 'system', label: 'System', icon: <IconSystem size={15} /> },
]

export function HomeHeader({ onCreate, creating }: { onCreate: () => void; creating: boolean }) {
  return (
    <header className="flex h-[58px] shrink-0 items-center justify-between gap-4 border-b border-[var(--color-line)] bg-[var(--color-surface)] px-5">
      <div className="flex items-center gap-3">
        <span className="text-[19px] font-bold tracking-[-0.02em] text-[var(--color-ink-900)]">
          colab<span className="text-[var(--color-brand-text)]">.ai</span>
        </span>
        <PlanChip />
      </div>

      <div className="flex items-center gap-2.5">
        <button
          onClick={onCreate}
          disabled={creating}
          className="flex items-center gap-1.5 rounded-xl bg-[var(--color-brand-500)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--color-on-brand)] transition hover:bg-[var(--color-brand-600)] disabled:opacity-60"
        >
          <IconPlus size={15} />
          {creating ? 'Creating…' : 'New board'}
        </button>

        <Inbox />
        <AccountMenu />
      </div>
    </header>
  )
}

function AccountMenu() {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const user = useAuth((s) => s.user)
  const logout = useAuth((s) => s.logout)
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)

  if (!user) return null

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account"
        className="rounded-full transition hover:opacity-90"
      >
        <Avatar person={{ ...user, id: user.id }} size={30} ring={false} />
      </button>

      {open && (
        <MenuPanel align="right" width={236}>
          <div className="flex items-center gap-2.5 px-2 py-2">
            <Avatar person={{ ...user, id: user.id }} size={32} ring={false} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-[var(--color-ink-900)]">
                {user.name}
              </span>
              <span className="block truncate text-[11.5px] text-[var(--color-ink-400)]">
                {user.email}
              </span>
            </span>
          </div>

          <div className="my-1.5 h-px bg-[var(--color-line)]" />

          <div className="setting-row">
            <span className="setting-row-label">Theme</span>
            <div className="icon-seg" role="group" aria-label="Theme">
              {THEMES.map((option) => (
                <button
                  key={option.value}
                  className="icon-seg-btn"
                  data-active={theme === option.value}
                  aria-pressed={theme === option.value}
                  aria-label={option.label}
                  title={option.label}
                  onClick={() => setTheme(option.value)}
                >
                  {option.icon}
                </button>
              ))}
            </div>
          </div>

          <div className="my-1.5 h-px bg-[var(--color-line)]" />

          <MenuItem
            icon={<IconSignOut size={15} />}
            onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
          >
            Sign out
          </MenuItem>
        </MenuPanel>
      )}
    </div>
  )
}
