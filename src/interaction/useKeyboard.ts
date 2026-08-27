import { useEffect } from 'react'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import type { CanvasElement, Tool } from '../types'
import { uid } from '../lib/id'

/** Letters are what the toolbar advertises; the old number row still works. */
const TOOL_KEYS: Record<string, Tool> = {
  '1': 'select',
  v: 'select',
  '2': 'rect',
  r: 'rect',
  '3': 'diamond',
  d: 'diamond',
  '4': 'ellipse',
  o: 'ellipse',
  '5': 'arrow',
  a: 'arrow',
  '6': 'line',
  l: 'line',
  '7': 'draw',
  p: 'draw',
  '8': 'text',
  t: 'text',
  '9': 'sticky',
  n: 'sticky',
  '0': 'analytics',
  b: 'analytics',
  h: 'hand',
  e: 'eraser',
  f: 'frame',
  c: 'comment',
  i: 'image',
}

const NUDGE = 1
const NUDGE_BIG = 10

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.isContentEditable ||
    !!el.closest('[data-typing]')
  )
}

export function useKeyboard() {
  useEffect(() => {
    const clipboard: { items: CanvasElement[] } = { items: [] }

    const onKeyDown = (e: KeyboardEvent) => {
      const s = useStore.getState()
      const t = useTransient.getState()
      const mod = e.metaKey || e.ctrlKey

      if (e.key === ' ' && !isTypingTarget(e.target) && !t.spacePan) {
        t.setSpacePan(true)
        e.preventDefault()
        return
      }

      if (isTypingTarget(e.target)) {
        if (e.key === 'Escape') (e.target as HTMLElement).blur()
        return
      }

      /* ------------------------------ global ----------------------------- */

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        s.redo()
        return
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        s.selectAll()
        return
      }
      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        s.zoomBy(1.2)
        return
      }
      if (mod && e.key === '-') {
        e.preventDefault()
        s.zoomBy(1 / 1.2)
        return
      }
      if (mod && e.key === '0') {
        e.preventDefault()
        s.zoomTo(1)
        return
      }
      if (e.shiftKey && e.key === '1') {
        e.preventDefault()
        s.zoomToFit()
        return
      }
      if (e.shiftKey && e.key === '2') {
        e.preventDefault()
        s.zoomToFit(s.selection)
        return
      }
      if (mod && e.key === '/') {
        e.preventDefault()
        window.dispatchEvent(new CustomEvent('colab:focus-ai'))
        return
      }
      if (e.altKey && e.shiftKey && e.code === 'KeyD') {
        // Flip to the opposite of what is on screen, which also lifts `system`.
        e.preventDefault()
        s.setTheme(s.resolvedTheme === 'dark' ? 'light' : 'dark')
        return
      }

      if (e.key === 'Escape') {
        t.setAiOpen(false)
        s.setEditing(null)
        s.clearSelection()
        s.setActiveThread(null)
        s.setTool('select')
        return
      }

      if (!s.canEdit()) return

      /* ---------------------------- selection ---------------------------- */

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (s.selection.length) {
          e.preventDefault()
          s.deleteElements(s.selection)
        }
        return
      }

      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        s.duplicateSelection()
        return
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (e.shiftKey) s.ungroupSelection()
        else s.groupSelection()
        return
      }
      if (mod && e.key.toLowerCase() === 'c') {
        clipboard.items = s.selectedElements()
        return
      }
      if (mod && e.key.toLowerCase() === 'x') {
        clipboard.items = s.selectedElements()
        s.deleteElements(s.selection)
        return
      }
      if (mod && e.key.toLowerCase() === 'v') {
        if (!clipboard.items.length) return
        e.preventDefault()
        const pointer = t.pointer
        const originX = Math.min(...clipboard.items.map((i) => i.x))
        const originY = Math.min(...clipboard.items.map((i) => i.y))
        const dx = pointer ? pointer.x - originX : 28
        const dy = pointer ? pointer.y - originY : 28
        const groupRemap = new Map<string, string>()
        const clones = clipboard.items.map((item) => {
          let groupId = item.groupId
          if (groupId) {
            if (!groupRemap.has(groupId)) groupRemap.set(groupId, uid('group'))
            groupId = groupRemap.get(groupId)!
          }
          return { ...item, id: uid(item.kind), x: item.x + dx, y: item.y + dy, groupId } as CanvasElement
        })
        s.addElements(clones, { label: 'Paste' })
        return
      }

      if (e.key.startsWith('Arrow') && s.selection.length) {
        e.preventDefault()
        const step = e.shiftKey ? NUDGE_BIG : NUDGE
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        s.pushHistory('Nudge')
        s.updateElements(s.selectedElements().map((el) => ({ id: el.id, patch: { x: el.x + dx, y: el.y + dy } })))
        return
      }

      if (e.key === ']') {
        e.preventDefault()
        s.reorder(mod ? 'front' : 'forward')
        return
      }
      if (e.key === '[') {
        e.preventDefault()
        s.reorder(mod ? 'back' : 'backward')
        return
      }

      if (e.key === 'Enter' && s.selection.length === 1) {
        const el = s.elementById(s.selection[0])
        if (el) {
          e.preventDefault()
          s.setEditing(el.id)
        }
        return
      }

      /* ------------------------------ tools ------------------------------ */

      const tool = TOOL_KEYS[e.key.toLowerCase()]
      if (tool && !mod) {
        e.preventDefault()
        s.setTool(tool)
        if (tool === 'analytics') window.dispatchEvent(new CustomEvent('colab:open-analytics'))
        return
      }

      if (e.key.toLowerCase() === 'q' && !mod) {
        s.setToolLocked(!s.toolLocked)
        return
      }
      if (e.key === "'" && !mod) {
        s.toggleGrid()
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') useTransient.getState().setSpacePan(false)
    }

    const onBlur = () => useTransient.getState().setSpacePan(false)

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])
}
