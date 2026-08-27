/* ------------------------------------------------------------------ *
 * The HTTP client.
 *
 * Session cookies are httpOnly, so there is no token for this file to attach
 * — the browser does it. What this does add is the refresh dance: the access
 * cookie lasts fifteen minutes, so any request can come back 401 mid-session.
 * One refresh is attempted and the original request replayed, which keeps
 * expiry invisible to every caller.
 * ------------------------------------------------------------------ */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** Shared across concurrent 401s so a burst triggers one refresh, not five. */
let refreshing: Promise<boolean> | null = null

function refresh(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST' })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      // Cleared on the next tick so callers awaiting this one still share it.
      queueMicrotask(() => {
        refreshing = null
      })
    })
  return refreshing
}

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  /** Set for the auth endpoints themselves, where retrying makes no sense. */
  noRetry?: boolean
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, noRetry } = options

  const send = () =>
    fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  let res = await send()

  if (res.status === 401 && !noRetry) {
    if (await refresh()) res = await send()
  }

  if (res.status === 204) return undefined as T

  const data = await res.json().catch(() => ({}) as Record<string, unknown>)

  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof data.error === 'string' ? data.error : 'request_failed',
      typeof data.message === 'string' ? data.message : fallbackMessage(res.status),
    )
  }
  return data as T
}

const fallbackMessage = (status: number) =>
  status === 401
    ? 'Please sign in again.'
    : status === 403
      ? 'You do not have access to that.'
      : status === 404
        ? 'Not found.'
        : status >= 500
          ? 'Something went wrong on our end.'
          : 'That did not work.'
