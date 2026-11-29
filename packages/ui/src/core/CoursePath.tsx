import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

export type CoursePathNodeStatus = 'locked' | 'ready' | 'active' | 'in-progress' | 'completed'
export type CoursePathNodeVariant = 'main' | 'branch' | 'milestone'

export interface CoursePathNode {
  id: string
  title: string
  shortTitle?: string
  subtitle?: string
  eyebrow?: string
  status: CoursePathNodeStatus
  variant?: CoursePathNodeVariant
  /** Optional custom icon rendered centered on the medallion cap (24x24 viewBox recommended). */
  icon?: ReactNode
  badge?: string
  disabled?: boolean
}

export interface PathMedallionProps {
  status: CoursePathNodeStatus
  variant?: CoursePathNodeVariant
  selected?: boolean
  compact?: boolean
  icon?: ReactNode
  className?: string
}

export interface CoursePathProps {
  nodes: readonly CoursePathNode[]
  selectedId?: string | null
  /** Flip the horizontal S-curve winding direction (e.g., alternate per level). */
  flipCurve?: boolean
  onSelect?: (nodeId: string) => void
  onActivate?: (nodeId: string) => void
  ariaLabel?: string
  className?: string
}

const STATUS_LABELS: Record<CoursePathNodeStatus, string> = {
  completed: 'Completed',
  'in-progress': 'In progress',
  active: 'Up next',
  ready: 'Available',
  locked: 'Locked',
}

function DefaultMedallionSvg({
  status,
  variant,
}: {
  status: CoursePathNodeStatus
  variant: CoursePathNodeVariant
}) {
  if (variant === 'milestone') {
    return (
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 39 32 H 57 V 41 C 57 46 53 49.5 48 49.5 C 43 49.5 39 46 39 41 Z" />
        <path d="M 39 34 H 34.5 C 34.5 39 36.2 41.5 39 41.5" />
        <path d="M 57 34 H 61.5 C 61.5 39 59.8 41.5 57 41.5" />
        <path d="M 48 49.5 V 54.5 M 42 54.5 H 54" />
      </g>
    )
  }
  if (status === 'completed') {
    return (
      <path
        d="M 35 43 L 44 52 L 62 33"
        fill="none"
        stroke="currentColor"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )
  }
  if (variant === 'branch') {
    return (
      <g fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 35 49 L 44 40 L 51 46 L 61 35" />
        <path d="M 54 35 H 61 V 42" />
      </g>
    )
  }
  if (status === 'locked') {
    return (
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <rect x="38" y="41" width="20" height="14" rx="3" />
        <path d="M 42 41 V 36 A 6 6 0 0 1 54 36 V 41" />
      </g>
    )
  }
  return (
    <path
      d="M 48 29 L 52.3 37.8 L 62 39.2 L 55 46 L 56.6 55.6 L 48 51.1 L 39.4 55.6 L 41 46 L 34 39.2 L 43.7 37.8 Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinejoin="round"
    />
  )
}

export function PathMedallion({
  status,
  variant = 'main',
  selected = false,
  compact = false,
  icon,
  className = '',
}: PathMedallionProps) {
  const w = compact ? 78 : 88
  const h = compact ? 70 : 80
  const showHalo = selected || status === 'active'

  return (
    <span
      className={[
        'sx-ui-medallion',
        `is-${status}`,
        `is-var-${variant}`,
        selected ? 'is-selected' : '',
        compact ? 'is-compact' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      data-syntax-ui="path-medallion"
    >
      <svg
        width={w}
        height={h}
        viewBox="0 0 96 86"
        fill="none"
        shapeRendering="geometricPrecision"
        aria-hidden="true"
      >
        <ellipse cx="48" cy="73" rx="28" ry="6" fill="var(--sx-med-shadow)" />

        {showHalo && (
          <ellipse
            className="sx-ui-med-halo"
            cx="48"
            cy="46"
            rx="43.5"
            ry="34.5"
            fill="none"
            strokeWidth="3.2"
          />
        )}

        <path
          d="M 12 42 L 12 51 A 36 28 0 0 0 84 51 L 84 42 Z"
          fill="var(--sx-med-base)"
        />
        <ellipse cx="48" cy="51" rx="36" ry="28" fill="var(--sx-med-base)" />

        <g className="sx-ui-med-cap">
          <ellipse
            cx="48"
            cy="42"
            rx="36"
            ry="28"
            fill="var(--sx-med-face)"
            stroke="var(--sx-med-rim)"
            strokeWidth="2.2"
          />
          <path
            d="M 21 34 A 31 23 0 0 1 75 34"
            fill="none"
            stroke="var(--sx-med-sheen)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {!icon && (
            <g className="sx-ui-med-glyph">
              <DefaultMedallionSvg status={status} variant={variant} />
            </g>
          )}
        </g>
      </svg>

      {icon && (
        <span className="sx-ui-med-custom-icon" aria-hidden="true">
          {icon}
        </span>
      )}
    </span>
  )
}

