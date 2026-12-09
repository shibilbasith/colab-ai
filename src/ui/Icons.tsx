/** Line icons at a consistent 1.6 stroke, sized by the `size` prop. */

type P = { size?: number; className?: string }

const svg = (d: React.ReactNode, size = 18, className = '') => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden
  >
    {d}
  </svg>
)

export const IconMenu = ({ size, className }: P) =>
  svg(<><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>, size, className)

export const IconBack = ({ size, className }: P) =>
  svg(<><circle cx="12" cy="12" r="8.5" /><path d="M13.5 8.5 10 12l3.5 3.5" /></>, size, className)

export const IconLock = ({ size, className }: P) =>
  svg(<><rect x="5.5" y="10.5" width="13" height="9" rx="2.2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>, size, className)

export const IconHand = ({ size, className }: P) =>
  svg(
    <>
      <path d="M9 11V5.6a1.35 1.35 0 0 1 2.7 0V11" />
      <path d="M11.7 10.6V4.9a1.35 1.35 0 0 1 2.7 0v5.7" />
      <path d="M14.4 10.9V6.8a1.35 1.35 0 0 1 2.7 0V14" />
      <path d="M9 11V9.2a1.35 1.35 0 0 0-2.7 0v5.1c0 3.4 2.4 5.9 5.7 5.9s5.1-2.2 5.1-5.4" />
    </>,
    size,
    className,
  )

export const IconCursor = ({ size, className }: P) =>
  svg(<path d="M5 3.4 18.2 12.9l-5.6.7 2.6 5.8-2.3 1-2.6-5.8-4.3 3.5Z" />, size, className)

export const IconSquare = ({ size, className }: P) =>
  svg(<rect x="4.5" y="4.5" width="15" height="15" rx="2.6" />, size, className)

export const IconDiamond = ({ size, className }: P) =>
  svg(<path d="M12 3.6 20.4 12 12 20.4 3.6 12Z" />, size, className)

export const IconCircle = ({ size, className }: P) =>
  svg(<circle cx="12" cy="12" r="7.8" />, size, className)

export const IconArrow = ({ size, className }: P) =>
  svg(<><path d="M4 12h15.5" /><path d="M14 6.5 19.5 12 14 17.5" /></>, size, className)

export const IconLine = ({ size, className }: P) => svg(<path d="M4.5 19.5 19.5 4.5" />, size, className)

/* ----------------------------- arrow routing ---------------------------- */

export const IconArrowSharp = ({ size, className }: P) =>
  svg(<><path d="M4.5 19.5 19 5" /><path d="M12.5 5H19v6.5" /></>, size, className)

export const IconArrowCurved = ({ size, className }: P) =>
  svg(
    <>
      <path d="M4.5 19.5C4.5 11 9 5 19 5" />
      <path d="M13.5 4.4 19 5l.6 5.5" />
    </>,
    size,
    className,
  )

export const IconArrowElbow = ({ size, className }: P) =>
  svg(
    <>
      <path d="M4.5 19.5v-6h7V5H19" />
      <path d="M15.5 2 19 5l-3.5 3" />
    </>,
    size,
    className,
  )

/* ------------------------------- arrowheads ----------------------------- */

export const IconHeadNone = ({ size, className }: P) =>
  svg(<path d="M4 12h16" />, size, className)

export const IconHeadArrow = ({ size, className }: P) =>
  svg(<><path d="M4 12h15" /><path d="M13.5 7 18.5 12l-5 5" /></>, size, className)

export const IconHeadTriangle = ({ size, className }: P) =>
  svg(
    <>
      <path d="M4 12h10" />
      <path d="M13 7.5 20 12l-7 4.5Z" fill="currentColor" />
    </>,
    size,
    className,
  )

export const IconHeadDot = ({ size, className }: P) =>
  svg(
    <>
      <path d="M4 12h11" />
      <circle cx="17.5" cy="12" r="3" fill="currentColor" />
    </>,
    size,
    className,
  )

export const IconPencil = ({ size, className }: P) =>
  svg(<><path d="M4 20.2 4.8 16 16.4 4.5a1.9 1.9 0 0 1 2.7 0l.4.4a1.9 1.9 0 0 1 0 2.7L8 19.4Z" /><path d="M14.6 6.4 18 9.8" /></>, size, className)

export const IconText = ({ size, className }: P) =>
  svg(<><path d="M5 6.2V4.6h14v1.6" /><path d="M12 4.8v14.6" /><path d="M9 19.4h6" /></>, size, className)

export const IconImage = ({ size, className }: P) =>
  svg(<><rect x="3.6" y="5" width="16.8" height="14" rx="2.4" /><circle cx="8.6" cy="10" r="1.5" /><path d="m4.2 17.2 4.6-4.3 3.4 3.1 3-2.6 4.4 3.9" /></>, size, className)

export const IconEraser = ({ size, className }: P) =>
  svg(<><path d="m8.5 19.5-4-4a2 2 0 0 1 0-2.8l7.3-7.3a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8l-7 7Z" /><path d="M20 19.5h-9" /></>, size, className)

export const IconSticky = ({ size, className }: P) =>
  svg(<><path d="M4.5 5.5A1.5 1.5 0 0 1 6 4h12a1.5 1.5 0 0 1 1.5 1.5v8.2L13.7 19.5H6a1.5 1.5 0 0 1-1.5-1.5Z" /><path d="M19.4 13.7h-4.2a1.5 1.5 0 0 0-1.5 1.5v4.2" /></>, size, className)

export const IconEmoji = ({ size, className }: P) =>
  svg(<><circle cx="12" cy="12" r="8.5" /><path d="M8.8 14.4a4 4 0 0 0 6.4 0" /><path d="M9.2 9.6h.01" /><path d="M14.8 9.6h.01" /></>, size, className)

export const IconChart = ({ size, className }: P) =>
  svg(<><path d="M4.5 19.5V13" /><path d="M9.7 19.5V8.5" /><path d="M14.9 19.5v-7" /><path d="M20 19.5V5" /></>, size, className)

export const IconComment = ({ size, className }: P) =>
  svg(<path d="M20 13.4a6.6 6.6 0 0 1-6.6 6.6H8l-4 3v-3.9A6.6 6.6 0 0 1 4 13.4V9.6A6.6 6.6 0 0 1 10.6 3h2.8A6.6 6.6 0 0 1 20 9.6Z" />, size, className)

export const IconFrame = ({ size, className }: P) =>
  svg(<><path d="M7 3.5v17" /><path d="M17 3.5v17" /><path d="M3.5 7h17" /><path d="M3.5 17h17" /></>, size, className)

export const IconShapes = ({ size, className }: P) =>
  svg(<><path d="m8.4 3.8 4.2 6.9H4.2Z" /><rect x="12.5" y="12.5" width="7.8" height="7.8" rx="1.8" /><circle cx="7.6" cy="16.4" r="3.9" /></>, size, className)

export const IconUndo = ({ size, className }: P) =>
  svg(<><path d="M4.5 9.5h10a5 5 0 0 1 0 10H9" /><path d="M8 5.5 4 9.5l4 4" /></>, size, className)

export const IconRedo = ({ size, className }: P) =>
  svg(<><path d="M19.5 9.5h-10a5 5 0 0 0 0 10H15" /><path d="m16 5.5 4 4-4 4" /></>, size, className)

export const IconPlus = ({ size, className }: P) =>
  svg(<><path d="M12 5.5v13" /><path d="M5.5 12h13" /></>, size, className)

export const IconMinus = ({ size, className }: P) => svg(<path d="M5.5 12h13" />, size, className)

export const IconShare = ({ size, className }: P) =>
  svg(<><circle cx="17.5" cy="6" r="2.6" /><circle cx="6.5" cy="12" r="2.6" /><circle cx="17.5" cy="18" r="2.6" /><path d="m8.8 10.8 6.4-3.5" /><path d="m8.8 13.2 6.4 3.5" /></>, size, className)

export const IconHistory = ({ size, className }: P) =>
  svg(<><path d="M3.8 12a8.2 8.2 0 1 0 2.6-6" /><path d="M3.8 4.5V9h4.5" /><path d="M12 7.8V12l3 1.8" /></>, size, className)

export const IconSparkle = ({ size, className }: P) =>
  svg(<><path d="M12 3.2 13.7 9l5.8 1.7-5.8 1.7L12 18.2 10.3 12.4 4.5 10.7 10.3 9Z" /><path d="M18.5 4v3" /><path d="M20 5.5h-3" /></>, size, className)

/**
 * The Premium mark — the one icon in the set that is not drawn in
 * currentColor. Gold is what the badge means, and it has to read the same
 * against a lilac button, a purple gradient and a dark toolbar, so the colour
 * is the icon rather than a property of wherever it happens to sit. Filled
 * with a darker rim, because at the 12px it is drawn beside "Ask AI" an
 * outline-only crown loses its points.
 */
export const IconCrown = ({ size = 18, className }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
    <path
      d="M3.4 8.4 8 11.8 12 5.4l4 6.4 4.6-3.4-1.1 8.8H4.5Z"
      fill="#f6c544"
      stroke="#d99b06"
      strokeWidth={1.2}
      strokeLinejoin="round"
    />
  </svg>
)

export const IconSend = ({ size, className }: P) =>
  svg(<path d="M4.6 11.4 19.6 5l-6.4 15-1.9-6.1Z" />, size, className)

export const IconTrash = ({ size, className }: P) =>
  svg(<><path d="M4.8 6.5h14.4" /><path d="M9.4 6.5V4.8h5.2v1.7" /><path d="M6.6 6.5 7.4 19a1.4 1.4 0 0 0 1.4 1.3h6.4a1.4 1.4 0 0 0 1.4-1.3l.8-12.5" /></>, size, className)

export const IconCopy = ({ size, className }: P) =>
  svg(<><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 5.5v-.4a1.6 1.6 0 0 0-1.6-1.6H6.1a1.6 1.6 0 0 0-1.6 1.6v7.8a1.6 1.6 0 0 0 1.6 1.6h.4" /></>, size, className)

export const IconGroup = ({ size, className }: P) =>
  svg(<><rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.4" /><rect x="13" y="13" width="7.5" height="7.5" rx="1.4" /><path d="M13 6.5h7.5M6.5 13v7.5" /></>, size, className)

export const IconLayerUp = ({ size, className }: P) =>
  svg(<><path d="m12 3.8 7.5 4.2-7.5 4.2L4.5 8Z" /><path d="m5.5 12.6-1 .6 7.5 4.2 7.5-4.2-1-.6" /></>, size, className)

export const IconLayerDown = ({ size, className }: P) =>
  svg(<><path d="m12 11.8 7.5 4.2-7.5 4.2L4.5 16Z" /><path d="m5.5 11.4-1-.6L12 6.6l7.5 4.2-1 .6" /></>, size, className)

export const IconGrid = ({ size, className }: P) =>
  svg(<><path d="M3.5 9.5h17" /><path d="M3.5 14.5h17" /><path d="M9.5 3.5v17" /><path d="M14.5 3.5v17" /></>, size, className)

export const IconDotGrid = ({ size, className }: P) =>
  svg(
    <g fill="currentColor" stroke="none">
      <circle cx="6" cy="6" r="1.25" /><circle cx="12" cy="6" r="1.25" /><circle cx="18" cy="6" r="1.25" />
      <circle cx="6" cy="12" r="1.25" /><circle cx="12" cy="12" r="1.25" /><circle cx="18" cy="12" r="1.25" />
      <circle cx="6" cy="18" r="1.25" /><circle cx="12" cy="18" r="1.25" /><circle cx="18" cy="18" r="1.25" />
    </g>,
    size,
    className,
  )

/** The "no backdrop" tile: a bare sheet. */
export const IconPlain = ({ size, className }: P) =>
  svg(<rect x="4" y="4" width="16" height="16" rx="3" />, size, className)

export const IconCheck = ({ size, className }: P) => svg(<path d="m5 12.6 4.6 4.4L19 6.8" />, size, className)

export const IconClose = ({ size, className }: P) =>
  svg(<><path d="M6 6l12 12" /><path d="M18 6 6 18" /></>, size, className)

export const IconChevronDown = ({ size, className }: P) => svg(<path d="m6.5 9.5 5.5 5.5 5.5-5.5" />, size, className)

export const IconDots = ({ size, className }: P) =>
  svg(
    <>
      <circle cx="5.5" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.15" fill="currentColor" stroke="none" />
    </>,
    size,
    className,
  )

export const IconEye = ({ size, className }: P) =>
  svg(<><path d="M2.8 12S6.5 5.8 12 5.8 21.2 12 21.2 12 17.5 18.2 12 18.2 2.8 12 2.8 12Z" /><circle cx="12" cy="12" r="2.9" /></>, size, className)

export const IconTable = ({ size, className }: P) =>
  svg(<><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17" /><path d="M9.5 9.5v10" /></>, size, className)

export const IconImport = ({ size, className }: P) =>
  svg(<><path d="M12 3.5v10" /><path d="m8.2 10 3.8 3.8L15.8 10" /><path d="M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" /></>, size, className)

export const IconGauge = ({ size, className }: P) =>
  svg(<><path d="M4.2 17a8.5 8.5 0 1 1 15.6 0" /><path d="m12 13.5 3.6-3.8" /></>, size, className)

export const IconLightning = ({ size, className }: P) =>
  svg(<path d="M13.4 3 5.8 13.4h5.1l-.7 7.6 7.6-10.4h-5.1Z" />, size, className)

export const IconAlignLeft = ({ size, className }: P) =>
  svg(<><path d="M4 3.5v17" /><rect x="7.5" y="6" width="11" height="4" rx="1" /><rect x="7.5" y="14" width="7" height="4" rx="1" /></>, size, className)

export const IconAlignCenterX = ({ size, className }: P) =>
  svg(<><path d="M12 3.5v17" /><rect x="5" y="6" width="14" height="4" rx="1" /><rect x="8" y="14" width="8" height="4" rx="1" /></>, size, className)

export const IconAlignRight = ({ size, className }: P) =>
  svg(<><path d="M20 3.5v17" /><rect x="5.5" y="6" width="11" height="4" rx="1" /><rect x="9.5" y="14" width="7" height="4" rx="1" /></>, size, className)

export const IconAlignTop = ({ size, className }: P) =>
  svg(<><path d="M3.5 4h17" /><rect x="6" y="7.5" width="4" height="11" rx="1" /><rect x="14" y="7.5" width="4" height="7" rx="1" /></>, size, className)

export const IconAlignCenterY = ({ size, className }: P) =>
  svg(<><path d="M3.5 12h17" /><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="8" width="4" height="8" rx="1" /></>, size, className)

export const IconAlignBottom = ({ size, className }: P) =>
  svg(<><path d="M3.5 20h17" /><rect x="6" y="5.5" width="4" height="11" rx="1" /><rect x="14" y="9.5" width="4" height="7" rx="1" /></>, size, className)

/* ------------------------------ home screen ---------------------------- */

export const IconSearch = ({ size, className }: P) =>
  svg(<><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>, size, className)

export const IconHome = ({ size, className }: P) =>
  svg(<><path d="M4 10.6 12 4l8 6.6V19a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 19Z" /><path d="M9.6 20.4v-6h4.8v6" /></>, size, className)

export const IconStar = ({ size, className }: P) =>
  svg(<path d="m12 4.2 2.42 4.9 5.41.79-3.92 3.81.93 5.39L12 16.55l-4.84 2.54.93-5.39-3.92-3.81 5.41-.79Z" />, size, className)

export const IconStarSolid = ({ size, className }: P) =>
  svg(<path d="m12 4.2 2.42 4.9 5.41.79-3.92 3.81.93 5.39L12 16.55l-4.84 2.54.93-5.39-3.92-3.81 5.41-.79Z" fill="currentColor" />, size, className)

export const IconUsers = ({ size, className }: P) =>
  svg(<><circle cx="9.5" cy="8.5" r="3.2" /><path d="M3.8 19.2a5.9 5.9 0 0 1 11.4 0" /><path d="M16 5.6a3.2 3.2 0 0 1 0 6.1" /><path d="M17.6 14.4a5.9 5.9 0 0 1 2.6 4.8" /></>, size, className)

export const IconUserPlus = ({ size, className }: P) =>
  svg(<><circle cx="10" cy="8.5" r="3.4" /><path d="M4 19.4a6 6 0 0 1 12 0" /><path d="M18.6 8.4v5" /><path d="M21.1 10.9h-5" /></>, size, className)

export const IconViewList = ({ size, className }: P) =>
  svg(<><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /><circle cx="4" cy="7" r="0.1" /></>, size, className)

export const IconViewGrid = ({ size, className }: P) =>
  svg(<><rect x="4" y="4" width="7" height="7" rx="1.6" /><rect x="13" y="4" width="7" height="7" rx="1.6" /><rect x="4" y="13" width="7" height="7" rx="1.6" /><rect x="13" y="13" width="7" height="7" rx="1.6" /></>, size, className)

export const IconFolder = ({ size, className }: P) =>
  svg(<path d="M3.6 7.4a1.6 1.6 0 0 1 1.6-1.6h3.5l1.9 2.2h7.8a1.6 1.6 0 0 1 1.6 1.6v8.6a1.6 1.6 0 0 1-1.6 1.6H5.2a1.6 1.6 0 0 1-1.6-1.6Z" />, size, className)

export const IconBoard = ({ size, className }: P) =>
  svg(<><rect x="3.5" y="4.5" width="17" height="15" rx="2.2" /><rect x="6.6" y="7.6" width="5" height="4.4" rx="1" /><rect x="13.4" y="7.6" width="4" height="8.8" rx="1" /><rect x="6.6" y="14.4" width="5" height="2" rx="1" /></>, size, className)

export const IconSun = ({ size, className }: P) =>
  svg(<><circle cx="12" cy="12" r="4" /><path d="M12 2.6v2M12 19.4v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.6 12h2M19.4 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" /></>, size, className)

export const IconMoon = ({ size, className }: P) =>
  svg(<path d="M20 14.2A8.4 8.4 0 0 1 9.8 4a8.4 8.4 0 1 0 10.2 10.2Z" />, size, className)

export const IconSystem = ({ size, className }: P) =>
  svg(<><rect x="3" y="4.5" width="18" height="12" rx="2" /><path d="M8.5 20h7M12 16.5V20" /></>, size, className)

export const IconSignOut = ({ size, className }: P) =>
  svg(<><path d="M14.5 7.5V5.6A1.6 1.6 0 0 0 12.9 4H6.1A1.6 1.6 0 0 0 4.5 5.6v12.8A1.6 1.6 0 0 0 6.1 20h6.8a1.6 1.6 0 0 0 1.6-1.6v-1.9" /><path d="M10.5 12h9.5" /><path d="m17.4 8.9 3.1 3.1-3.1 3.1" /></>, size, className)

export const IconRename = ({ size, className }: P) =>
  svg(<><path d="M4 20h16" /><path d="M14.6 4.9a1.9 1.9 0 0 1 2.7 2.7l-8 8-3.6.9.9-3.6Z" /></>, size, className)

export const IconLink = ({ size, className }: P) =>
  svg(<><path d="M10.2 13.8a3.7 3.7 0 0 0 5.3 0l2.6-2.6a3.75 3.75 0 0 0-5.3-5.3l-1.3 1.3" /><path d="M13.8 10.2a3.7 3.7 0 0 0-5.3 0l-2.6 2.6a3.75 3.75 0 0 0 5.3 5.3l1.3-1.3" /></>, size, className)

/* ------------------------------ document ------------------------------ */

export const IconDocument = ({ size, className }: P) =>
  svg(
    <>
      <path d="M7 3.5h7l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z" />
      <path d="M13.5 3.5V8h4.5" />
      <path d="M9 12h6" />
      <path d="M9 15.5h6" />
    </>,
    size,
    className,
  )

export const IconSplitView = ({ size, className }: P) =>
  svg(<><rect x="3.5" y="4.5" width="17" height="15" rx="2.2" /><path d="M11 4.5v15" /><path d="M6 8.5h2.5" /><path d="M6 11.5h2.5" /></>, size, className)

export const IconCanvasView = ({ size, className }: P) =>
  svg(
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
      <rect x="7" y="8" width="4.5" height="4" rx="0.8" />
      <circle cx="15.5" cy="14.5" r="2" />
    </>,
    size,
    className,
  )

export const IconGrip = ({ size, className }: P) =>
  svg(
    <>
      <circle cx="9" cy="6.5" r="0.9" fill="currentColor" />
      <circle cx="15" cy="6.5" r="0.9" fill="currentColor" />
      <circle cx="9" cy="12" r="0.9" fill="currentColor" />
      <circle cx="15" cy="12" r="0.9" fill="currentColor" />
      <circle cx="9" cy="17.5" r="0.9" fill="currentColor" />
      <circle cx="15" cy="17.5" r="0.9" fill="currentColor" />
    </>,
    size,
    className,
  )

export const IconTimer = ({ size, className }: P) =>
  svg(<><circle cx="12" cy="13.5" r="7" /><path d="M12 13.5V10" /><path d="M10 3.5h4" /><path d="M12 3.5v3" /><path d="m18.2 7.3 1.3-1.3" /></>, size, className)

export const IconPause = ({ size, className }: P) =>
  svg(<><path d="M9 6.5v11" /><path d="M15 6.5v11" /></>, size, className)

export const IconPlay = ({ size, className }: P) =>
  svg(<path d="M8.5 6.2v11.6L18 12Z" />, size, className)

export const IconPresent = ({ size, className }: P) =>
  svg(<><rect x="3.5" y="4.5" width="17" height="11.5" rx="1.8" /><path d="M12 16v3.5" /><path d="M8.5 19.5h7" /><path d="m10.5 8 3.5 2.2-3.5 2.2Z" /></>, size, className)

export const IconChevronLeft = ({ size, className }: P) => svg(<path d="m14.5 6-6 6 6 6" />, size, className)

export const IconChevronRight = ({ size, className }: P) => svg(<path d="m9.5 6 6 6-6 6" />, size, className)

export const IconVote = ({ size, className }: P) =>
  svg(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" /></>, size, className)

export const IconBell = ({ size, className }: P) =>
  svg(<><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5h-14Z" /><path d="M10.2 20a2 2 0 0 0 3.6 0" /></>, size, className)

export const IconWand = ({ size, className }: P) =>
  svg(<><path d="m4.5 19.5 10-10" /><path d="m13 8 3 3" /><path d="M17.5 3.5v3M16 5h3" /><path d="M19.5 10.5v2M18.5 11.5h2" /><path d="M8.5 3.5v2M7.5 4.5h2" /></>, size, className)

export const IconSort = ({ size, className }: P) =>
  svg(<><rect x="4" y="4.5" width="4.5" height="4.5" rx="1" /><rect x="4" y="13" width="4.5" height="4.5" rx="1" /><rect x="11" y="4.5" width="4.5" height="4.5" rx="1" /><rect x="11" y="13" width="4.5" height="4.5" rx="1" /><path d="M19.5 5v14" /></>, size, className)

export const IconCommand = ({ size, className }: P) =>
  svg(<path d="M9 9V6.5A2.5 2.5 0 1 0 6.5 9H9Zm0 0h6m-6 0v6m6-6V6.5A2.5 2.5 0 1 1 17.5 9H15Zm0 0v6m0 0h-6m6 0v2.5a2.5 2.5 0 1 0 2.5-2.5H15Zm-6 0v2.5A2.5 2.5 0 1 1 6.5 15H9Z" />, size, className)
