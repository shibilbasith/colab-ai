/* ------------------------------------------------------------------ *
 * The toolbar strip, and the thesis.
 *
 * Most canvases stop at ink and most dashboards stop at data. The claim
 * worth making is that here they are the same kind of object, so this
 * section puts them next to each other and draws the arrow.
 * ------------------------------------------------------------------ */

import { arrow, line, rect, sketch } from '../../lib/sketch'
import {
  IconArrow,
  IconChart,
  IconCircle,
  IconComment,
  IconCursor,
  IconEraser,
  IconFrame,
  IconImage,
  IconPencil,
  IconSparkle,
  IconSquare,
  IconSticky,
  IconText,
} from '../Icons'
import { Ink, Reveal } from './Ink'
import { Bars, Donut, DrawSurface, Eyebrow, Kpi, Sticky } from './parts'

/* ------------------------------- toolstrip ------------------------------ */

const TOOLS = [
  { icon: IconCursor, name: 'Select', key: 'V' },
  { icon: IconPencil, name: 'Draw', key: 'P' },
  { icon: IconSquare, name: 'Rectangle', key: 'R' },
  { icon: IconCircle, name: 'Ellipse', key: 'O' },
  { icon: IconArrow, name: 'Arrow', key: 'A' },
  { icon: IconText, name: 'Text', key: '8' },
  { icon: IconSticky, name: 'Sticky note', key: '9' },
  { icon: IconChart, name: 'Blocks', key: 'B' },
  { icon: IconImage, name: 'Image', key: '0' },
  { icon: IconFrame, name: 'Frame', key: 'F' },
  { icon: IconComment, name: 'Comment', key: 'C' },
  { icon: IconEraser, name: 'Eraser', key: 'E' },
]

const NUDGE = arrow([[30, 58], [12, 34], [16, 4]], { seed: 903, roughness: 1.2 })

export function Toolstrip() {
  return (
    <section className="relative mx-auto w-full max-w-[1220px] px-6 pb-24 lg:pb-32">
      <Reveal className="relative flex flex-col items-center">
        <div className="island flex max-w-full items-center gap-1 overflow-x-auto px-2 py-2 thin-scroll">
          {TOOLS.map(({ icon: Icon, name, key }) => (
            <span key={name} className="tool-btn shrink-0" title={`${name} · ${key}`}>
              <Icon size={18} />
            </span>
          ))}
          <span className="mx-1 h-6 w-px shrink-0 bg-[var(--color-line)]" />
          <span className="ai-btn shrink-0">
            <IconSparkle size={15} />
            Ask AI
          </span>
        </div>

        {/* Said in the margin, because it is the thing people do not expect.
            Pinned to the bar's centre, which is where the blocks button sits. */}
        <div className="absolute top-full left-1/2 hidden -translate-x-3 items-start gap-2 sm:flex">
          <Ink
            paths={NUDGE}
            width={34}
            height={64}
            className="h-[40px] w-[24px] shrink-0 text-[var(--color-brand-500)]"
            strokeWidth={1.8}
            delay={260}
          />
          <span className="hand mt-7 text-[19px] leading-none text-[var(--color-brand-500)]">
            charts come out of the same bar
          </span>
        </div>
      </Reveal>
    </section>
  )
}

/* -------------------------------- thesis -------------------------------- */

const CROSS = arrow([[6, 92], [78, 40], [176, 58], [258, 26]], { seed: 404, roughness: 1.15 })
const SCRIBBLE = sketch(
  [[4, 44], [26, 12], [48, 52], [72, 8], [96, 46], [122, 16], [146, 40]],
  { seed: 21, roughness: 1.4, passes: 1 },
)
const BOX = rect(3, 3, 154, 74, { seed: 900, roughness: 1.6 })
const RULE = line(0, 4, 320, 4, { seed: 55, roughness: 1.1, passes: 1 })

