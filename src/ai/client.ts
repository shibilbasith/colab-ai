/* ------------------------------------------------------------------ *
 * AI command dispatch.
 *
 * Tries the server route first (real Claude, when the deployment has an API
 * key and this account has the plan for it). Falls back to the built-in
 * interpreter on any network or upstream failure, so a command bar that is
 * open always does something.
 *
 * The one case that does not fall back is a locked plan: the command bar is
 * what Premium sells, and quietly answering with the local interpreter would
 * be handing over a worse version of the thing rather than declining it.
 * ------------------------------------------------------------------ */

import { useStore } from '../state/store'
import type { CanvasElement } from '../types'
import { interpret } from './interpreter'
import type { CanvasOp } from './ops'

export interface CommandResult {
  ops: CanvasOp[]
  reply: string
  engine: 'local' | 'claude'
}

const VALID_OPS = new Set(['create', 'connect', 'arrange', 'restyle', 'delete', 'focus'])
const VALID_KINDS = new Set(['kpi', 'chart', 'revenue', 'table', 'insight', 'sticky', 'text', 'frame'])

interface AiStatus {
  available?: boolean
  configured?: boolean
  entitled?: boolean
  locked?: 'ai_locked' | 'ai_quota' | null
  lockedMessage?: string | null
}

export async function probeAi(): Promise<void> {
  const store = useStore.getState()
  try {
    const res = await fetch('/api/ai/status')
    if (!res.ok) return
    const data = (await res.json()) as AiStatus

    store.setAiAvailable(Boolean(data.available))
    // The command bar is what Premium sells, so a Free account is locked out
    // of it whether or not this deployment has an ANTHROPIC_API_KEY — the
    // built-in interpreter is a fallback for a paid account whose upstream is
    // unavailable, not a free tier of the feature.
    store.setAiLock(
      data.locked
        ? {
            reason: data.locked === 'ai_quota' ? 'quota' : 'plan',
            message: data.lockedMessage ?? 'The AI command bar is a Premium feature.',
          }
        : null,
    )
  } catch {
    store.setAiAvailable(false)
  }
}

export class AiLockedError extends Error {
  constructor(readonly reason: 'plan' | 'quota', message: string) {
    super(message)
    this.name = 'AiLockedError'
  }
}

export async function runCommand(prompt: string): Promise<CommandResult> {
  const lock = useStore.getState().aiLock
  if (lock) throw new AiLockedError(lock.reason, lock.message)

  if (useStore.getState().aiAvailable) {
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, context: describeCanvas() }),
      })

      // The plan changed under an open tab — re-read the status so the bar
      // redraws itself locked instead of silently degrading.
      if (res.status === 402) {
        const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
        const reason = data.error === 'ai_quota' ? 'quota' : 'plan'
        const message = data.message ?? 'The AI command bar is a Premium feature.'
        useStore.getState().setAiAvailable(false)
        useStore.getState().setAiLock({ reason, message })
        throw new AiLockedError(reason, message)
      }

      if (res.ok) {
        const data = (await res.json()) as { ops?: unknown; reply?: unknown }
        const ops = sanitize(data.ops)
        if (ops.length || typeof data.reply === 'string') {
          return {
            ops,
            reply: typeof data.reply === 'string' ? data.reply : 'Done.',
            engine: 'claude',
          }
        }
      }
    } catch (error) {
      // A lock is a decision, not a failure — it must not be swallowed by the
      // fallback that exists for flaky networks.
      if (error instanceof AiLockedError) throw error
      /* fall through to the local interpreter */
    }
  }

  return { ...interpret(prompt), engine: 'local' }
}

/** Never trust the wire: drop anything that is not a well-formed op. */
function sanitize(raw: unknown): CanvasOp[] {
  if (!Array.isArray(raw)) return []
  const out: CanvasOp[] = []
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue
    const op = item as Record<string, unknown>
    if (typeof op.op !== 'string' || !VALID_OPS.has(op.op)) continue
    if (op.op === 'create' && (typeof op.kind !== 'string' || !VALID_KINDS.has(op.kind))) continue
    if (Array.isArray(op.bullets)) {
      op.bullets = op.bullets.filter((b): b is string => typeof b === 'string').slice(0, 10)
    }
    for (const text of ['period', 'periodB', 'title', 'text', 'color'] as const) {
      if (op[text] !== undefined && typeof op[text] !== 'string') delete op[text]
    }
    for (const numeric of ['w', 'h', 'x', 'y', 'gap'] as const) {
      if (op[numeric] !== undefined && !Number.isFinite(Number(op[numeric]))) delete op[numeric]
    }
    out.push(op as unknown as CanvasOp)
  }
  return out
}

/**
 * A compact description of the board, so the model can answer questions about
 * "this canvas" without being handed the whole document.
 */
export function describeCanvas(): string {
  const { elements, selection, boardName } = useStore.getState()
  const lines: string[] = [`Board: "${boardName}" — ${elements.length} elements.`]

  if (selection.length) lines.push(`Selected: ${selection.length} element(s).`)

  const summarise = (el: CanvasElement): string => {
    const flag = selection.includes(el.id) ? ' [selected]' : ''
    const at = ` at (${Math.round(el.x)}, ${Math.round(el.y)})`
    if (el.family === 'shape') return `- ${el.kind}${el.label ? ` labelled "${el.label}"` : ''}${at}${flag}`
    switch (el.kind) {
      case 'sticky':
        return `- sticky note: "${trim(el.text)}"${at}${flag}`
      case 'text':
        return `- text: "${trim(el.text)}"${at}${flag}`
      case 'kpi':
        return `- KPI card "${el.label}" showing ${el.value}${at}${flag}`
      case 'revenue':
        return `- revenue card "${el.title}" totalling ${el.total}${at}${flag}`
      case 'chart':
        return `- ${el.chart} chart "${el.title}" (${el.series.map((s) => s.name).join(', ')})${at}${flag}`
      case 'table':
        return `- table "${el.title}" with ${el.rows.length} rows${at}${flag}`
      case 'insight':
        return `- insight "${el.title}": ${trim(el.body, 120)}${at}${flag}`
      case 'frame':
        return `- frame "${el.name}"${at}${flag}`
      case 'image':
        return `- image${el.caption ? ` "${el.caption}"` : ''}${at}${flag}`
    }
  }

  // Cap the listing so a huge board cannot blow out the request.
  for (const el of elements.slice(0, 90)) lines.push(summarise(el))
  if (elements.length > 90) lines.push(`…and ${elements.length - 90} more.`)

  return lines.join('\n')
}

const trim = (s: string, n = 70) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}
