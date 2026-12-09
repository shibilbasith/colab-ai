/* ------------------------------------------------------------------ *
 * Inline rich text for the document.
 *
 * A block's text is a small HTML subset. It arrives from other people, so it
 * is never trusted: everything goes through sanitizeInline, which rebuilds it
 * from an allow-list rather than trying to strip what is dangerous.
 *
 * The rest is caret arithmetic. Positions are counted in plain-text
 * characters, which is the one coordinate every peer agrees on no matter how
 * their browser chose to nest the tags.
 * ------------------------------------------------------------------ */

const TAG_MAP: Record<string, string> = {
  B: 'b',
  STRONG: 'b',
  I: 'i',
  EM: 'i',
  U: 'u',
  S: 's',
  STRIKE: 's',
  DEL: 's',
  CODE: 'code',
  A: 'a',
}

const SAFE_HREF = /^(https?:|mailto:)/i

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const escapeAttr = (text: string) => escapeText(text).replace(/"/g, '&quot;')

let parser: DOMParser | null = null
const parse = (html: string) => {
  parser ??= new DOMParser()
  return parser.parseFromString(`<body>${html}</body>`, 'text/html').body
}

function serialize(node: Node): string {
  let out = ''
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      out += escapeText(child.textContent ?? '')
      continue
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue
    const el = child as HTMLElement
    if (el.tagName === 'BR') {
      out += '<br>'
      continue
    }
    // Blocks nested by a paste or by the browser flatten into line breaks.
    if (el.tagName === 'DIV' || el.tagName === 'P') {
      const inner = serialize(el)
      out += out && !out.endsWith('<br>') ? `<br>${inner}` : inner
      continue
    }
    const tag = TAG_MAP[el.tagName]
    const inner = serialize(el)
    if (!tag) {
      // Unknown wrapper (span, font…): keep what it holds, lose the wrapper.
      out += inner
      continue
    }
    if (!inner) continue
    if (tag === 'a') {
      const href = el.getAttribute('href')?.trim() ?? ''
      out += SAFE_HREF.test(href)
        ? `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
        : inner
      continue
    }
    out += `<${tag}>${inner}</${tag}>`
  }
  return out
}

/** Rebuild html from the allow-list. Idempotent. */
export function sanitizeInline(html: string): string {
  if (!html) return ''
  // Plain text is the overwhelmingly common case and needs no parse.
  if (!/[<&]/.test(html)) return html
  const out = serialize(parse(html))
  // A lone trailing break is how browsers keep an empty line open; it is not content.
  return out === '<br>' ? '' : out
}

export function plainText(html: string): string {
  if (!html) return ''
  if (!/[<&]/.test(html)) return html
  const body = parse(html.replace(/<br\s*\/?>/gi, '\n'))
  return body.textContent ?? ''
}

export function escapeHtml(text: string): string {
  return escapeText(text).replace(/\n/g, '<br>')
}

/* ------------------------------ merging ------------------------------ */

/** The one contiguous span that differs between two strings. */
function splice(base: string, next: string) {
  let start = 0
  const max = Math.min(base.length, next.length)
  while (start < max && base[start] === next[start]) start++
  let end = 0
  while (
    end < max - start &&
    base[base.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end++
  }
  return { from: start, to: base.length - end, insert: next.slice(start, next.length - end) }
}

/**
 * Three-way merge of one block's html: the last version both sides agreed on,
 * what I have typed since, and what just arrived. Each side's change is taken
 * as a single splice; when the two do not overlap both survive. When they do,
 * the remote change stands and mine is dropped — the alternative is
 * interleaving two people's words inside one another.
 */
export function merge3(base: string, local: string, remote: string): string {
  if (local === base) return remote
  if (remote === base || remote === local) return local
  const a = splice(base, local)
  const b = splice(base, remote)
  if (a.to <= b.from) {
    return base.slice(0, a.from) + a.insert + base.slice(a.to, b.from) + b.insert + base.slice(b.to)
  }
  if (b.to <= a.from) {
    return base.slice(0, b.from) + b.insert + base.slice(b.to, a.from) + a.insert + base.slice(a.to)
  }
  return remote
}

/**
 * Where a caret should land after the text around it changed from `before`
 * to `after`, so a peer's edit elsewhere in the paragraph does not yank it.
 */
export function shiftOffset(before: string, after: string, offset: number): number {
  const s = splice(before, after)
  if (offset <= s.from) return Math.min(offset, after.length)
  if (offset >= s.to) return Math.max(0, offset + (after.length - before.length))
  return s.from + s.insert.length
}

/* ------------------------------- carets ------------------------------ */

/** Walk text nodes and <br>s in order, counting a <br> as one newline. */
function locate(root: Node, offset: number): { node: Node; offset: number } {
  let remaining = offset
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let last: Node | null = null
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node.nodeType === Node.TEXT_NODE) {
      const len = node.textContent?.length ?? 0
      if (remaining <= len) return { node, offset: remaining }
      remaining -= len
      last = node
    } else if ((node as HTMLElement).tagName === 'BR') {
      if (remaining === 0) {
        const parent = node.parentNode!
        return { node: parent, offset: Array.from(parent.childNodes).indexOf(node as ChildNode) }
      }
      remaining -= 1
      last = node
    }
  }
  if (last?.nodeType === Node.TEXT_NODE) return { node: last, offset: last.textContent?.length ?? 0 }
  return { node: root, offset: root.childNodes.length }
}

/** Length of the plain text from the start of `root` up to (node, offset). */
function measure(root: Node, node: Node, offset: number): number {
  const range = document.createRange()
  range.selectNodeContents(root)
  range.setEnd(node, offset)
  const frag = range.cloneContents()
  let count = 0
  const walker = document.createTreeWalker(frag, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  while (walker.nextNode()) {
    const n = walker.currentNode
    if (n.nodeType === Node.TEXT_NODE) count += n.textContent?.length ?? 0
    else if ((n as HTMLElement).tagName === 'BR') count += 1
  }
  return count
}

export function textLength(root: HTMLElement): number {
  return measure(root, root, root.childNodes.length)
}

/** The caret (or selection start and end) inside `root`, or null if it is elsewhere. */
export function getSelectionOffsets(root: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null
  return {
    start: measure(root, range.startContainer, range.startOffset),
    end: measure(root, range.endContainer, range.endOffset),
  }
}

export function setCaret(root: HTMLElement, offset: number | 'start' | 'end', end?: number) {
  const total = textLength(root)
  const at = offset === 'start' ? 0 : offset === 'end' ? total : Math.min(offset, total)
  const a = locate(root, at)
  const range = document.createRange()
  range.setStart(a.node, a.offset)
  if (end !== undefined && end !== at) {
    const b = locate(root, Math.min(end, total))
    range.setEnd(b.node, b.offset)
  } else {
    range.collapse(true)
  }
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

/** Screen rect of a caret at `offset`, for drawing someone else's. */
export function caretRect(root: HTMLElement, offset: number): DOMRect | null {
  const { node, offset: at } = locate(root, offset)
  const range = document.createRange()
  range.setStart(node, at)
  range.collapse(true)
  const rect = range.getClientRects()[0]
  if (rect) return rect
  // An empty line has no text to measure: fall back to the start of the block.
  const box = root.getBoundingClientRect()
  const style = getComputedStyle(root)
  const lh = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5
  return new DOMRect(box.left + parseFloat(style.paddingLeft || '0'), box.top + parseFloat(style.paddingTop || '0'), 0, lh)
}

/**
 * Cut everything after the caret out of `root` and return it as html — the
 * tail that Enter moves into a new block.
 */
export function extractAfterCaret(root: HTMLElement): string {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return ''
  const range = sel.getRangeAt(0)
  if (!range.collapsed) range.deleteContents()
  const tail = document.createRange()
  tail.setStart(range.startContainer, range.startOffset)
  tail.setEnd(root, root.childNodes.length)
  const frag = tail.extractContents()
  const holder = document.createElement('div')
  holder.appendChild(frag)
  return sanitizeInline(holder.innerHTML)
}

/** Remove plain-text characters [from, to), keeping the markup around them. */
export function removeRange(root: HTMLElement, from: number, to: number) {
  if (to <= from) return
  const a = locate(root, from)
  const b = locate(root, to)
  const range = document.createRange()
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  range.deleteContents()
}

/** Whether the caret sits on the first (or last) visual line of `root`. */
export function caretOnEdgeLine(root: HTMLElement, edge: 'first' | 'last'): boolean {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false
  const offsets = getSelectionOffsets(root)
  if (!offsets) return false
  const total = textLength(root)
  if (edge === 'first' && offsets.start === 0) return true
  if (edge === 'last' && offsets.start === total) return true
  const rect = caretRect(root, offsets.start)
  const first = caretRect(root, 0)
  const last = caretRect(root, total)
  if (!rect || !first || !last) return true
  const slack = rect.height / 2
  return edge === 'first' ? rect.top - first.top < slack : last.top - rect.top < slack
}
