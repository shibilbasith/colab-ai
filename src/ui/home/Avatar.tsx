/** A person as a circle: their picture when there is one, initials otherwise. */

import type { Person } from './types'

export function Avatar({
  person,
  size = 28,
  ring = true,
}: {
  person: Person
  size?: number
  ring?: boolean
}) {
  const style: React.CSSProperties = {
    width: size,
    height: size,
    fontSize: Math.round(size * 0.38),
    background: person.color,
    boxShadow: ring ? '0 0 0 2px var(--color-surface)' : undefined,
  }

  return (
    <span
      title={person.name}
      style={style}
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white select-none"
    >
      {person.avatarUrl ? (
        <img
          src={person.avatarUrl}
          alt=""
          style={{ width: size, height: size }}
          className="rounded-full object-cover"
        />
      ) : (
        person.initials
      )}
    </span>
  )
}

/** Overlapping avatars, capped with a +N chip. */
export function AvatarStack({ people, size = 26, max = 3 }: { people: Person[]; size?: number; max?: number }) {
  if (people.length === 0) return null
  const shown = people.slice(0, max)
  const rest = people.length - shown.length

  return (
    <span className="flex items-center" style={{ paddingLeft: 2 }}>
      {shown.map((person, i) => (
        <span key={person.userId ?? person.id ?? i} style={{ marginLeft: i === 0 ? 0 : -8 }}>
          <Avatar person={person} size={size} />
        </span>
      ))}
      {rest > 0 && (
        <span
          style={{
            width: size,
            height: size,
            fontSize: Math.round(size * 0.36),
            marginLeft: -8,
            boxShadow: '0 0 0 2px var(--color-surface)',
          }}
          className="tnum grid shrink-0 place-items-center rounded-full bg-[var(--color-shell)] font-semibold text-[var(--color-ink-500)]"
        >
          +{rest}
        </span>
      )}
    </span>
  )
}
