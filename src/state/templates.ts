/* ------------------------------------------------------------------ *
 * Starter boards.
 *
 * A template is a document builder, not a stored copy: the server records
 * only which template a board was created from and leaves its `elements`
 * null, exactly as the demo board already worked. The first editor to open
 * the board builds the document here and broadcasts it, so a template can
 * change without migrating every board ever made from it.
 * ------------------------------------------------------------------ */

import { refreshBindings } from '../canvas/bindings'
import { ACCENTS, STICKY_COLORS } from '../lib/colors'
import type { CanvasElement, CommentThread } from '../types'
import { DEFAULT_STYLE, makeFrame, makeShape, makeSticky, makeText } from './factories'
import { buildSeedBoard } from './seed'

export type TemplateId =
  | 'blank'
  | 'demo'
  | 'flowchart'
  | 'retro'
  | 'kanban'
  | 'roadmap'
  | 'mindmap'
  | 'brainstorm'

export interface BoardDoc {
  elements: CanvasElement[]
  comments: CommentThread[]
}

const AUTHOR = 'template'

/** Build the starter document for a template. Unknown ids fall back to demo. */
export function buildTemplate(id: string): BoardDoc {
  const build = BUILDERS[id as TemplateId]
  return build ? build() : buildSeedBoard()
}

const BUILDERS: Record<TemplateId, () => BoardDoc> = {
  blank: () => ({ elements: [], comments: [] }),
  demo: () => buildSeedBoard(),
  flowchart: flowchart,
  retro: retro,
  kanban: kanban,
  roadmap: roadmap,
  mindmap: mindmap,
  brainstorm: brainstorm,
}

/* ------------------------------- pieces -------------------------------- */

function heading(x: number, y: number, text: string, size = 28): CanvasElement {
  const el = makeText(x, y, AUTHOR, text)
  el.fontSize = size
  el.weight = 700
  el.w = Math.max(280, text.length * size * 0.52)
  el.h = size * 1.5
  el.handwritten = false
  return el
}

function caption(x: number, y: number, text: string): CanvasElement {
  const el = makeText(x, y, AUTHOR, text)
  el.fontSize = 15
  el.weight = 500
  el.color = '#6b7280'
  el.w = Math.max(240, text.length * 8)
  el.h = 24
  el.handwritten = false
  return el
}

function sticky(x: number, y: number, text: string, color: string, size = 200): CanvasElement {
  const el = makeSticky(x, y, AUTHOR, text, color)
  el.w = size
  el.h = size
  return el
}

function box(
  kind: 'rect' | 'ellipse' | 'diamond',
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  color: { stroke: string; fill: string },
) {
  return makeShape(
    kind,
    { x, y, w, h },
    { ...DEFAULT_STYLE, stroke: color.stroke, fill: color.fill, roughness: 1 },
    AUTHOR,
    { label },
  )
}

function link(from: CanvasElement, to: CanvasElement, label?: string) {
  return makeShape(
    'arrow',
    { x: 0, y: 0, w: 0, h: 0 },
    { ...DEFAULT_STYLE, stroke: '#33383f', strokeWidth: 2, roughness: 1 },
    AUTHOR,
    {
      // Real geometry is recomputed from the bindings; these two points only
      // need to point the right way before that first pass runs.
      points: [
        [0, 0],
        [to.x - from.x, to.y - from.y],
      ],
      startBinding: { elementId: from.id, gap: 10 },
      endBinding: { elementId: to.id, gap: 10 },
      ...(label ? { label } : {}),
    },
  )
}

/**
 * The shape every column-based template shares: a title, then one framed
 * column per heading with its prompts already on paper.
 */
function board(
  title: string,
  subtitle: string,
  columns: { name: string; accent: string; notes: string[] }[],
  options: { width?: number; height?: number } = {},
): BoardDoc {
  const width = options.width ?? 300
  const height = options.height ?? 640
  const gap = 32
  const elements: CanvasElement[] = [heading(0, -96, title), caption(2, -54, subtitle)]

  columns.forEach((column, i) => {
    const x = i * (width + gap)
    const frame = makeFrame(x, 0, width, height, AUTHOR, column.name)
    frame.accent = column.accent
    elements.push(frame)

    column.notes.forEach((note, j) => {
      elements.push(
        sticky(x + (width - 230) / 2, 60 + j * 250, note, STICKY_COLORS[i % STICKY_COLORS.length], 230),
      )
    })
  })

  return { elements, comments: [] }
}

/* ------------------------------ templates ------------------------------ */

