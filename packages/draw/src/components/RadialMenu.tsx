import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import type { DrawTheme } from '../types'

export interface RadialMenuItem {
  readonly id: string
  readonly label: string
  readonly shortcut?: string
  readonly icon?: ReactNode
}

export interface RadialMenuState {
  readonly open: boolean
  readonly originX: number
  readonly originY: number
  readonly cursorX: number
  readonly cursorY: number
  readonly activeIndex: number | null
  readonly stickX: number
  readonly stickY: number
  readonly latched: boolean
  readonly openedAt: number
}

const CLOSED_STATE: RadialMenuState = {
  open: false,
  originX: 0,
  originY: 0,
  cursorX: 0,
  cursorY: 0,
  activeIndex: null,
  stickX: 0,
  stickY: 0,
  latched: false,
  openedAt: 0,
}

export const RADIAL_DEADZONE = 16
const RING_RADIUS = 44
const NODE_RADIUS = 70
const QUICK_CLICK_MS = 240

export const DEFAULT_RADIAL_ITEMS: readonly RadialMenuItem[] = [
  { id: 'pen', label: 'Pen', shortcut: 'P' },
  { id: 'highlighter', label: 'Highlight', shortcut: 'H' },
  { id: 'line', label: 'Line', shortcut: 'L' },
  { id: 'eraser', label: 'Eraser', shortcut: 'E' },
  { id: 'pan', label: 'Pan', shortcut: 'Space' },
  { id: 'undo', label: 'Undo', shortcut: 'Ctrl+Z' },
]

export function angleToRadialIndex(angleRad: number, count: number): number {
  if (count <= 0) return 0
  const step = 360 / count
  const deg = (angleRad * 180) / Math.PI
  // Item 0 sits at top (-90 deg)
  const shifted = (((deg + 90 + step * 0.5) % 360) + 360) % 360
  return Math.floor(shifted / step) % count
}

export function BuiltinToolIcon({ id }: { readonly id: string }) {
  switch (id) {
    case 'pen':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
          <path d="m15 5 4 4" />
        </svg>
      )
    case 'highlighter':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 11-6 6v3h9l3-3" />
          <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
        </svg>
      )
    case 'line':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
          <line x1="5" y1="19" x2="19" y2="5" />
          <circle cx="5" cy="19" r="1.7" fill="currentColor" stroke="none" />
          <circle cx="19" cy="5" r="1.7" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'eraser':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
          <path d="M22 21H7" />
          <path d="m5 11 9 9" />
        </svg>
      )
    case 'pan':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 11V6a2 2 0 0 0-4 0v4" />
          <path d="M14 10V4a2 2 0 0 0-4 0v6" />
          <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
          <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
        </svg>
      )
    case 'undo':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 7v6h6" />
          <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
        </svg>
      )
    case 'redo':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 7v6h-6" />
          <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
        </svg>
      )
    default:
      return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
        </svg>
      )
  }
}

export interface UseRadialMenuOptions {
  readonly items: readonly RadialMenuItem[]
  readonly onSelect: (id: string) => void
  readonly enabled?: boolean
}

/**
 * Controller hook for Procreate-style radial gestures:
 * - Press-drag-release (flick) selects the hovered sector immediately.
 * - Quick right-click (released inside deadzone) latches the menu open for click selection.
 */