function cubicCurve(x1: number, y1: number, x2: number, y2: number): string {
  const midY = (y1 + y2) * 0.5
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

const WINDING_PATTERN = [0, 1, 0, -1]

export function CoursePath({
  nodes,
  selectedId = null,
  flipCurve = false,
  onSelect,
  onActivate,
  ariaLabel = 'Course learning path',
  className = '',
}: CoursePathProps) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [stageWidth, setStageWidth] = useState(420)

  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const w = el.getBoundingClientRect().width
      if (w > 0) setStageWidth(w)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const layout = useMemo(() => {
    const W = 420
    const center = W / 2
    const flip = flipCurve ? -1 : 1
    // Smoothly scale horizontal S-curve amplitude on narrow viewports so medallions & captions never clip
    const widthRatio = Math.max(0.38, Math.min(1, (stageWidth - 160) / (420 - 160)))
    const amplitude = Math.round(58 * widthRatio)

    const placed: {
      node: CoursePathNode
      variant: CoursePathNodeVariant
      x: number
      y: number
      compact: boolean
    }[] = []

    const curves: {
      id: string
      variant: 'main' | 'branch'
      d: string
      done: boolean
    }[] = []

    let seqIndex = 0
    let cursorY = 58

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!
      const variant: CoursePathNodeVariant = node.variant ?? 'main'
      const compact = variant === 'branch'

      const isSolo = nodes.length <= 1
      const xOffset =
        variant === 'milestone' || isSolo
          ? 0
          : WINDING_PATTERN[seqIndex % WINDING_PATTERN.length]! * amplitude * flip

      if (variant !== 'milestone') {
        seqIndex += 1
      }

      const x = center + xOffset
      const y = cursorY + (variant === 'milestone' ? 4 : 0)
      cursorY += variant === 'branch' ? 124 : variant === 'milestone' ? 116 : 132

      const prev = placed[placed.length - 1]
      if (prev) {
        const prevDone = prev.node.status === 'completed' || prev.node.status === 'in-progress'
        const curProgressed =
          node.status === 'completed' || node.status === 'in-progress' || node.status === 'active'
        const curveVariant =
          variant === 'branch' || prev.variant === 'branch' ? 'branch' : 'main'
        curves.push({
          id: `seg-${prev.node.id}-${node.id}`,
          variant: curveVariant,
          d: cubicCurve(prev.x, prev.y, x, y),
          done: prevDone && (variant === 'milestone' ? node.status === 'completed' : curProgressed),
        })
      }

      placed.push({ node, variant, x, y, compact })
    }

    return {
      width: W,
      height: Math.max(160, cursorY + 12),
      placed,
      curves,
    }
  }, [nodes, flipCurve, stageWidth])

  return (
    <nav
      ref={stageRef}
      aria-label={ariaLabel}
      className={['sx-ui-path-stage', className].filter(Boolean).join(' ')}
      style={{ height: layout.height }}
      data-syntax-ui="course-path"
      onKeyDown={e => {
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
        const buttons = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-path-node]:not(:disabled)'),
        )
        if (buttons.length === 0) return
        const activeIdx = buttons.indexOf(document.activeElement as HTMLButtonElement)
        if (activeIdx < 0) return
        e.preventDefault()
        let nextIdx = activeIdx
        if (e.key === 'Home') nextIdx = 0
        else if (e.key === 'End') nextIdx = buttons.length - 1
        else nextIdx = (activeIdx + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        const targetBtn = buttons[nextIdx]
        targetBtn?.focus()
        const id = targetBtn?.getAttribute('data-path-node')
        if (id) onSelect?.(id)
      }}
    >
      <svg
        className="sx-ui-path-svg"
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        preserveAspectRatio="none"
        fill="none"
        shapeRendering="geometricPrecision"
        aria-hidden="true"
      >
        {layout.curves.map(c => (
          <path
            key={c.id}
            d={c.d}
            vectorEffect="non-scaling-stroke"
            className={`sx-ui-path-curve is-${c.variant}${c.done ? ' is-done' : ''}`}
          />
        ))}
      </svg>

      {layout.placed.map(({ node, variant, x, y, compact }) => {
        const isSelected = selectedId === node.id
        const statusText = STATUS_LABELS[node.status]
        const accessibleLabel = `${node.title} — ${statusText}`

        return (
          <div
            key={node.id}
            className={`sx-ui-path-node-wrap is-var-${variant}${isSelected ? ' is-selected' : ''}`}
            style={{ left: `${(x / layout.width) * 100}%`, top: y }}
          >
            <button
              type="button"
              data-path-node={node.id}
              disabled={node.disabled}
              className={`sx-ui-path-node-btn${isSelected ? ' is-selected' : ''}${compact ? ' is-compact' : ''}`}
              aria-pressed={isSelected}
              aria-label={accessibleLabel}
              onClick={() => {
                if (isSelected && onActivate) {
                  onActivate(node.id)
                } else {
                  onSelect?.(node.id)
                  if (!onSelect) onActivate?.(node.id)
                }
              }}
              onDoubleClick={() => onActivate?.(node.id)}
            >
              <PathMedallion
                status={node.status}
                variant={variant}
                selected={isSelected}
                compact={compact}
                icon={node.icon}
              />
              {node.badge && <span className="sx-ui-path-node-badge">{node.badge}</span>}
            </button>

            <span
              className={`sx-ui-path-caption is-var-${variant}${node.status === 'locked' ? ' is-muted' : ''}`}
            >
              {node.shortTitle ?? node.title}
            </span>
          </div>
        )
      })}
    </nav>
  )
}
