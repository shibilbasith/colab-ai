/* ------------------------------------------------------------------ *
 * Sign in and sign up.
 *
 * One component for both, because they differ by a single field and a verb —
 * splitting them would duplicate the whole form to save an `if`.
 * ------------------------------------------------------------------ */

import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../lib/api'
import { hardNavigate, navigate } from '../../lib/router'
import { useAuth } from '../../state/auth'

type Mode = 'signup' | 'login'

export function AuthScreen({ mode, next }: { mode: Mode; next: string }) {
  const signup = useAuth((s) => s.signup)
  const login = useAuth((s) => s.login)
  const googleAvailable = useAuth((s) => s.googleAvailable)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)

  const isSignup = mode === 'signup'

  useEffect(() => emailRef.current?.focus(), [mode])

  // A failed Google round-trip comes back as a query parameter, not a throw.
  useEffect(() => {
    const reason = new URLSearchParams(location.search).get('error')
    if (reason === 'google_failed') setError('Google sign-in did not complete. Try again.')
    if (reason === 'google_no_email') setError('That Google account has no email address attached.')
  }, [])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      if (isSignup) await signup({ email, password, name: name.trim() || undefined })
      else await login({ email, password })
      navigate(next, { replace: true })
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not reach the server.')
      setBusy(false)
    }
  }

  const swap = () => {
    setError(null)
    navigate(`${isSignup ? '/login' : '/signup'}?next=${encodeURIComponent(next)}`)
  }

  return (
    <div className="relative flex min-h-full w-full flex-col items-center justify-center overflow-auto bg-[var(--color-shell)] px-4 py-12">
      <Backdrop />

      <div className="island-solid rise relative w-full max-w-[400px] rounded-2xl px-8 py-9 shadow-[var(--shadow-lift)]">
        <header className="text-center">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--color-ink-400)] uppercase">
            {isSignup ? 'Get started' : 'Welcome back'}
          </p>
          <h1 className="mt-2 text-[26px] leading-tight font-semibold text-[var(--color-ink-900)]">
            {isSignup ? 'Hi there!' : 'Good to see you'}
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--color-ink-500)]">
            {!isSignup
              ? 'Sign in to get back to your boards.'
              : googleAvailable
                ? 'Choose how you want to sign up.'
                : 'Create an account to start a board.'}
          </p>
        </header>

        {googleAvailable && (
          <>
            <Caption>Continue with</Caption>
            <button
              type="button"
              disabled={busy}
              onClick={() => hardNavigate(`/api/auth/google?next=${encodeURIComponent(next)}`)}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-[14px] font-medium text-[var(--color-ink-900)] transition hover:border-[var(--color-line-strong)] hover:bg-[var(--color-shell)] disabled:opacity-50"
            >
              <GoogleMark />
              Google
            </button>

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-[var(--color-line)]" />
              <span className="text-[11.5px] text-[var(--color-ink-400)]">or</span>
              <span className="h-px flex-1 bg-[var(--color-line)]" />
            </div>
          </>
        )}

        <form onSubmit={submit} className={googleAvailable ? '' : 'mt-6'}>
          {isSignup && (
            <Field label="Name">
              <input
                className={INPUT}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="What should people call you?"
                autoComplete="name"
                maxLength={120}
              />
            </Field>
          )}

          <Field label="Email">
            <input
              ref={emailRef}
              className={INPUT}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
            />
          </Field>

          <Field label="Password" hint={isSignup ? 'At least 8 characters' : undefined}>
            <input
              className={INPUT}
              type="password"
              required
              minLength={isSignup ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={isSignup ? 'new-password' : 'current-password'}
            />
          </Field>

          {error && (
            <p
              role="alert"
              className="mt-3 rounded-lg bg-[color-mix(in_srgb,#f43f5e_12%,transparent)] px-3 py-2 text-[12.5px] text-[#e11d48]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-5 w-full rounded-xl bg-[var(--color-brand-500)] px-4 py-2.5 text-[14px] font-semibold text-[var(--color-on-brand)] transition hover:bg-[var(--color-brand-600)] disabled:opacity-60"
          >
            {busy ? 'One moment…' : isSignup ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <button
          type="button"
          onClick={swap}
          className="mt-5 w-full text-center text-[13px] text-[var(--color-brand-text)] hover:underline"
        >
          {isSignup ? 'Already have an account?' : 'Need an account? Sign up'}
        </button>
      </div>

      <p className="relative mt-6 max-w-[400px] text-center text-[12px] leading-relaxed text-[var(--color-ink-400)]">
        Boards are private until you share their link, and only signed-in people can open one.
      </p>
    </div>
  )
}

const INPUT =
  'w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-[14px] text-[var(--color-ink-900)] outline-none transition placeholder:text-[var(--color-ink-300)] focus:border-[var(--color-brand-400)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-500)_18%,transparent)]'

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="mt-3.5 block first:mt-0">
      <span className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[12.5px] font-medium text-[var(--color-ink-700)]">{label}</span>
        {hint && <span className="text-[11.5px] text-[var(--color-ink-400)]">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

function Caption({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-7 mb-2.5 text-center text-[11px] font-semibold tracking-[0.14em] text-[var(--color-ink-400)] uppercase">
      {children}
    </p>
  )
}

/** A hint of the product behind the card, at grid density. */
function Backdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 opacity-[0.55]"
      style={{
        backgroundImage:
          'radial-gradient(circle at 1px 1px, var(--color-line-strong) 1px, transparent 0)',
        backgroundSize: '22px 22px',
        maskImage: 'radial-gradient(ellipse 70% 60% at 50% 45%, #000 20%, transparent 75%)',
      }}
    />
  )
}

function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden>
      <path
        fill="#4285F4"
        d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"
      />
      <path
        fill="#34A853"
        d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z"
      />
      <path
        fill="#FBBC05"
        d="M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34A21.99 21.99 0 0 0 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z"
      />
      <path
        fill="#EA4335"
        d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z"
      />
    </svg>
  )
}
