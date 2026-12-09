import { ACCENTS, STICKY_COLORS } from '../lib/colors'
import { hashSeed, uid } from '../lib/id'
import { tableHeight } from '../lib/table'
import type {
  BlockElement,
  CanvasElement,
  ChartElement,
  EmojiElement,
  FrameElement,
  ImageElement,
  InsightElement,
  KpiElement,
  RevenueElement,
  ShapeElement,
  ShapeKind,
  StickyElement,
  TableElement,
  TextElement,
} from '../types'

export interface ShapeStyle {
  stroke: string
  fill: string
  fillStyle: ShapeElement['fillStyle']
  strokeWidth: number
  strokeStyle: ShapeElement['strokeStyle']
  roughness: number
  edges: ShapeElement['edges']
  opacity: number
  /** Connector routing — straight, smoothed, or auto-routed right angles. */
  arrowType: ShapeElement['arrowType']
  startArrow: ShapeElement['startArrow']
  endArrow: ShapeElement['endArrow']
}

export const DEFAULT_STYLE: ShapeStyle = {
  stroke: '#1e1e1e',
  fill: 'transparent',
  fillStyle: 'hachure',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  edges: 'round',
  opacity: 1,
  arrowType: 'sharp',
  startArrow: 'none',
  endArrow: 'arrow',
}

function base(author: string) {
  return { angle: 0, opacity: 1, locked: false, groupId: null, author, updatedAt: Date.now() }
}

export function makeShape(
  kind: ShapeKind,
  box: { x: number; y: number; w: number; h: number },
  style: ShapeStyle,
  author: string,
  extra: Partial<ShapeElement> = {},
): ShapeElement {
  const id = uid(kind)
  return {
    id,
    family: 'shape',
    kind,
    ...base(author),
    ...box,
    opacity: style.opacity,
    stroke: style.stroke,
    fill: style.fill,
    fillStyle: style.fillStyle,
    strokeWidth: style.strokeWidth,
    strokeStyle: style.strokeStyle,
    roughness: style.roughness,
    edges: style.edges,
    seed: hashSeed(id),
    arrowType: style.arrowType ?? 'sharp',
    startArrow: kind === 'arrow' ? (style.startArrow ?? 'none') : 'none',
    endArrow: kind === 'arrow' ? (style.endArrow ?? 'arrow') : 'none',
    startBinding: null,
    endBinding: null,
    ...extra,
  }
}

export const STICKY_SIZE = { w: 200, h: 200 }

export function makeSticky(
  x: number,
  y: number,
  author: string,
  text = '',
  color = STICKY_COLORS[0],
): StickyElement {
  return {
    id: uid('sticky'),
    family: 'block',
    kind: 'sticky',
    ...base(author),
    x,
    y,
    ...STICKY_SIZE,
    text,
    color,
    fontSize: 17,
    handwritten: true,
  }
}

export function makeText(x: number, y: number, author: string, text = ''): TextElement {
  return {
    id: uid('text'),
    family: 'block',
    kind: 'text',
    ...base(author),
    x,
    y,
    w: 260,
    h: 40,
    text,
    color: '#1e1e1e',
    fontSize: 22,
    weight: 500,
    align: 'left',
    handwritten: true,
  }
}

export function makeKpi(
  x: number,
  y: number,
  author: string,
  data: Partial<KpiElement> = {},
): KpiElement {
  return {
    id: uid('kpi'),
    family: 'block',
    kind: 'kpi',
    ...base(author),
    x,
    y,
    w: 236,
    h: 148,
    label: 'Placeholder',
    value: '$23,546',
    delta: null,
    spark: null,
    accent: ACCENTS.indigo,
    ...data,
  }
}

export function makeRevenue(
  x: number,
  y: number,
  author: string,
  data: Partial<RevenueElement> = {},
): RevenueElement {
  return {
    id: uid('rev'),
    family: 'block',
    kind: 'revenue',
    ...base(author),
    x,
    y,
    w: 420,
    h: 260,
    title: 'Total revenue',
    total: '$73,546.23',
    breakdown: [],
    accent: ACCENTS.indigo,
    ...data,
  }
}