export function useRadialMenu({
  items,
  onSelect,
  enabled = true,
}: UseRadialMenuOptions) {
  const [state, setState] = useState<RadialMenuState>(CLOSED_STATE)
  const stateRef = useRef<RadialMenuState>(CLOSED_STATE)
  stateRef.current = state

  const itemsRef = useRef(items)
  itemsRef.current = items
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  const close = useCallback(() => {
    setState(CLOSED_STATE)
  }, [])

  const select = useCallback((id: string) => {
    setState(CLOSED_STATE)
    onSelectRef.current(id)
  }, [])

  const openFromPointer = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!enabled) return
      e.preventDefault()
      e.stopPropagation()

      const margin = NODE_RADIUS + 34
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
      const vh = typeof window !== 'undefined' ? window.innerHeight : 768
      const ox = Math.max(margin, Math.min(vw - margin, e.clientX))
      const oy = Math.max(margin, Math.min(vh - margin, e.clientY))

      setState({
        open: true,
        originX: ox,
        originY: oy,
        cursorX: e.clientX,
        cursorY: e.clientY,
        activeIndex: null,
        stickX: 0,
        stickY: 0,
        latched: false,
        openedAt: Date.now(),
      })
    },
    [enabled],
  )

  useEffect(() => {
    if (!state.open) return

    const onPointerMove = (e: PointerEvent) => {
      const cur = stateRef.current
      if (!cur.open) return
      const dx = e.clientX - cur.originX
      const dy = e.clientY - cur.originY
      const dist = Math.hypot(dx, dy)
      const activeIndex =
        dist >= RADIAL_DEADZONE
          ? angleToRadialIndex(Math.atan2(dy, dx), itemsRef.current.length)
          : null

      setState((prev) =>
        prev.open
          ? {
              ...prev,
              cursorX: e.clientX,
              cursorY: e.clientY,
              stickX: dx,
              stickY: dy,
              activeIndex,
            }
          : prev,
      )
    }

    const onPointerUp = (e: PointerEvent) => {
      const cur = stateRef.current
      if (!cur.open || cur.latched) return
      if (e.button !== 2 && e.button !== 5) return

      const elapsed = Date.now() - cur.openedAt
      if (cur.activeIndex !== null) {
        const picked = itemsRef.current[cur.activeIndex]
        setState(CLOSED_STATE)
        if (picked) onSelectRef.current(picked.id)
        return
      }

      if (elapsed <= QUICK_CLICK_MS) {
        setState((prev) => (prev.open ? { ...prev, latched: true } : prev))
      } else {
        setState(CLOSED_STATE)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setState(CLOSED_STATE)
      }
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [state.open])

  return { state, openFromPointer, select, close }
}

export interface RadialMenuProps {
  readonly state: RadialMenuState
  readonly items?: readonly RadialMenuItem[]
  readonly activeToolId: string
  readonly theme?: DrawTheme
  readonly onSelect: (id: string) => void
  readonly onCancel: () => void
}

/**
 * Procreate-inspired radial tool menu with compact center ring, active arc,
 * slipping nucleus hub, and click-latched or flick-release tool buttons.
 */
export function RadialMenu({
  state,
  items = DEFAULT_RADIAL_ITEMS,
  activeToolId,
  theme = 'light',
  onSelect,
  onCancel,
}: RadialMenuProps) {
  if (!state.open || items.length === 0) return null

  const { originX, originY, cursorX, cursorY, activeIndex, stickX, stickY } =
    state
  const stepDeg = 360 / items.length
  const activeItem = activeIndex !== null ? items[activeIndex] : null

  let activeArcPath = ''
  if (activeIndex !== null) {
    const centerDeg = -90 + activeIndex * stepDeg
    const halfSpan = Math.min(26, stepDeg * 0.44)
    const startRad = ((centerDeg - halfSpan) * Math.PI) / 180
    const endRad = ((centerDeg + halfSpan) * Math.PI) / 180
    const ax1 = originX + Math.cos(startRad) * RING_RADIUS
    const ay1 = originY + Math.sin(startRad) * RING_RADIUS
    const ax2 = originX + Math.cos(endRad) * RING_RADIUS
    const ay2 = originY + Math.sin(endRad) * RING_RADIUS
    activeArcPath = `M ${ax1.toFixed(1)} ${ay1.toFixed(1)} A ${RING_RADIUS} ${RING_RADIUS} 0 0 1 ${ax2.toFixed(1)} ${ay2.toFixed(1)}`
  }

  const slipMag = Math.hypot(stickX, stickY)
  const slipFactor = slipMag > 8 ? 8 / slipMag : 1
  const nucX = originX + stickX * slipFactor
  const nucY = originY + stickY * slipFactor

  return (
    <div
      className="sx-draw-radial-backdrop"
      data-theme={theme}
      data-latched={state.latched || undefined}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (state.latched && e.button === 0 && e.target === e.currentTarget) {
          e.preventDefault()
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <svg className="sx-draw-radial-svg" aria-hidden="true">
        <circle
          className="sx-draw-radial-ring"
          cx={originX}
          cy={originY}
          r={RING_RADIUS}
        />

        {activeArcPath && (
          <path className="sx-draw-radial-arc" d={activeArcPath} />
        )}

        <g
          className="sx-draw-radial-hub"
          onPointerDown={(e) => {
            e.stopPropagation()
            if (state.latched) onCancel()
          }}
        >
          <circle
            className="sx-draw-radial-membrane"
            cx={originX}
            cy={originY}
            r={18}
          />
          <circle
            className="sx-draw-radial-nucleus"
            data-active={activeItem !== null || undefined}
            cx={nucX}
            cy={nucY}
            r={activeItem ? 6.8 : 5.4}
          />
        </g>

        <g className="sx-draw-radial-cursor">
          <circle
            cx={cursorX}
            cy={cursorY}
            r={6}
            className="sx-draw-radial-cursor-halo"
            data-active={activeItem !== null || undefined}
          />
          <circle
            cx={cursorX}
            cy={cursorY}
            r={3.2}
            className="sx-draw-radial-cursor-dot"
            data-active={activeItem !== null || undefined}
          />
        </g>
      </svg>

      {items.map((item, idx) => {
        const angleDeg = -90 + idx * stepDeg
        const rad = (angleDeg * Math.PI) / 180
        const nx = originX + Math.cos(rad) * NODE_RADIUS
        const ny = originY + Math.sin(rad) * NODE_RADIUS
        const isSelected = activeIndex === idx
        const isCurrent = item.id === activeToolId

        return (
          <button
            key={item.id}
            type="button"
            className="sx-draw-radial-node"
            data-selected={isSelected || undefined}
            data-current={isCurrent || undefined}
            title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
            style={
              {
                left: nx,
                top: ny,
                '--sx-node-delay': `${idx * 12}ms`,
              } as CSSProperties
            }
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.preventDefault()
              e.stopPropagation()
              onSelect(item.id)
            }}
            onClick={(e) => {
              if (e.detail === 0) {
                e.stopPropagation()
                onSelect(item.id)
              }
            }}
          >
            <span className="sx-draw-radial-icon">
              {item.icon ?? <BuiltinToolIcon id={item.id} />}
            </span>
            <span className="sx-draw-radial-label">{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
