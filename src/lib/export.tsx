/* ------------------------------------------------------------------ *
 * Taking a picture of the board.
 *
 * The board is drawn two ways at once — geometry on a 2D canvas, blocks as
 * DOM — so an export has to put both back together in the right order. It
 * does that by painting the ink itself and rasterising the blocks through
 * an SVG `foreignObject`, then layering the three passes exactly as the
 * screen does: ink laid down before the cards, the cards, ink laid down
 * after them.
 *
 * The blocks are rendered fresh into a detached React root rather than
 * scraped off the screen, because what is on screen is culled to the
 * viewport and animated — an export must contain the whole board, settled.
 * `StaticRender` is how the block tree is told to hold still.
 *
 * Two things have to travel with the markup for it to look like itself
 * inside the picture:
 *
 *   - the stylesheet, with `:root` rewritten to the stage element, since
 *     the fragment is its own document once it is inside the image;
 *   - the webfonts, as base64 — an image cannot go to the network, so a
 *     face that is merely linked is a face that is missing.
 *
 * Everything is best-effort: a board still exports with system lettering if
 * the font fetch fails.
 * ------------------------------------------------------------------ */

import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { BlockBody } from '../blocks/BlockLayer'
import { StaticRender } from '../blocks/StaticRender'
import { drawShape } from '../canvas/render'
import { rotatedBounds, unionBox, type Box } from './math'
import type { Resolved } from './theme'
import { useStore } from '../state/store'
import type { BlockElement, CanvasElement } from '../types'

/** Breathing room around the outermost element, in world units. */
export const DEFAULT_PADDING = 40

/**
 * Nothing browsers agree on beyond this; past it `toBlob` starts handing back
 * null instead of an image. The scale is reduced to fit rather than refusing.
 */
const MAX_SIDE = 8192

export interface ExportRequest {
  /** The elements to draw. Null means the whole board. */
  ids: string[] | null
  /** 1×, 2×, 3× — device pixels per world unit. */
  scale: number
  /** Paper behind the board, or transparency. */
  background: boolean
  padding?: number
  /**
   * An exact crop, in world units — what a frame export uses. Elements
   * hanging over the edge are cut by it, which is the point of a frame.
   * Without one the picture is sized to what it contains, plus padding.
   */
  bounds?: Box | null
  /** PNG by default; JPEG is what a PDF page embeds. JPEG has no alpha, so
   *  it always gets the paper background. */
  format?: 'image/png' | 'image/jpeg'
}

export interface ExportResult {
  blob: Blob
  /** Pixel size of what was written, after any clamp. */
  width: number
  height: number
  /** Below what was asked for when the board was too big to render at it. */
  scale: number
}

/** The elements a request covers, in board order. */
function poolFor(ids: string[] | null): CanvasElement[] {
  const { elements } = useStore.getState()
  return ids ? elements.filter((el) => ids.includes(el.id)) : elements
}

/** The world rect a request covers, and the room left around it. */
function framing(req: Pick<ExportRequest, 'ids' | 'padding' | 'bounds'>) {
  if (req.bounds) return { box: req.bounds, padding: 0 }
  const box = unionBox(poolFor(req.ids).map(rotatedBounds))
  return box ? { box, padding: req.padding ?? DEFAULT_PADDING } : null
}

/** The pixel size an export would come out at, for the dialog to show. */
export function exportSize(
  req: Pick<ExportRequest, 'ids' | 'padding' | 'bounds' | 'scale'>,
): { width: number; height: number; scale: number } | null {
  const frame = framing(req)
  if (!frame) return null
  const w = frame.box.w + frame.padding * 2
  const h = frame.box.h + frame.padding * 2
  const fitted = Math.min(req.scale, MAX_SIDE / w, MAX_SIDE / h)
  return { width: Math.round(w * fitted), height: Math.round(h * fitted), scale: fitted }
}

