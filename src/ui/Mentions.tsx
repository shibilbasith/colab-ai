/* ------------------------------------------------------------------ *
 * @mentions in comments.
 *
 * Typing "@" in a reply opens a list of the people who can open the board;
 * picking one writes "@Their Name" into the text and remembers the account
 * behind it. Only names still in the text when it is sent are kept, and the
 * server turns each into a notification in that person's inbox.
 * ------------------------------------------------------------------ */

import { forwardRef, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { onColor } from '../lib/colors'
import { useStore } from '../state/store'

export interface Person {
  id: string
  name: string
  color: string
  initials: string
}

const cache = new Map<string, Promise<Person[]>>()

/** Everyone who can open the board, fetched once per board per page load. */
export function useBoardPeople(): Person[] {
  const boardId = useStore((s) => s.boardId)
  const peers = useStore((s) => s.peers)
  const [people, setPeople] = useState<Person[]>([])

  useEffect(() => {
    if (!boardId) return
    let live = true
    if (!cache.has(boardId)) {
      cache.set(
        boardId,
        api<{ people: Person[] }>(`/api/boards/${boardId}/people`)
          .then((r) => r.people)
          .catch(() => {
            cache.delete(boardId)
            return []
          }),
      )
    }
    void cache.get(boardId)!.then((list) => live && setPeople(list))
    return () => {
      live = false
    }
  }, [boardId])

  // Whoever is in the room right now, even if the roster has not loaded.
  return useMemo(() => {
    const byId = new Map(people.map((p) => [p.id, p]))
    for (const peer of Object.values(peers)) {
      if (!byId.has(peer.userId)) {
        byId.set(peer.userId, { id: peer.userId, name: peer.name, color: peer.color, initials: peer.initials })
      }
    }
    return [...byId.values()]
  }, [people, peers])
}

const TRIGGER = /(^|\s)@([^\s@]{0,30})$/

interface Props {
  value: string
  onChange: (value: string) => void
  /** Sent with the account ids of the names still in the text. */
  onSubmit: (body: string, mentions: string[]) => void
  placeholder?: string
  className?: string
  /** The send button, drawn beside the field and wired to the same submit. */
  renderSend?: (submit: () => void, empty: boolean) => React.ReactNode
}

export const MentionInput = forwardRef<HTMLInputElement, Props>(function MentionInput(
  { value, onChange, onSubmit, placeholder, className, renderSend },
  outerRef,
) {
  const people = useBoardPeople()
  const selfId = useStore((s) => s.me.userId)
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const picked = useRef(new Map<string, string>())
  const inner = useRef<HTMLInputElement | null>(null)

  const matches = useMemo(() => {
    if (query === null) return []
    const q = query.toLowerCase()
    return people.filter((p) => p.id !== selfId && p.name.toLowerCase().includes(q)).slice(0, 6)
  }, [people, query, selfId])

  const readTrigger = (text: string, caret: number) => {
    const m = TRIGGER.exec(text.slice(0, caret))
    setQuery(m ? m[2] : null)
    setActive(0)
  }

  const choose = (person: Person) => {
    const input = inner.current
    const caret = input?.selectionStart ?? value.length
    const before = value.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${person.name} `)
    const next = before + value.slice(caret)
    picked.current.set(person.name, person.id)
    onChange(next)
    setQuery(null)
    requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(before.length, before.length)
    })
  }

  const submit = () => {
    const body = value.trim()
    if (!body) return
    const mentions = [...picked.current].filter(([name]) => body.includes(`@${name}`)).map(([, id]) => id)
    picked.current.clear()
    setQuery(null)
    onSubmit(body, [...new Set(mentions)])
  }

  return (
    <>
      <div className="relative min-w-0 flex-1">
        <input
          ref={(node) => {
            inner.current = node
            if (typeof outerRef === 'function') outerRef(node)
            else if (outerRef) outerRef.current = node
          }}
          data-typing
          value={value}
          placeholder={placeholder}
          className={className}
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-autocomplete="list"
          onChange={(e) => {
            onChange(e.target.value)
            readTrigger(e.target.value, e.target.selectionStart ?? e.target.value.length)
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (matches.length) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const step = e.key === 'ArrowDown' ? 1 : -1
                setActive((i) => (i + step + matches.length) % matches.length)
                return
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                choose(matches[active])
                return
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                setQuery(null)
                return
              }
            }
            if (e.key === 'Enter') submit()
          }}
          onBlur={() => setTimeout(() => setQuery(null), 120)}
        />
        {matches.length > 0 && (
          <ul
            className="island island-solid absolute bottom-[calc(100%+6px)] left-0 z-50 w-full min-w-[200px] p-1"
            role="listbox"
          >
            {matches.map((p, i) => (
              <li key={p.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px]"
                  style={i === active ? { background: 'var(--color-brand-50)' } : undefined}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    choose(p)
                  }}
                  onMouseEnter={() => setActive(i)}
                >
                  <span
                    className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[9px] font-bold"
                    style={{ background: p.color, color: onColor(p.color) }}
                  >
                    {p.initials}
                  </span>
                  <span className="truncate text-[var(--color-ink-900)]">{p.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {renderSend?.(submit, !value.trim())}
    </>
  )
})

/** A reply's text with its @names picked out. */
export function MentionText({ body }: { body: string }) {
  const people = useBoardPeople()
  const parts = useMemo(() => {
    const names = people
      .map((p) => p.name)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
    if (!names.length) return [body]
    const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    return body.split(new RegExp(`(@(?:${escaped.join('|')}))`, 'g'))
  }, [body, people])

  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="mention">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  )
}
