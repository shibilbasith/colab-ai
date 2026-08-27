import { useLayoutEffect, useRef } from 'react'
import { useAutoFocus } from '../lib/useAutoFocus'
import { useStore } from '../state/store'

/**
 * Inline text editing for any block or shape label. Marked `data-interactive`
 * so the canvas pointer machine hands the event over, and `data-typing` so the
 * global shortcut layer stands down while someone is writing.
 */
export function BlockEditor({
  value,
  onChange,
  historyLabel,
  style,
  className,
  autoGrow,
  placeholder,
}: {
  value: string
  onChange: (next: string) => void
  /** Undo entry opened once, on the first keystroke of this editing session. */
  historyLabel: string
  style?: React.CSSProperties
  className?: string
  autoGrow?: (height: number) => void
  placeholder?: string
}) {
  const ref = useAutoFocus<HTMLTextAreaElement>()
  // Held in a ref: an inline arrow prop is a new value every render, and using
  // it as an effect dependency turns "grow to fit" into an infinite loop.
  const growRef = useRef(autoGrow)
  growRef.current = autoGrow
  const opened = useRef(false)

  useLayoutEffect(() => {
    const node = ref.current
    const grow = growRef.current
    if (!node || !grow) return
    node.style.height = 'auto'
    const measured = node.scrollHeight
    node.style.height = '100%'
    grow(measured)
  }, [value, ref])

  const change = (next: string) => {
    // Snapshot before the first mutation, so one undo returns the original text
    // instead of replaying the state we already had.
    if (!opened.current) {
      opened.current = true
      useStore.getState().pushHistory(historyLabel)
    }
    onChange(next)
  }

  return (
    <textarea
      ref={ref}
      data-interactive
      data-typing
      className={`bare h-full w-full ${className ?? ''}`}
      style={style}
      value={value}
      placeholder={placeholder}
      onChange={(e) => change(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault()
          useStore.getState().setEditing(null)
        }
      }}
      // Deliberately no onBlur close: the editor is often born mid-click and
      // the trailing click hands focus back to the canvas for a moment.
      // Editing ends on Escape, ⌘Enter, or the next pointerdown on the canvas —
      // which also lets the style panel be used without losing the caret.
      onPointerDown={(e) => e.stopPropagation()}
    />
  )
}
