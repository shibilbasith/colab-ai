/* ------------------------------------------------------------------ *
 * AI command dispatch.
 *
 * Tries the server route first (a real model — OpenAI or Claude, whichever
 * the deployment configured — when this account has the plan for it). Falls
 * back to the built-in interpreter on any network or upstream failure, so a
 * command bar that is open always does something.
 *
 * The one case that does not fall back is a locked plan: the command bar is
 * what Premium sells, and quietly answering with the local interpreter would
 * be handing over a worse version of the thing rather than declining it.
 * ------------------------------------------------------------------ */

import { useStore } from '../state/store'
import type { CanvasElement } from '../types'
import { interpret } from './interpreter'
import type { CanvasOp } from './ops'

/** 'local' is the built-in interpreter; the rest name the upstream that answered. */
export type Engine = 'local' | 'claude' | 'openai'

export interface CommandResult {
  ops: CanvasOp[]
  reply: string
  engine: Engine
}

const REMOTE_ENGINES = new Set<Engine>(['claude', 'openai'])

const VALID_OPS = new Set(['create', 'connect', 'arrange', 'restyle', 'delete', 'focus', 'group'])
const VALID_KINDS = new Set(['kpi', 'chart', 'revenue', 'table', 'insight', 'sticky', 'text', 'frame', 'shape'])
const VALID_SHAPES = new Set(['rect', 'diamond', 'ellipse'])

interface AiStatus {
  available?: boolean
  configured?: boolean
  entitled?: boolean
  locked?: 'ai_locked' | 'ai_quota' | null
  lockedMessage?: string | null
  lockedUpgrade?: boolean
}