export async function renderPng(req: ExportRequest): Promise<ExportResult> {
  const { resolvedTheme } = useStore.getState()
  const pool = poolFor(req.ids)
  const frame = framing(req)
  const size = exportSize(req)
  if (!pool.length || !frame || !size) throw new Error('There is nothing to export.')

  const x0 = frame.box.x - frame.padding
  const y0 = frame.box.y - frame.padding
  const width = frame.box.w + frame.padding * 2
  const height = frame.box.h + frame.padding * 2
  const scale = size.scale

  const blocks = pool.filter((el): el is BlockElement => el.family === 'block')
  const blockImage = blocks.length
    ? await rasterizeBlocks(blocks, { x0, y0, width, height, theme: resolvedTheme })
    : null

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser would not give us a canvas to draw on.')

  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  if (req.background || req.format === 'image/jpeg') {
    ctx.fillStyle = cssVar('--color-shell') || (resolvedTheme === 'dark' ? '#131210' : '#faf9f5')
    ctx.fillRect(0, 0, width, height)
  }
  ctx.translate(-x0, -y0)

  // The same split the screen makes: a mark drawn before the cards sits
  // behind them, a mark drawn after sits on top.
  let lastBlock = -1
  for (let i = pool.length - 1; i >= 0; i--) {
    if (pool[i].family === 'block') {
      lastBlock = i
      break
    }
  }

  const camera = { x: x0, y: y0, zoom: scale }
  for (let i = 0; i < pool.length; i++) {
    const el = pool[i]
    if (el.family !== 'shape' || i > lastBlock) continue
    drawShape(ctx, el, camera, resolvedTheme)
  }

  if (blockImage) ctx.drawImage(blockImage, x0, y0, width, height)

  for (let i = lastBlock + 1; i < pool.length; i++) {
    const el = pool[i]
    if (el.family !== 'shape') continue
    drawShape(ctx, el, camera, resolvedTheme)
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, req.format ?? 'image/png', req.format === 'image/jpeg' ? 0.92 : undefined),
  )
  if (!blob) throw new Error('The board was too large to write out as an image.')

  return { blob, width: canvas.width, height: canvas.height, scale }
}

/* ------------------------------ the blocks ------------------------------ */

interface Stage {
  x0: number
  y0: number
  width: number
  height: number
  theme: Resolved
}

async function rasterizeBlocks(blocks: BlockElement[], stage: Stage): Promise<HTMLImageElement> {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  // Off to one side and transparent rather than display:none — the table
  // block measures its own cells, and a hidden box has no cells to measure.
  host.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;z-index:-1;'

  const surface = document.createElement('div')
  surface.setAttribute('data-export-root', '')
  surface.setAttribute('data-theme', stage.theme)
  Object.assign(surface.style, {
    position: 'relative',
    width: `${stage.width}px`,
    height: `${stage.height}px`,
    // The fragment is its own document inside the image, so what `body`
    // usually provides has to be said here.
    fontFamily: getComputedStyle(document.body).fontFamily,
    color: cssVar('--color-ink-900'),
    colorScheme: stage.theme,
  })

  host.appendChild(surface)
  document.body.appendChild(host)

  const root = createRoot(surface)
  try {
    flushSync(() => {
      root.render(
        <StaticRender value>
          {blocks.map((el) => (
            <div
              key={el.id}
              style={{
                position: 'absolute',
                left: el.x - stage.x0,
                top: el.y - stage.y0,
                width: el.w,
                height: el.h,
                opacity: el.opacity,
                transform: el.angle ? `rotate(${el.angle}rad)` : undefined,
                transformOrigin: 'center',
              }}
            >
              <BlockBody el={el} editing={false} />
            </div>
          ))}
        </StaticRender>,
      )
    })

    await settle()
    await inlineImages(surface)

    const css = `${collectCss()}\n${await webfonts()}\n${STILL}`
    const markup = new XMLSerializer().serializeToString(surface)
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${stage.width}" height="${stage.height}" ` +
      `viewBox="0 0 ${stage.width} ${stage.height}">` +
      `<defs><style type="text/css">/*<![CDATA[*/${css}/*]]>*/</style></defs>` +
      `<foreignObject x="0" y="0" width="${stage.width}" height="${stage.height}">${markup}</foreignObject>` +
      `</svg>`

    return await loadSvg(svg)
  } finally {
    root.unmount()
    host.remove()
  }
}

/**
 * An image renders its SVG at one instant, so anything mid-animation would be
 * caught mid-animation. The chart marks are already told not to draw
 * themselves in; this is the guard for everything else.
 */
const STILL = `[data-export-root] *, [data-export-root] *::before, [data-export-root] *::after {
  animation: none !important;
  transition: none !important;
  caret-color: transparent !important;
}`

/**
 * Every stylesheet the app is wearing, with `:root` pointed at the stage —
 * the token blocks and the handful of rules keyed on the theme attribute
 * both hang off `:root`, and inside the picture the stage is the root.
 *
 * Cross-origin sheets refuse to be read; the webfonts they carry are
 * fetched separately below.
 */
function collectCss(): string {
  const out: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    for (const rule of Array.from(rules)) out.push(rule.cssText)
  }
  return out.join('\n').replaceAll(':root', '[data-export-root]')
}

let fontCache: Promise<string> | null = null

/** The linked webfonts, embedded — an image cannot go and fetch them itself. */
function webfonts(): Promise<string> {
  if (!fontCache) fontCache = buildWebfonts().catch(() => '')
  return fontCache
}