export function Surface() {
  return (
    <section id="surface" className="relative mx-auto w-full max-w-[1220px] scroll-mt-24 px-6 pb-24 lg:pb-36">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-end lg:gap-16">
        <Reveal>
          <Eyebrow>the whole point</Eyebrow>
          <h2 className="display mt-4 text-[clamp(32px,4.6vw,50px)] text-[var(--color-ink-900)]">
            Two kinds of thinking.
            <br />
            One surface.
          </h2>
        </Reveal>

        <Reveal delay={90}>
          <p className="lede text-[16.5px] leading-[1.68] text-[var(--color-ink-500)]">
            The messy half of the work — the arrow, the maybe, the note someone left at
            midnight — usually lives in a different tool from the half with the figures in it.
            So the argument happens in one window and the evidence sits in another, and the
            two drift apart. Here a chart is a canvas object. It sits in the same coordinate
            space, the same z-order and the same selection as the scribble beside it, and you
            can group the two together and drag them somewhere else.
          </p>
        </Reveal>
      </div>

      {/* --------------------------- the mixed scene --------------------------
          The panel hands the reader the pen: the section argues that ink and
          data share a surface, and this is the surface, so it takes ink. */}
      <Reveal delay={120} className="mt-14">
        <DrawSurface className="relative overflow-hidden rounded-[26px] border border-[var(--color-line)] bg-[var(--color-canvas)] p-5 shadow-[var(--shadow-card)] sm:p-8">
          <div className="lattice absolute inset-0 opacity-60" />

          <div className="relative grid gap-8 md:grid-cols-2 md:gap-4">
            {/* ------------------------------- ink ------------------------------ */}
            <div className="relative min-h-[320px]">
              <span className="menu-label absolute top-0 left-1">Unstructured</span>

              <Ink
                paths={SCRIBBLE}
                width={150}
                height={56}
                className="absolute top-[46px] left-2 h-[44px] w-[120px] text-[var(--color-ink-700)]"
                strokeWidth={2.2}
                delay={200}
              />

              <div className="absolute top-[104px] left-0">
                <Ink
                  paths={BOX}
                  width={160}
                  height={80}
                  className="h-[86px] w-[172px] text-[#1971c2]"
                  strokeWidth={2}
                  delay={420}
                  stagger={160}
                />
                <span className="hand absolute inset-0 grid place-items-center text-[21px] text-[var(--color-ink-700)]">
                  onboarding
                </span>
              </div>

              <div className="absolute top-[20px] right-0 sm:right-[26%]">
                <Sticky paper="#FFE4E6" rotate={5} size={138}>
                  churn spikes in week 2
                </Sticky>
              </div>

              <div className="absolute bottom-1 left-2">
                <Sticky paper="#DCFCE7" rotate={-4} size={128}>
                  ask support?
                </Sticky>
              </div>
            </div>

            {/* ---------------------------- analytics --------------------------- */}
            <div className="relative min-h-[320px]">
              <span className="menu-label absolute top-0 right-1">Structured</span>

              <div className="absolute top-[38px] right-0 flex flex-col items-end gap-4">
                <Kpi
                  label="Net revenue retention"
                  value="104.2%"
                  delta="+2.1pt"
                  data={[96, 98, 97, 100, 101, 103, 104]}
                  width={218}
                />

                <div className="block-card flex items-center gap-4 p-4">
                  <Donut slices={[52, 26, 14, 8]} size={84} />
                  <div className="space-y-1.5">
                    {[
                      ['Enterprise', '#6366F1'],
                      ['Team', '#0EA5E9'],
                      ['Starter', '#10B981'],
                      ['Trial', '#F59E0B'],
                    ].map(([label, colour]) => (
                      <div key={label} className="flex items-center gap-2 text-[11.5px] text-[var(--color-ink-500)]">
                        <span className="h-2 w-2 rounded-full" style={{ background: colour }} />
                        {label}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="block-card absolute bottom-0 left-0 hidden p-4 sm:block">
                <span className="text-[11.5px] font-medium text-[var(--color-ink-500)]">Q1 vs Q2</span>
                <div className="mt-2">
                  <Bars groups={[[34, 41], [39, 47], [44, 58]]} width={168} height={72} />
                </div>
              </div>
            </div>
          </div>

          {/* The arrow that makes the point, drawn across the seam. */}
          <Ink
            paths={CROSS}
            width={264}
            height={110}
            className="pointer-events-none absolute top-[30%] left-[19%] hidden h-[128px] w-[52%] text-[var(--color-brand-500)] md:block"
            strokeWidth={2.1}
            delay={340}
            stagger={180}
            duration={780}
          />
          <span className="hand absolute top-[55%] left-[26%] hidden rounded bg-[var(--color-canvas)] px-1.5 text-[18px] leading-none text-[var(--color-brand-500)] md:block">
            this arrow is bound to that card
          </span>
        </DrawSurface>
      </Reveal>

      {/* ------------------------------- the facts ---------------------------- */}
      <div className="mt-16 grid gap-x-10 gap-y-9 sm:grid-cols-3">
        {FACTS.map((fact, i) => (
          <Reveal key={fact.title} delay={i * 80}>
            <Ink
              paths={RULE}
              width={320}
              height={8}
              className="h-[8px] w-full text-[var(--color-line-strong)]"
              strokeWidth={1.6}
              delay={i * 90}
            />
            <h3 className="mt-4 text-[15.5px] font-semibold tracking-[-0.01em] text-[var(--color-ink-900)]">
              {fact.title}
            </h3>
            <p className="mt-2 text-[14px] leading-[1.6] text-[var(--color-ink-500)]">{fact.body}</p>
          </Reveal>
        ))}
      </div>
    </section>
  )
}

const FACTS = [
  {
    title: 'One coordinate space',
    body: 'Ink and blocks share a z-order and a selection model. Group a chart with the arrow pointing at it and drag both somewhere else.',
  },
  {
    title: 'Connectors that stay connected',
    body: 'Arrows bind to blocks and recompute from live geometry rather than remembering an endpoint. Move the chart; the arrow follows it.',
  },
  {
    title: 'Routing that re-forms itself',
    body: 'Straight, curved, or an elbow that picks which face to leave and enter by, keeps its clearance, and rebuilds its corners when either end moves.',
  },
]
