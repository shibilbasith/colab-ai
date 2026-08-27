export function currency(value: number, opts: { compact?: boolean; cents?: boolean } = {}): string {
  if (opts.compact) return `$${compactNumber(value)}`
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: opts.cents ? 2 : 0,
    maximumFractionDigits: opts.cents ? 2 : 0,
  })
}

export function compactNumber(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) return trim(value / 1_000_000_000) + 'B'
  if (abs >= 1_000_000) return trim(value / 1_000_000) + 'M'
  if (abs >= 10_000) return trim(value / 1000) + 'K'
  return value.toLocaleString('en-US', { maximumFractionDigits: 0 })
}

function trim(v: number): string {
  return (Math.round(v * 10) / 10).toString()
}

export function percent(value: number, digits = 1): string {
  return `${value >= 0 ? '' : '−'}${Math.abs(value).toFixed(digits)}%`
}

export function signedPercent(value: number, digits = 1): string {
  return `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}%`
}

export function relativeTime(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000))
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.round(h / 24)
  return `${d}d ago`
}

export function growth(from: number, to: number): number {
  if (from === 0) return 0
  return ((to - from) / Math.abs(from)) * 100
}
