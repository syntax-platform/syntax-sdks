import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import type { GeoScene } from '../../types'
import {
  computeGroupOpacity,
  fmtCoord,
  type DraggablePointSpec,
  type GhostPreview,
  type Viewport,
} from '../math'
import { computeNucleusUnion, computeOuterMembraneUnion } from '../telophase'
import {
  CHEVRON_LEFT,
  CHEVRON_RIGHT,
  HANDLE_METRICS,
  resolveColor,
} from '../tokens'
import type { VisualHandleState } from '../useHandlePhysics'

function isDirectionalHandle(pt: DraggablePointSpec): boolean {
  return (
    pt.direction === 'horizontal' ||
    pt.direction === 'vertical' ||
    pt.direction === 'line'
  )
}

function getPillRotateDeg(pt: DraggablePointSpec): number {
  if (pt.direction === 'vertical') return 90
  if (pt.direction === 'line') return -(pt.lineAngleDeg ?? 0)
  return 0
}

/**
 * Static points, ghost preview points, and interactive drag handles with
 * telophase / nucleus merge & separation geometry and full keyboard a11y.
 */
export function HandlesLayer({
  scene,
  vp,
  mode,
  draggables,
  visualHandles,
  pressedId,
  shadowId,
  activeGroup,
  isDragging,
  mergeNearbyHandles,
  ghost,
  onHandlePointerDown,
  onHandleKeyDown,
}: {
  scene: GeoScene
  vp: Viewport
  mode: 'interactive' | 'display'
  draggables?: readonly DraggablePointSpec[]
  visualHandles: Record<string, VisualHandleState>
  pressedId: string | null
  shadowId: string
  activeGroup: string | null
  isDragging: boolean
  mergeNearbyHandles: boolean
  ghost?: GhostPreview | null
  onHandlePointerDown: (
    e: ReactPointerEvent<SVGGElement>,
    pt: DraggablePointSpec,
  ) => void
  onHandleKeyDown?: (
    e: ReactKeyboardEvent<SVGGElement>,
    pt: DraggablePointSpec,
  ) => void
}) {
  const m = vp.scale < 22 ? HANDLE_METRICS.compact : HANDLE_METRICS.regular
  const draggableIds = new Set((draggables ?? []).map(d => d.id))
  const list = draggables ?? []

  const resolved = list.map(pt => {
    const isDir = isDirectionalHandle(pt)
    const vis = visualHandles[pt.id]
    const x = vis ? vis.x : vp.toPxX(pt.x)
    const y = vis ? vis.y : vp.toPxY(pt.y)
    const dotR = vis ? vis.dotR : isDir ? 4 : m.dotRadius
    const col = resolveColor(pt.color, 'blue')
    return { pt, isDir, x, y, dotR, col }
  })

  const freeItems = resolved.filter(item => !item.isDir)
  const outerUnions: Array<{
    i: number
    j: number
    path: string
    mergeT: number
    midX: number
    midY: number
  }> = []
  const outerMergedIds = new Set<string>()
  const shadowAttenuation = new Map<string, number>()

  for (let i = 0; i < freeItems.length; i++) {
    for (let j = i + 1; j < freeItems.length; j++) {
      if (!mergeNearbyHandles) continue
      const a = freeItems[i]!
      const b = freeItems[j]!
      const union = computeOuterMembraneUnion(a.x, a.y, b.x, b.y, m.discRadius)
      if (union) {
        outerUnions.push({ i, j, ...union })
        outerMergedIds.add(a.pt.id)
        outerMergedIds.add(b.pt.id)
        shadowAttenuation.set(
          a.pt.id,
          Math.max(shadowAttenuation.get(a.pt.id) ?? 0, union.mergeT),
        )
        shadowAttenuation.set(
          b.pt.id,
          Math.max(shadowAttenuation.get(b.pt.id) ?? 0, union.mergeT),
        )
      }
    }
  }

  const nucleusUnions: Array<{
    idA: string
    idB: string
    path: string
    col: string
    mergeT: number
    midX: number
    midY: number
    coincidentResting: boolean
  }> = []
  const nucleusMergedIds = new Set<string>()

  for (let i = 0; i < freeItems.length; i++) {
    for (let j = i + 1; j < freeItems.length; j++) {
      if (!mergeNearbyHandles) continue
      const a = freeItems[i]!
      const b = freeItems[j]!
      if (a.col !== b.col) continue
      const union = computeNucleusUnion(a.x, a.y, a.dotR, b.x, b.y, b.dotR)
      if (union) {
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        const eitherPressed = pressedId === a.pt.id || pressedId === b.pt.id
        nucleusUnions.push({
          idA: a.pt.id,
          idB: b.pt.id,
          path: union.path,
          col: a.col,
          mergeT: union.mergeT,
          midX: union.midX,
          midY: union.midY,
          coincidentResting: !eitherPressed && d < 1.8,
        })
        nucleusMergedIds.add(a.pt.id)
        nucleusMergedIds.add(b.pt.id)
      }
    }
  }

  // Draw pressed handle last so its hit target and nucleus sit cleanly on top
  const orderedResolved = [...resolved].sort((a, b) => {
    if (a.pt.id === pressedId) return 1
    if (b.pt.id === pressedId) return -1
    return 0
  })

  const xMinBound = Math.ceil(vp.bounds.xMin * 2) / 2
  const xMaxBound = Math.floor(vp.bounds.xMax * 2) / 2
  const yMinBound = Math.ceil(vp.bounds.yMin * 2) / 2
  const yMaxBound = Math.floor(vp.bounds.yMax * 2) / 2

  return (
    <>
      {/* Static Points Layer */}
      <g data-layer="static-points" pointerEvents="none">
        {(scene.points ?? []).map(pt => {
          if (draggableIds.has(pt.id)) return null
          const x = vp.toPxX(pt.x)
          const y = vp.toPxY(pt.y)
          const col = resolveColor(pt.dim ? 'muted' : pt.color, 'blue')
          const opacity = computeGroupOpacity(
            pt.dim,
            pt.group,
            activeGroup,
            isDragging,
          )
          const r = pt.emphasis ? 5.2 : pt.dim ? 3.5 : 4.4

          return (
            <g
              key={`pt-${pt.id}`}
              opacity={opacity}
              className="sx-math-anim-opacity"
            >
              {pt.emphasis && !pt.dim && (
                <circle cx={x} cy={y} r={r + 4.5} fill={col} opacity={0.14} />
              )}
              <circle
                cx={x}
                cy={y}
                r={r}
                fill={col}
                stroke="var(--sx-math-point-halo, var(--sx-math-surface))"
                strokeWidth={1.75}
              />
            </g>
          )
        })}

        {/* Ghost preview points */}
        {ghost && ghost.kind === 'point' && (
          <g>
            <circle
              cx={vp.toPxX(ghost.x)}
              cy={vp.toPxY(ghost.y)}
              r={10}
              className="sx-math-ghost-aura"
            />
            <circle
              cx={vp.toPxX(ghost.x)}
              cy={vp.toPxY(ghost.y)}
              r={4.8}
              className="sx-math-ghost-dot"
            />
          </g>
        )}
      </g>

      {/* Interactive Handles Layer */}
      {mode === 'interactive' && resolved.length > 0 && (
        <g data-layer="handles">
          {/* 1. Soft radial shadows */}
          <g pointerEvents="none">
            {resolved.map(item => {
              const atten = shadowAttenuation.get(item.pt.id) ?? 0
              const op = 1 - 0.55 * atten
              return (
                <circle
                  key={`sh-${item.pt.id}`}
                  cx={item.x}
                  cy={item.y + 0.75}
                  r={m.shadowRadius}
                  fill={`url(#${shadowId})`}
                  opacity={op}
                />
              )
            })}
            {outerUnions.map((u, idx) => (
              <circle
                key={`sh-u-${idx}`}
                cx={u.midX}
                cy={u.midY + 0.75}
                r={m.shadowRadius * (1 + 0.06 * u.mergeT)}
                fill={`url(#${shadowId})`}
                opacity={0.9 * u.mergeT}
              />
            ))}
          </g>

          {/* 2. Unified Outer Cell Membrane */}
          <g className="sx-math-drag-disc-group" pointerEvents="none">
            {outerUnions.map((u, idx) => (
              <path
                key={`mem-u-${idx}`}
                d={u.path}
                className="sx-math-drag-disc-shape"
              />
            ))}
          </g>
          <g pointerEvents="none">
            {freeItems.map(item => {
              if (outerMergedIds.has(item.pt.id)) return null
              return (
                <circle
                  key={`mem-${item.pt.id}`}
                  cx={item.x}
                  cy={item.y}
                  r={m.discRadius}
                  className="sx-math-drag-disc"
                />
              )
            })}
          </g>
          <g className="sx-math-drag-disc-group" pointerEvents="none">
            {resolved
              .filter(item => item.isDir)
              .map(item => {
                const pillRotateDeg = getPillRotateDeg(item.pt)
                return (
                  <g
                    key={`pill-${item.pt.id}`}
                    transform={`translate(${item.x} ${item.y}) rotate(${pillRotateDeg})`}
                  >
                    <rect
                      x={-m.pillWidth / 2}
                      y={-m.pillHeight / 2}
                      width={m.pillWidth}
                      height={m.pillHeight}
                      rx={m.pillRx}
                      className="sx-math-drag-disc-shape"
                    />
                  </g>
                )
              })}
          </g>

          {/* Directional chevrons above membrane */}
          <g pointerEvents="none">
            {resolved
              .filter(item => item.isDir)
              .map(item => {
                const pillRotateDeg = getPillRotateDeg(item.pt)
                return (
                  <g
                    key={`chev-${item.pt.id}`}
                    transform={`translate(${item.x} ${item.y}) rotate(${pillRotateDeg})`}
                  >
                    <path
                      d={CHEVRON_LEFT}
                      fill="none"
                      stroke={item.col}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={CHEVRON_RIGHT}
                      fill="none"
                      stroke={item.col}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )
              })}
          </g>

          {/* 3. Inner Nuclei (telophase fusion & division) */}
          <g pointerEvents="none">
            {nucleusUnions.map((nu, idx) => (
              <g key={`nuc-u-${idx}`}>
                {nu.coincidentResting ? (
                  <>
                    <circle cx={nu.midX - 4.4} cy={nu.midY} r={4} fill={nu.col} />
                    <circle cx={nu.midX + 4.4} cy={nu.midY} r={4} fill={nu.col} />
                  </>
                ) : (
                  <path d={nu.path} fill={nu.col} />
                )}
              </g>
            ))}
            {orderedResolved.map(item => {
              if (!item.isDir && nucleusMergedIds.has(item.pt.id)) return null
              return (
                <circle
                  key={`nuc-${item.pt.id}`}
                  cx={item.x}
                  cy={item.y}
                  r={item.dotR}
                  fill={item.col}
                />
              )
            })}
          </g>

          {/* 4. Interactive Hit Targets + Accessible Focus Rings */}
          {orderedResolved.map(item => {
            const isPressed = pressedId === item.pt.id
            const isOtherDragging = pressedId !== null && !isPressed
            const name = item.pt.label ?? item.pt.id
            const coordText = fmtCoord(item.pt.x, item.pt.y)
            const is1DSlider =
              item.pt.direction === 'horizontal' ||
              item.pt.direction === 'vertical'
            const pillRotateDeg = getPillRotateDeg(item.pt)

            const ariaProps = is1DSlider
              ? {
                  role: 'slider' as const,
                  'aria-orientation': item.pt.direction as
                    | 'horizontal'
                    | 'vertical',
                  'aria-valuemin':
                    item.pt.direction === 'horizontal' ? xMinBound : yMinBound,
                  'aria-valuemax':
                    item.pt.direction === 'horizontal' ? xMaxBound : yMaxBound,
                  'aria-valuenow':
                    item.pt.direction === 'horizontal' ? item.pt.x : item.pt.y,
                  'aria-valuetext': coordText,
                  'aria-label': `Point ${name} at ${coordText}. Use arrow keys to move, Shift plus arrow keys for larger steps.`,
                }
              : {
                  role: 'application' as const,
                  'aria-roledescription': 'draggable coordinate point',
                  'aria-label': `Point ${name} at ${coordText}. Use arrow keys to move, Shift plus arrow keys for larger steps.`,
                }

            return (
              <g
                key={`drag-${item.pt.id}`}
                data-scene-graph-name={`point-${item.pt.id}`}
                data-point-x={item.pt.x}
                data-point-y={item.pt.y}
                className="sx-math-drag-handle"
                tabIndex={0}
                {...ariaProps}
                style={{
                  cursor: isPressed
                    ? 'grabbing'
                    : isOtherDragging
                      ? 'default'
                      : 'grab',
                }}
                onPointerDown={e => onHandlePointerDown(e, item.pt)}
                onKeyDown={e => onHandleKeyDown?.(e, item.pt)}
              >
                {/* High-contrast :focus-visible ring */}
                {item.isDir ? (
                  <g
                    transform={`translate(${item.x} ${item.y}) rotate(${pillRotateDeg})`}
                    pointerEvents="none"
                  >
                    <rect
                      x={-m.pillWidth / 2 - 3}
                      y={-m.pillHeight / 2 - 3}
                      width={m.pillWidth + 6}
                      height={m.pillHeight + 6}
                      rx={m.pillRx + 3}
                      className="sx-math-focus-ring"
                    />
                  </g>
                ) : (
                  <circle
                    cx={item.x}
                    cy={item.y}
                    r={m.discRadius + 3}
                    className="sx-math-focus-ring"
                    pointerEvents="none"
                  />
                )}
                <circle
                  cx={item.x}
                  cy={item.y}
                  r={m.hitRadius}
                  fill="transparent"
                />
              </g>
            )
          })}
        </g>
      )}
    </>
  )
}