export async function probeAi(): Promise<void> {
  const store = useStore.getState()
  try {
    const res = await fetch('/api/ai/status')
    if (!res.ok) return
    const data = (await res.json()) as AiStatus

    store.setAiAvailable(Boolean(data.available))
    // The allowance is the server's to judge, whether or not this deployment
    // has a provider key — the built-in interpreter is a fallback for an
    // account whose upstream is unavailable, not a way round the allowance.
    store.setAiLock(
      data.locked
        ? {
            reason: data.locked === 'ai_quota' ? 'quota' : 'plan',
            message: data.lockedMessage ?? 'The AI command bar is a Premium feature.',
            upgrade: data.lockedUpgrade ?? data.locked === 'ai_locked',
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

/**
 * Some asks only a model can answer — sorting notes by meaning, drawing a
 * flowchart out of prose. For those, `requireModel` turns the quiet fallback
 * into an error, because the interpreter's best guess would be a different
 * action wearing the same name.
 */
export class NeedsModelError extends Error {
  constructor() {
    super('This needs the AI model, and it is not reachable right now. Try again in a moment.')
    this.name = 'NeedsModelError'
  }
}

export async function runCommand(prompt: string, { requireModel = false } = {}): Promise<CommandResult> {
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
        const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string; upgrade?: boolean }
        const reason = data.error === 'ai_quota' ? 'quota' : 'plan'
        const message = data.message ?? 'The AI command bar is a Premium feature.'
        useStore.getState().setAiAvailable(false)
        useStore.getState().setAiLock({ reason, message, upgrade: data.upgrade ?? reason === 'plan' })
        throw new AiLockedError(reason, message)
      }

      if (res.ok) {
        const data = (await res.json()) as { ops?: unknown; reply?: unknown; engine?: unknown }
        const ops = sanitize(data.ops)
        if (ops.length || typeof data.reply === 'string') {
          return {
            ops,
            reply: typeof data.reply === 'string' ? data.reply : 'Done.',
            // Whichever provider actually answered, so the badge on the reply
            // cannot claim one model while another wrote it.
            engine: REMOTE_ENGINES.has(data.engine as Engine) ? (data.engine as Engine) : 'claude',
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

  if (requireModel) throw new NeedsModelError()
  return { ...interpret(prompt), engine: 'local' }
}

/** Never trust the wire: drop anything that is not a well-formed op. */
function sanitize(raw: unknown): CanvasOp[] {
  if (!Array.isArray(raw)) return []
  const out: CanvasOp[] = []
  for (const item of raw.slice(0, 60)) {
    if (!item || typeof item !== 'object') continue
    const op = item as Record<string, unknown>
    if (typeof op.op !== 'string' || !VALID_OPS.has(op.op)) continue
    if (op.op === 'create' && (typeof op.kind !== 'string' || !VALID_KINDS.has(op.kind))) continue
    if (op.op === 'group') {
      if (!Array.isArray(op.ids)) continue
      op.ids = op.ids.filter((id): id is string => typeof id === 'string').slice(0, 200)
    }
    if (op.shape !== undefined && !VALID_SHAPES.has(op.shape as string)) delete op.shape
    if (Array.isArray(op.bullets)) {
      op.bullets = op.bullets.filter((b): b is string => typeof b === 'string').slice(0, 10)
    }
    for (const text of ['period', 'periodB', 'title', 'text', 'color'] as const) {
      if (op[text] !== undefined && typeof op[text] !== 'string') delete op[text]
    }
    for (const numeric of ['w', 'h', 'x', 'y', 'gap'] as const) {
      if (op[numeric] !== undefined && !Number.isFinite(Number(op[numeric]))) delete op[numeric]
    }
    // Sizes are canvas pixels. A model that reads them as grid cells emits a
    // 6×3 block, which renders as a speck nobody can find or grab — so drop
    // an implausible size and let the per-kind default stand instead.
    for (const size of ['w', 'h'] as const) {
      const value = Number(op[size])
      if (op[size] !== undefined && (value < 40 || value > 4000)) delete op[size]
    }
    if (op.gap !== undefined && (Number(op.gap) < 4 || Number(op.gap) > 400)) delete op.gap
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

  // The selection is what a selection action is about, so it is given in
  // full — ids to refer back to, and the whole text rather than a glimpse.
  const picked = elements.filter((el) => selection.includes(el.id))
  if (picked.length) {
    lines.push(`Selected: ${picked.length} element(s):`)
    for (const el of picked.slice(0, 120)) {
      const text = elementText(el)
      lines.push(`- id=${el.id} ${el.kind}${text ? `: "${trim(text, 400)}"` : ''}`)
    }
    lines.push('', 'Whole board:')
  }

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
      case 'emoji':
        return `- emoji ${el.emoji}${at}${flag}`
    }
  }

  // Cap the listing so a huge board cannot blow out the request.
  for (const el of elements.slice(0, 90)) lines.push(summarise(el))
  if (elements.length > 90) lines.push(`…and ${elements.length - 90} more.`)

  return lines.join('\n')
}

/** The words an element carries, whatever field it keeps them in. */
export function elementText(el: CanvasElement): string {
  if (el.family === 'shape') return el.label ?? ''
  switch (el.kind) {
    case 'sticky':
    case 'text':
      return el.text
    case 'kpi':
      return `${el.label}: ${el.value}`
    case 'revenue':
      return `${el.title}: ${el.total}`
    case 'chart':
      return el.title
    case 'table':
      return [el.title, el.columns.join(' | '), ...el.rows.slice(0, 20).map((r) => r.join(' | '))].join('\n')
    case 'insight':
      return [el.title, el.body, ...el.bullets.map((b) => `- ${b}`)].join('\n')
    case 'frame':
      return el.name
    case 'image':
      return el.caption ?? ''
    case 'emoji':
      return el.emoji
  }
}

const trim = (s: string, n = 70) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

/* ------------------------------ the document ------------------------------ */

export interface WritingResult {
  text: string
  engine: Engine
}

/**
 * Writing for the document. Unlike the canvas there is no built-in fallback:
 * the interpreter builds boards, it cannot write prose, so a failure is said
 * out loud rather than answered with something that only looks like help.
 */
export async function runWriting(request: {
  prompt: string
  title: string
  document: string
  selection?: string
}): Promise<WritingResult> {
  const lock = useStore.getState().aiLock
  if (lock) throw new AiLockedError(lock.reason, lock.message)

  let res: Response
  try {
    res = await fetch('/api/ai/doc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    })
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.')
  }

  const data = (await res.json().catch(() => ({}))) as {
    text?: unknown
    engine?: unknown
    error?: string
    message?: string
    upgrade?: boolean
  }

  if (res.status === 402) {
    const reason = data.error === 'ai_quota' ? 'quota' : 'plan'
    const message = data.message ?? 'AI writing is a Premium feature.'
    useStore.getState().setAiAvailable(false)
    useStore.getState().setAiLock({ reason, message, upgrade: data.upgrade ?? reason === 'plan' })
    throw new AiLockedError(reason, message)
  }
  if (res.status === 503) {
    throw new Error('AI is not set up on this server yet — add OPENAI_API_KEY or ANTHROPIC_API_KEY to .env.')
  }
  if (!res.ok || typeof data.text !== 'string') {
    throw new Error(data.message ?? 'The AI could not answer just now. Try again in a moment.')
  }

  return {
    text: data.text,
    engine: REMOTE_ENGINES.has(data.engine as Engine) ? (data.engine as Engine) : 'claude',
  }
}
