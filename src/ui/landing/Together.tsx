/* ------------------------------------------------------------------ *
 * Collaboration.
 *
 * The interesting claims here are all about where the checks live, so
 * the copy says where they live. The picture is the room: a header with
 * everybody in it, cursors that belong to people, and a comment pinned
 * to the thing it is about.
 * ------------------------------------------------------------------ */

import { check } from '../../lib/sketch'
import { IconComment, IconHistory, IconShare } from '../Icons'
import { Ink, Reveal } from './Ink'
import { Eyebrow, Kpi, PeerCursor, Sticky } from './parts'

const TICK = check(1, 1, 12, { seed: 44 })

const PEOPLE = [
  { initials: 'MK', color: '#0EA5E9' },
  { initials: 'RS', color: '#F43F5E' },
  { initials: 'AO', color: '#10B981' },
  { initials: 'JL', color: '#8B5CF6' },
]

const FACTS = [
  {
    title: 'Nobody signed out ever sees a board',
    body: 'The sync socket authenticates on the HTTP upgrade, from the same session cookie the API uses. One that fails is refused before the handshake rather than closed after it.',
  },
  {
    title: 'Roles are enforced where it counts',
    body: 'Viewer, commenter, editor. The browser greys the button out; the server is what drops the write, whatever the client happens to believe.',
  },
  {
    title: 'Element-level deltas, not snapshots',
    body: 'Only what changed goes on the wire. Two people editing different blocks in the same second do not overwrite one another.',
  },
  {
    title: 'A closed laptop leaves no ghost',
    body: 'The client reconnects with backoff and the server pings every fifteen seconds, dropping peers that stop answering. A refused reconnect is diagnosed rather than retried forever.',
  },
]

export function Together() {
  return (
    <section id="together" className="relative mx-auto w-full max-w-[1220px] scroll-mt-24 px-6 py-24 lg:py-32">
      <div className="grid gap-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-center lg:gap-16">
        {/* ------------------------------- the room ----------------------------- */}
        <Reveal className="order-2 lg:order-1">
          <div className="overflow-hidden rounded-[22px] border border-[var(--color-line)] bg-[var(--color-canvas)] shadow-[var(--shadow-lift)]">
            {/* header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="truncate text-[13px] font-semibold text-[var(--color-ink-900)]">
                  Q2 planning
                </span>
                <span className="flex items-center gap-1.5 rounded-full bg-[var(--color-shell)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-ink-500)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Live
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="flex -space-x-2">
                  {PEOPLE.map((person) => (
                    <span
                      key={person.initials}
                      className="grid h-7 w-7 place-items-center rounded-full border-2 border-[var(--color-surface)] text-[10px] font-bold text-white"
                      style={{ background: person.color }}
                    >
                      {person.initials}
                    </span>
                  ))}
                </div>
                <span className="flex items-center gap-1.5 rounded-lg bg-[var(--color-brand-500)] px-2.5 py-1.5 text-[11.5px] font-semibold text-white">
                  <IconShare size={13} />
                  Share
                </span>
              </div>
            </div>

            {/* the board */}
            <div className="relative h-[320px]">
              <div className="lattice absolute inset-0 opacity-60" />

              <div className="absolute top-9 left-7">
                <Kpi
                  label="Active accounts"
                  value="1,284"
                  delta="+4.8%"
                  data={[18, 21, 20, 26, 24, 31, 34]}
                  width={196}
                />
              </div>

              <div className="absolute right-6 bottom-7">
                <Sticky paper="#DBEAFE" rotate={3} size={132}>
                  move this to Q3?
                </Sticky>
              </div>

              {/* a comment, pinned to the card it is about */}
              <div className="absolute top-[126px] left-[150px] z-30">
                <span className="grid h-7 w-7 place-items-center rounded-full rounded-bl-[3px] bg-[var(--color-brand-500)] text-white shadow-md">
                  <IconComment size={14} />
                </span>
                <div className="island-solid absolute top-8 left-1 w-[184px] rounded-xl border border-[var(--color-line)] p-2.5 shadow-[var(--shadow-island)]">
                  <div className="flex items-center gap-1.5">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-[#10B981] text-[8.5px] font-bold text-white">
                      AO
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--color-ink-900)]">Ada</span>
                    <span className="text-[10px] text-[var(--color-ink-400)]">2m</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-snug text-[var(--color-ink-700)]">
                    This is the number the board meeting will ask about. Can we pin the source?
                  </p>
                </div>
              </div>

              <PeerCursor name="Mira" color="#0EA5E9" hint="drawing" className="drift-a" style={{ top: 54, right: 84 }} />
              <PeerCursor name="Ravi" color="#F43F5E" className="drift-b" style={{ bottom: 74, left: 96 }} />
            </div>

            {/* footer */}
            <div className="flex items-center gap-4 border-t border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-[11px] text-[var(--color-ink-400)]">
              <span className="flex items-center gap-1.5">
                <IconHistory size={13} />
                Activity history, with restore
              </span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">Viewer · Commenter · Editor</span>
            </div>
          </div>
        </Reveal>

        {/* ------------------------------ the claims ---------------------------- */}
        <div className="order-1 lg:order-2">
          <Reveal>
            <Eyebrow>in the room</Eyebrow>
            <h2 className="display mt-4 text-[clamp(32px,4.6vw,50px)] text-[var(--color-ink-900)]">
              Hand over a link.
              <br />
              They land in the room.
            </h2>
            <p className="lede mt-6 text-[16.5px] leading-[1.66] text-[var(--color-ink-500)]">
              Opening a share link signs someone in, adds them at whatever role the link grants
              and drops them onto the board. Rotating the link revokes every copy handed out so
              far without changing the address anyone bookmarked.
            </p>
          </Reveal>

          <ul className="mt-9 space-y-6">
            {FACTS.map((fact, i) => (
              <Reveal as="li" key={fact.title} delay={i * 70} className="flex gap-3.5">
                <Ink
                  paths={TICK}
                  width={14}
                  height={14}
                  className="mt-[5px] h-[15px] w-[15px] shrink-0 text-[var(--color-brand-500)]"
                  strokeWidth={2.2}
                  delay={i * 110}
                  duration={340}
                />
                <div>
                  <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--color-ink-900)]">
                    {fact.title}
                  </h3>
                  <p className="mt-1 text-[14px] leading-[1.6] text-[var(--color-ink-500)]">{fact.body}</p>
                </div>
              </Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
