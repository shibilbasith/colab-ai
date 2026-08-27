import { worldToScreen } from '../lib/math'
import { useStore } from '../state/store'
import type { Tool } from '../types'

const TOOL_HINT: Partial<Record<Tool, string>> = {
  draw: 'drawing',
  sticky: 'adding a note',
  text: 'typing',
  comment: 'commenting',
  arrow: 'connecting',
}

/**
 * Live collaborator cursors. Real peers arrive over BroadcastChannel from other
 * tabs; demo peers are scripted so a single tab still feels inhabited.
 */
export function Cursors() {
  const peers = useStore((s) => s.peers)
  const camera = useStore((s) => s.camera)

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {Object.values(peers).map((peer) => {
        if (!peer.cursor) return null
        const p = worldToScreen(peer.cursor, camera)
        if (p.x < -80 || p.y < -80) return null
        const hint = TOOL_HINT[peer.tool]

        return (
          <div
            key={peer.id}
            className="absolute top-0 left-0 will-change-transform"
            style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
          >
            <svg width="18" height="22" viewBox="0 0 18 22" className="cursor-pop drop-shadow-sm">
              <path
                d="M1.5 1.2 L15.4 11.1 L9.2 12.1 L12.1 18.6 L9.4 19.8 L6.5 13.2 L1.5 17.2 Z"
                fill={peer.color}
                stroke="#fff"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
            </svg>
            <div
              className="mt-0.5 ml-3 flex w-max items-center gap-1 rounded-full px-2 py-[3px] text-[10.5px] font-semibold text-white shadow-sm"
              style={{ background: peer.color }}
            >
              {peer.name}
              {hint && <span className="font-normal opacity-80">· {hint}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
