/* ------------------------------------------------------------------ *
 * Canvas document model.
 *
 * Everything on the board is an Element. Two families share one flat
 * shape so ordering, selection, grouping and transforms stay uniform:
 *
 *   - ShapeElement  -> painted on the 2D canvas (freehand, geometry, arrows)
 *   - BlockElement  -> rendered as DOM (sticky notes, analytics, text)
 *
 * Array order in the store IS z-order: last element paints on top.
 * ------------------------------------------------------------------ */

export type Tool =
  | 'select'
  | 'hand'
  | 'sticky'
  | 'text'
  | 'draw'
  | 'eraser'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'frame'
  | 'analytics'
  | 'comment'
  | 'image'

export type ShapeKind = 'draw' | 'rect' | 'ellipse' | 'diamond' | 'line' | 'arrow'
export type BlockKind =
  | 'sticky'
  | 'text'
  | 'kpi'
  | 'revenue'
  | 'chart'
  | 'table'
  | 'insight'
  | 'image'
  | 'frame'

export type Point = { x: number; y: number }
export type Vec2 = [number, number]

export type FillStyle = 'none' | 'solid' | 'hachure' | 'cross'
export type StrokeStyle = 'solid' | 'dashed' | 'dotted'
export type Edges = 'sharp' | 'round'
export type Arrowhead = 'none' | 'arrow' | 'triangle' | 'dot'

/**
 * How a connector gets from A to B:
 *   sharp  - straight segments through every point
 *   curved - the same points, smoothed
 *   elbow  - auto-routed orthogonal run that steers around what it connects
 */
export type ArrowType = 'sharp' | 'curved' | 'elbow'

/** Which edge of a bound element an elbow route leaves or enters by. */
export type Side = 'top' | 'right' | 'bottom' | 'left'

/** An arrow endpoint glued to another element; recomputed whenever it moves. */
export type Binding = { elementId: string; gap: number }

export interface BaseElement {
  id: string
  /** Top-left of the axis-aligned local box, in world units. */
  x: number
  y: number
  w: number
  h: number
  /** Rotation in radians around the box centre. */
  angle: number
  opacity: number
  locked: boolean
  groupId: string | null
  /** Peer id of whoever last touched it — drives the collaborator halo. */
  author: string
  updatedAt: number
}

export interface ShapeElement extends BaseElement {
  family: 'shape'
  kind: ShapeKind
  stroke: string
  fill: string
  fillStyle: FillStyle
  strokeWidth: number
  strokeStyle: StrokeStyle
  /** 0 = ruler-straight, 1 = artist, 2 = cartoonist. */
  roughness: number
  edges: Edges
  /** Stable per-element seed so the sketchy pass never jitters between frames. */
  seed: number
  /** Freehand / line / arrow geometry, local to (x, y). */
  points?: Vec2[]
  pressures?: number[]
  startBinding?: Binding | null
  endBinding?: Binding | null
  startArrow?: Arrowhead
  endArrow?: Arrowhead
  /** Routing style for line/arrow elements. Defaults to `sharp`. */
  arrowType?: ArrowType
  /** Elbow only: the user has nudged a segment, so keep their route. */
  elbowManual?: boolean
  /** Text riding along an arrow or inside a shape. */
  label?: string
}

export type ChartKind = 'gauge' | 'donut' | 'bar' | 'line' | 'area' | 'stacked'

export interface Series {
  name: string
  color?: string
  data: number[]
}

export interface BlockBase extends BaseElement {
  family: 'block'
  kind: BlockKind
}

export interface StickyElement extends BlockBase {
  kind: 'sticky'
  text: string
  color: string
  fontSize: number
  /** Handwriting font for the whiteboard feel. */
  handwritten: boolean
}

export interface TextElement extends BlockBase {
  kind: 'text'
  text: string
  color: string
  fontSize: number
  weight: number
  align: 'left' | 'center' | 'right'
  handwritten: boolean
}

export interface KpiElement extends BlockBase {
  kind: 'kpi'
  label: string
  value: string
  delta: number | null
  /** True when a fall in the number is the good outcome (churn, cost). */
  invertDelta?: boolean
  caption?: string
  spark: number[] | null
  accent: string
}

export interface RevenueElement extends BlockBase {
  kind: 'revenue'
  title: string
  total: string
  breakdown: { label: string; value: string }[]
  accent: string
}

export interface ChartElement extends BlockBase {
  kind: 'chart'
  title: string
  subtitle?: string
  chart: ChartKind
  labels: string[]
  series: Series[]
  /** Donut only. */
  centerLabel?: string
  centerValue?: string
  accent: string
}

export interface TableElement extends BlockBase {
  kind: 'table'
  title: string
  columns: string[]
  rows: (string | number)[][]
  /** Column indices rendered right-aligned with tabular figures. */
  numeric: number[]
}

export interface InsightElement extends BlockBase {
  kind: 'insight'
  title: string
  body: string
  bullets: string[]
  source: 'ai' | 'user'
  accent: string
}

export interface ImageElement extends BlockBase {
  kind: 'image'
  src: string
  caption?: string
}

export interface FrameElement extends BlockBase {
  kind: 'frame'
  name: string
  accent: string
}

export type BlockElement =
  | StickyElement
  | TextElement
  | KpiElement
  | RevenueElement
  | ChartElement
  | TableElement
  | InsightElement
  | ImageElement
  | FrameElement

export type CanvasElement = ShapeElement | BlockElement

export const isShape = (el: CanvasElement): el is ShapeElement => el.family === 'shape'
export const isBlock = (el: CanvasElement): el is BlockElement => el.family === 'block'

/* --------------------------- collaboration --------------------------- */

export type Role = 'viewer' | 'commenter' | 'editor' | 'owner'

export interface Peer {
  /** Unique per connection, so two tabs are two cursors. */
  id: string
  /** The account behind the cursor. Two tabs of one person share this. */
  userId: string
  name: string
  color: string
  initials: string
  role: Role
  /** World-space cursor, null when the pointer has left the surface. */
  cursor: Point | null
  selection: string[]
  tool: Tool
  lastSeen: number
}

export interface CommentReply {
  id: string
  authorId: string
  authorName: string
  body: string
  at: number
}

export interface CommentThread {
  id: string
  /** Anchored to an element when set, otherwise pinned to raw canvas space. */
  elementId: string | null
  x: number
  y: number
  resolved: boolean
  replies: CommentReply[]
  createdAt: number
}

export interface HistoryEntry {
  id: string
  label: string
  at: number
  authorId: string
  elements: CanvasElement[]
}

export type Camera = { x: number; y: number; zoom: number }
