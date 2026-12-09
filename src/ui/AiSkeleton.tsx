import type { SkeletonTile } from '../ai/skeleton'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import { IconSparkle } from './Icons'

/**
 * Placeholder blocks where an AI answer is about to land. Drawn in world
 * space so they pan and zoom with the board; the label above them stays at
 * a readable size whatever the zoom.
 */
export function AiSkeletonLayer() {
  const skeleton = useTransient((s) => s.aiSkeleton)
  const camera = useStore((s) => s.camera)

  if (!skeleton) return null

  const sx = (skeleton.x - camera.x) * camera.zoom
  const sy = (skeleton.y - camera.y) * camera.zoom

  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div
        className="ai-skeleton-label"
        style={{ transform: `translate(${sx}px, ${sy - 30}px)` }}
      >
        <span className="ai-thinking grid h-4 w-4 place-items-center rounded-[5px] text-[var(--color-on-brand)]">
          <IconSparkle size={10} />
        </span>
        Building…
      </div>
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate(${sx}px, ${sy}px) scale(${camera.zoom})` }}
      >
        {skeleton.tiles.map((tile, i) => (
          <Tile key={i} tile={tile} index={i} />
        ))}
      </div>
    </div>
  )
}

function Tile({ tile, index }: { tile: SkeletonTile; index: number }) {
  return (
    <div
      className={`ai-skeleton-tile ai-skeleton-${tile.kind}`}
      style={{
        left: tile.x,
        top: tile.y,
        width: tile.w,
        height: tile.h,
        animationDelay: `${index * 70}ms`,
      }}
    >
      {tile.kind === 'text' && <Bar w="38%" h={18} />}

      {tile.kind === 'shape' && <Bar w="60%" h={12} />}

      {tile.kind === 'sticky' && (
        <>
          <Bar w="80%" />
          <Bar w="64%" />
          <Bar w="40%" />
        </>
      )}

      {tile.kind === 'card' && (
        <>
          <Bar w="45%" h={14} />
          <Bar w="70%" h={tile.h > 200 ? 24 : 20} />
          {tile.h > 200 && (
            <>
              <Bar w="90%" />
              <Bar w="82%" />
              <Bar w="60%" />
            </>
          )}
        </>
      )}

      {tile.kind === 'chart' && (
        <>
          <Bar w="40%" h={14} />
          <div className="ai-skeleton-plot">
            {[46, 62, 38, 74, 58, 88, 70].map((pct, i) => (
              <span key={i} className="ai-skeleton-shine" style={{ height: `${pct}%` }} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function Bar({ w, h = 10 }: { w: string; h?: number }) {
  return <span className="ai-skeleton-shine block shrink-0 rounded-full" style={{ width: w, height: h }} />
}
