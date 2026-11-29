import { useId } from 'react'
import { PAPER_SURFACES } from '../engine/palette'
import type { BuiltinBackground, DrawCamera, DrawTheme } from '../types'

export interface PaperBackgroundProps {
  readonly kind: BuiltinBackground
  readonly camera: DrawCamera
  readonly theme: DrawTheme
  readonly spacing?: number
}

/**
 * Crisp world-space SVG paper template (`blank`, `dot`, `grid`, `lined`, `isometric`)
 * that scales and pans smoothly with `camera` while keeping hairline precision.
 */
export function PaperBackground({
  kind,
  camera,
  theme,
  spacing = 24,
}: PaperBackgroundProps) {
  const uid = useId().replace(/:/g, '')
  const surface = PAPER_SURFACES[theme]

  if (kind === 'blank') {
    return (
      <div
        className="sx-draw-bg"
        style={{ backgroundColor: surface.bg }}
        aria-hidden="true"
      />
    )
  }

  // Adapt density smoothly when zoomed far out so patterns never turn muddy
  const densityMult = camera.zoom < 0.45 ? 2 : 1
  const cell = spacing * densityMult * camera.zoom
  const majorCell = cell * 5
  const ox = camera.x
  const oy = camera.y

  const patternId = `sx-paper-${uid}`
  const minorId = `sx-paper-minor-${uid}`

  return (
    <div
      className="sx-draw-bg"
      style={{ backgroundColor: surface.bg }}
      aria-hidden="true"
    >
      <svg className="sx-draw-bg-svg" width="100%" height="100%">
        <defs>
          {kind === 'dot' && (
            <pattern
              id={patternId}
              width={cell}
              height={cell}
              x={ox}
              y={oy}
              patternUnits="userSpaceOnUse"
            >
              <circle
                cx={cell * 0.5}
                cy={cell * 0.5}
                r={Math.max(0.9, Math.min(1.8, 1.15 * Math.sqrt(camera.zoom)))}
                fill={surface.pattern}
              />
            </pattern>
          )}

          {kind === 'grid' && (
            <>
              <pattern
                id={minorId}
                width={cell}
                height={cell}
                x={ox}
                y={oy}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M ${cell} 0 L 0 0 0 ${cell}`}
                  fill="none"
                  stroke={surface.pattern}
                  strokeWidth={0.75}
                />
              </pattern>
              <pattern
                id={patternId}
                width={majorCell}
                height={majorCell}
                x={ox}
                y={oy}
                patternUnits="userSpaceOnUse"
              >
                <rect width={majorCell} height={majorCell} fill={`url(#${minorId})`} />
                <path
                  d={`M ${majorCell} 0 L 0 0 0 ${majorCell}`}
                  fill="none"
                  stroke={surface.patternMajor}
                  strokeWidth={1}
                />
              </pattern>
            </>
          )}

          {kind === 'lined' && (
            <pattern
              id={patternId}
              width={cell}
              height={cell}
              x={ox}
              y={oy}
              patternUnits="userSpaceOnUse"
            >
              <line
                x1={0}
                y1={cell}
                x2={cell}
                y2={cell}
                stroke={surface.pattern}
                strokeWidth={0.9}
              />
            </pattern>
          )}

          {kind === 'isometric' && (() => {
            const isoH = cell * Math.sqrt(3)
            return (
              <pattern
                id={patternId}
                width={cell}
                height={isoH}
                x={ox}
                y={oy}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M 0 0 L ${cell} ${isoH} M ${cell} 0 L 0 ${isoH} M 0 ${isoH * 0.5} L ${cell} ${isoH * 0.5}`}
                  fill="none"
                  stroke={surface.pattern}
                  strokeWidth={0.75}
                />
              </pattern>
            )
          })()}
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  )
}