export function makeChart(
  x: number,
  y: number,
  author: string,
  data: Partial<ChartElement> = {},
): ChartElement {
  return {
    id: uid('chart'),
    family: 'block',
    kind: 'chart',
    ...base(author),
    x,
    y,
    w: 460,
    h: 320,
    title: 'Chart',
    chart: 'bar',
    // A blank chart is a blank rectangle — nothing to grab, nothing to edit
    // against. New charts arrive with a row of readings to overwrite.
    labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    series: [{ name: 'Series 1', data: [12, 19, 9, 24, 17] }],
    xTitle: '',
    yTitle: '',
    accent: ACCENTS.indigo,
    sketch: true,
    roughness: 1,
    ...data,
  }
}

export function makeTable(
  x: number,
  y: number,
  author: string,
  data: Partial<TableElement> = {},
): TableElement {
  const el: TableElement = {
    id: uid('table'),
    family: 'block',
    kind: 'table',
    ...base(author),
    x,
    y,
    w: 480,
    h: 280,
    title: 'Table',
    // A blank table still has to be a table: three columns and three rows is
    // the smallest thing someone can start typing into.
    columns: ['Column A', 'Column B', 'Column C'],
    rows: [
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
    ],
    numeric: [],
    sketch: true,
    roughness: 1,
    ...data,
  }
  // Tables do not scroll, so one arrives tall enough to show what it holds.
  if (data.h == null) el.h = tableHeight(el.rows.length)
  return el
}

export function makeInsight(
  x: number,
  y: number,
  author: string,
  data: Partial<InsightElement> = {},
): InsightElement {
  return {
    id: uid('insight'),
    family: 'block',
    kind: 'insight',
    ...base(author),
    x,
    y,
    w: 380,
    h: 260,
    title: 'Insight',
    body: '',
    bullets: [],
    source: 'ai',
    accent: ACCENTS.violet,
    ...data,
  }
}

export function makeImage(
  x: number,
  y: number,
  author: string,
  src: string,
  w = 320,
  h = 220,
): ImageElement {
  return {
    id: uid('img'),
    family: 'block',
    kind: 'image',
    ...base(author),
    x,
    y,
    w,
    h,
    src,
  }
}

/** Default footprint for a dropped emoji — big enough to read at 50% zoom. */
export const EMOJI_SIZE = 88

export function makeEmoji(
  x: number,
  y: number,
  author: string,
  emoji: string,
  size = EMOJI_SIZE,
): EmojiElement {
  return {
    id: uid('emoji'),
    family: 'block',
    kind: 'emoji',
    ...base(author),
    x,
    y,
    w: size,
    h: size,
    emoji,
  }
}

export function makeFrame(
  x: number,
  y: number,
  w: number,
  h: number,
  author: string,
  name = 'Frame',
): FrameElement {
  return {
    id: uid('frame'),
    family: 'block',
    kind: 'frame',
    ...base(author),
    x,
    y,
    w,
    h,
    name,
    accent: ACCENTS.slate,
  }
}

/** Minimum sensible footprint per kind — stops drag-create from making slivers. */
export function minSize(el: CanvasElement): { w: number; h: number } {
  if (el.family === 'shape') return { w: 8, h: 8 }
  const block = el as BlockElement
  switch (block.kind) {
    case 'sticky':
      return { w: 96, h: 96 }
    case 'text':
      return { w: 60, h: 24 }
    case 'kpi':
      return { w: 160, h: 104 }
    case 'chart':
      return { w: 240, h: 180 }
    case 'table':
      return { w: 260, h: 140 }
    case 'insight':
      return { w: 220, h: 140 }
    case 'revenue':
      return { w: 260, h: 180 }
    case 'emoji':
      return { w: 24, h: 24 }
    default:
      return { w: 60, h: 60 }
  }
}
