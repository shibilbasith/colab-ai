import { useState } from 'react'
import { relativeTime } from '../lib/format'
import { useAutoFocus } from '../lib/useAutoFocus'
import { worldToScreen } from '../lib/math'
import { useStore } from '../state/store'
import { MentionInput, MentionText } from './Mentions'
import type { CommentThread } from '../types'

/**
 * Comment pins live in screen space so they stay legible at any zoom, but they
 * track their anchor element: move a chart and its discussion follows.
 */
export function CommentPins() {
  const comments = useStore((s) => s.comments)
  const elements = useStore((s) => s.elements)
  const camera = useStore((s) => s.camera)
  const activeThreadId = useStore((s) => s.activeThreadId)
  const setActiveThread = useStore((s) => s.setActiveThread)

  const anchorOf = (thread: CommentThread) => {
    if (!thread.elementId) return { x: thread.x, y: thread.y }
    const el = elements.find((e) => e.id === thread.elementId)
    if (!el) return { x: thread.x, y: thread.y }
    return { x: el.x + el.w - 6, y: el.y - 6 }
  }

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {comments.map((thread) => {
        if (thread.resolved && activeThreadId !== thread.id) return null
        const p = worldToScreen(anchorOf(thread), camera)
        if (p.x < -60 || p.y < -60) return null
        const open = activeThreadId === thread.id

        return (
          <div key={thread.id} className="absolute top-0 left-0" style={{ transform: `translate(${p.x}px, ${p.y}px)` }}>
            <button
              data-interactive
              className={`pointer-events-auto grid h-7 w-7 place-items-center rounded-full rounded-bl-[3px] border border-[var(--color-surface)] bg-amber-400 text-[11px] font-bold text-amber-950 shadow-md transition-transform hover:scale-110 ${
                open ? 'ring-2 ring-[var(--color-brand-600)] ring-offset-1' : ''
              }`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setActiveThread(open ? null : thread.id)}
              title="Open discussion"
            >
              {thread.replies.length || '+'}
            </button>
            {open && <ThreadPopover thread={thread} />}
          </div>
        )
      })}
    </div>
  )
}

function ThreadPopover({ thread }: { thread: CommentThread }) {
  const [draft, setDraft] = useState('')
  const inputRef = useAutoFocus<HTMLInputElement>()
  const addReply = useStore((s) => s.addReply)
  const resolveThread = useStore((s) => s.resolveThread)
  const deleteThread = useStore((s) => s.deleteThread)
  const canComment = useStore((s) => s.canComment())
  const peers = useStore((s) => s.peers)
  const me = useStore((s) => s.me)

  const colorOf = (authorId: string) =>
    authorId === me.id ? me.color : (peers[authorId]?.color ?? '#9aa1ab')

  const submit = (body: string, mentions: string[]) => {
    addReply(thread.id, body, mentions)
    setDraft('')
  }

  return (
    <div
      data-interactive
      className="island rise pointer-events-auto absolute top-9 left-0 w-72 p-3"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
          Discussion
        </span>
        <div className="flex gap-1">
          <button
            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-500)] hover:bg-[var(--color-shell)]"
            onClick={() => resolveThread(thread.id, !thread.resolved)}
          >
            {thread.resolved ? 'Reopen' : 'Resolve'}
          </button>
          <button
            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-400)] hover:bg-rose-50 hover:text-rose-600"
            onClick={() => deleteThread(thread.id)}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="thin-scroll max-h-52 space-y-2.5 overflow-auto pr-1">
        {thread.replies.length === 0 && (
          <p className="text-[12px] text-[var(--color-ink-400)]">
            Start the conversation about this part of the canvas.
          </p>
        )}
        {thread.replies.map((reply) => (
          <div key={reply.id} className="flex gap-2">
            <span
              className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[9.5px] font-bold text-white"
              style={{ background: colorOf(reply.authorId) }}
            >
              {reply.authorName
                .split(' ')
                .map((n) => n[0])
                .join('')}
            </span>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="truncate text-[11.5px] font-semibold text-[var(--color-ink-900)]">
                  {reply.authorName}
                </span>
                <span className="shrink-0 text-[10px] text-[var(--color-ink-400)]">{relativeTime(reply.at)}</span>
              </div>
              <p className="text-[12.5px] leading-snug text-[var(--color-ink-700)]">
                <MentionText body={reply.body} />
              </p>
            </div>
          </div>
        ))}
      </div>

      {canComment && (
        <div className="mt-2.5 flex gap-1.5">
          <MentionInput
            ref={inputRef}
            value={draft}
            onChange={setDraft}
            onSubmit={submit}
            placeholder="Reply… type @ to mention"
            renderSend={(send, empty) => (
              <button
                onClick={send}
                className="rounded-lg bg-[var(--color-ink-900)] px-2.5 text-[12px] font-semibold text-[var(--color-on-ink)] transition hover:opacity-90 disabled:opacity-40"
                disabled={empty}
              >
                Send
              </button>
            )}
            className="w-full min-w-0 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[12.5px] outline-none focus:border-[var(--color-brand-400)]"
          />

        </div>
      )}
    </div>
  )
}