async function buildWebfonts(): Promise<string> {
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .map((link) => link.href)
    .filter((href) => href.includes('fonts.googleapis.com'))
  if (!links.length) return ''

  const sheets = await Promise.all(
    links.map(async (href) => {
      const response = await fetch(href)
      return response.ok ? response.text() : ''
    }),
  )

  const faces: string[] = []
  for (const sheet of sheets) {
    for (const block of sheet.split('@font-face').slice(1)) {
      const end = block.indexOf('}')
      if (end === -1) continue
      const face = block.slice(0, end + 1)
      // One family is served as a dozen subsets; the board is written in
      // latin, and embedding the rest would multiply the file for nothing.
      if (/unicode-range/i.test(face) && !/U\+0000-00FF/i.test(face)) continue
      faces.push(face)
    }
  }

  const embedded = await Promise.all(
    faces.map(async (face) => {
      const url = /url\((https:\/\/[^)]+)\)/.exec(face)?.[1]
      if (!url) return null
      try {
        const response = await fetch(url)
        if (!response.ok) return null
        const data = await response.arrayBuffer()
        return `@font-face${face.replace(url, `data:font/woff2;base64,${base64(data)}`)}`
      } catch {
        return null
      }
    }),
  )

  return embedded.filter(Boolean).join('\n')
}

/** Remote pictures are unreachable from inside the image; local ones are not. */
async function inlineImages(surface: HTMLElement): Promise<void> {
  const images = Array.from(surface.querySelectorAll('img')).filter(
    (img) => img.src && !img.src.startsWith('data:'),
  )
  await Promise.all(
    images.map(async (img) => {
      try {
        const response = await fetch(img.src, { mode: 'cors' })
        if (!response.ok) throw new Error('unreachable')
        const blob = await response.blob()
        img.src = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(blob)
        })
      } catch {
        // Better a gap where the picture was than no export at all.
        img.removeAttribute('src')
      }
    }),
  )
}

/**
 * The picture goes in as a base64 data URI rather than an object URL, and
 * that is not a preference: Chrome treats an SVG carrying a `foreignObject`
 * as cross-origin when it arrives over `blob:`, and a canvas it is drawn on
 * refuses to be exported afterwards. Base64 rather than percent-encoding
 * only because the markup is large and this is the shorter of the two.
 */
function loadSvg(svg: string): Promise<HTMLImageElement> {
  const source = `data:image/svg+xml;base64,${base64(new TextEncoder().encode(svg))}`

  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The board could not be drawn into an image.'))
    img.src = source
  })
}

/** Let the fonts land and the layout effects that measure them run twice. */
async function settle(): Promise<void> {
  try {
    await document.fonts.ready
  } catch {
    /* no font loading API — the layout is already what it will be */
  }
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  )
}

/* -------------------------------- output -------------------------------- */

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Revoked on the next turn: Safari reads the href after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** True when the picture reached the clipboard; false when the browser refused. */
export async function copyBlobToClipboard(blob: Blob): Promise<boolean> {
  try {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') return false
    await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
    return true
  } catch {
    return false
  }
}

/**
 * The same picture as an SVG document. Charts and cards are HTML, which an
 * SVG cannot carry portably, so the rendered pixels ride inside it at 2× —
 * what arrives in a design tool is a correctly sized, scalable-container
 * image, not editable paths.
 */
export async function renderSvg(req: Omit<ExportRequest, 'scale'>): Promise<{ markup: string; width: number; height: number }> {
  const frame = framing(req)
  if (!frame) throw new Error('There is nothing to export.')
  const width = Math.round(frame.box.w + frame.padding * 2)
  const height = Math.round(frame.box.h + frame.padding * 2)
  const png = await renderPng({ ...req, scale: 2 })
  const href = `data:image/png;base64,${base64(await png.blob.arrayBuffer())}`
  const markup =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<image width="${width}" height="${height}" href="${href}" xlink:href="${href}"/></svg>`
  return { markup, width, height }
}

/**
 * SVG goes up as an image where the browser allows it, and always as text —
 * the text is what Figma, Excalidraw and code editors actually read.
 */
export async function copySvgToClipboard(markup: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false
    const svgOk =
      typeof ClipboardItem !== 'undefined' &&
      typeof ClipboardItem.supports === 'function' &&
      ClipboardItem.supports('image/svg+xml')
    if (svgOk) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'image/svg+xml': new Blob([markup], { type: 'image/svg+xml' }),
          'text/plain': new Blob([markup], { type: 'text/plain' }),
        }),
      ])
    } else {
      await navigator.clipboard.writeText(markup)
    }
    return true
  } catch {
    return false
  }
}

/** `Q3 review — selection.png`, safe on every filesystem people use. */
export function exportFilename(boardName: string, suffix?: string): string {
  const name = (boardName || 'Board').replace(/[/\\?%*:|"<>]/g, '-').trim() || 'Board'
  const stamp = new Date().toISOString().slice(0, 10)
  return `${name}${suffix ? ` — ${suffix}` : ''} ${stamp}.png`
}

/* -------------------------------- helpers ------------------------------- */

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function base64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  let binary = ''
  // Chunked: one apply() over a megabyte of font blows the argument limit.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}