function retro(): BoardDoc {
  return board(
    'Retrospective',
    'Fill a column each, then group what repeats before you talk.',
    [
      { name: 'Liked', accent: ACCENTS.emerald, notes: ['What went well?', ''] },
      { name: 'Learned', accent: ACCENTS.blue, notes: ['What do we know now that we did not?', ''] },
      { name: 'Lacked', accent: ACCENTS.amber, notes: ['What slowed us down?', ''] },
      { name: 'Longed for', accent: ACCENTS.violet, notes: ['What would have made this easier?', ''] },
    ],
  )
}

function kanban(): BoardDoc {
  return board(
    'Kanban',
    'One card per piece of work. Pull right, never push.',
    [
      { name: 'Backlog', accent: ACCENTS.slate, notes: ['Next thing worth doing', '', ''] },
      { name: 'In progress', accent: ACCENTS.blue, notes: ['Keep this column short', ''] },
      { name: 'In review', accent: ACCENTS.amber, notes: ['Waiting on someone else', ''] },
      { name: 'Done', accent: ACCENTS.emerald, notes: ['Shipped this week', ''] },
    ],
  )
}

function roadmap(): BoardDoc {
  const year = new Date().getFullYear()
  return board(
    `Roadmap ${year}`,
    'Quarters as columns, bets as cards. Certainty drops as you go right.',
    [
      { name: `Q1 ${year}`, accent: ACCENTS.indigo, notes: ['Committed', ''] },
      { name: `Q2 ${year}`, accent: ACCENTS.sky, notes: ['Likely', ''] },
      { name: `Q3 ${year}`, accent: ACCENTS.emerald, notes: ['Exploring', ''] },
      { name: `Q4 ${year}`, accent: ACCENTS.slate, notes: ['Ideas only', ''] },
    ],
  )
}

function brainstorm(): BoardDoc {
  const elements: CanvasElement[] = [
    heading(0, -96, 'Brainstorm'),
    caption(2, -54, 'Quantity first — no editing until the wall is full.'),
  ]

  const prompts = [
    'One idea per note',
    'Build on someone else',
    'Wild ideas welcome',
    '',
    '',
    '',
    '',
    '',
  ]

  prompts.forEach((text, i) => {
    elements.push(
      sticky(
        (i % 4) * 220,
        Math.floor(i / 4) * 220,
        text,
        STICKY_COLORS[i % STICKY_COLORS.length],
      ),
    )
  })

  return { elements, comments: [] }
}

function flowchart(): BoardDoc {
  const ink = { stroke: '#1971c2', fill: '#a5d8ff' }
  const decision = { stroke: '#f08c00', fill: '#ffec99' }
  const done = { stroke: '#2f9e44', fill: '#b2f2bb' }

  const start = box('ellipse', 0, 0, 220, 96, 'Start', ink)
  const step = box('rect', 0, 170, 220, 100, 'Do the thing', ink)
  const check = box('diamond', -20, 330, 260, 160, 'Does it work?', decision)
  const fix = box('rect', 320, 355, 220, 110, 'Fix and retry', decision)
  const end = box('ellipse', 0, 560, 220, 96, 'Done', done)

  const elements: CanvasElement[] = [
    heading(-4, -96, 'Flowchart'),
    caption(-2, -54, 'Boxes are steps, diamonds are decisions, arrows stay glued when you move them.'),
    start,
    step,
    check,
    fix,
    end,
    link(start, step),
    link(step, check),
    link(check, fix, 'no'),
    link(fix, step),
    link(check, end, 'yes'),
  ]

  return { elements: refreshBindings(elements), comments: [] }
}

function mindmap(): BoardDoc {
  const centre = box('ellipse', 0, 0, 280, 130, 'Central idea', {
    stroke: '#6b64ef',
    fill: '#EDE9FE',
  })

  const spokes = [
    { label: 'Why now', dx: -420, dy: -200 },
    { label: 'Who it is for', dx: 420, dy: -200 },
    { label: 'What it replaces', dx: -460, dy: 120 },
    { label: 'How we would know', dx: 460, dy: 120 },
    { label: 'What could go wrong', dx: 0, dy: 320 },
  ]

  const elements: CanvasElement[] = [
    heading(-4, -300, 'Mind map'),
    centre,
  ]

  for (const spoke of spokes) {
    const node = box('rect', spoke.dx, spoke.dy, 240, 100, spoke.label, {
      stroke: '#6b64ef',
      fill: 'transparent',
    })
    elements.push(node, link(centre, node))
  }

  return { elements: refreshBindings(elements), comments: [] }
}
