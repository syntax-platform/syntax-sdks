import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  useSplitPane,
  type SplitOrientation,
  type SplitOrientationMode,
  type UseSplitPaneOptions,
  type UseSplitPaneResult,
} from '../hooks/useSplitPane'
import type { DrawTheme } from '../types'

export interface SplitPaneLabels {
  readonly resize: string
  readonly resetHint: string
  readonly close: string
  readonly fullscreen: string
  readonly exitFullscreen: string
}

const DEFAULT_LABELS: SplitPaneLabels = {
  resize: 'Resize panes',
  resetHint: 'Drag to resize · Double-click to reset',
  close: 'Close',
  fullscreen: 'Full screen',
  exitFullscreen: 'Restore split',
}

export interface SplitPaneProps extends UseSplitPaneOptions {
  /** Primary pane content (collapsed when secondary is fullscreen). */
  readonly primary: ReactNode
  /** Secondary pane content (hidden when `open` is false). */
  readonly secondary: ReactNode
  /** Optional externally owned `useSplitPane()` controller. */
  readonly state?: UseSplitPaneResult
  /** `'vertical'` (side-by-side), `'horizontal'` (stacked), or `'auto'` (portrait/landscape). */
  readonly orientation?: SplitOrientationMode
  /** Width threshold below which `'auto'` switches to `'horizontal'` (default 680). */
  readonly autoStackWidth?: number
  readonly theme?: DrawTheme
  readonly labels?: Partial<SplitPaneLabels>
  readonly className?: string
  readonly style?: CSSProperties
}

/**
 * Generic, accessible split workspace with pointer capture, keyboard arrow
 * resizing, rubber-band tension snap to close/fullscreen, pane flipping,
 * auto portrait/landscape orientation, and customizable labels.
 */
export function SplitPane({
  primary,
  secondary,
  state: externalState,
  orientation = 'auto',
  autoStackWidth = 680,
  theme = 'light',
  labels: customLabels,
  className,
  style,
  ...hookOptions
}: SplitPaneProps) {
  const internalState = useSplitPane(hookOptions)
  const split = externalState ?? internalState

  const labels: SplitPaneLabels = {
    ...DEFAULT_LABELS,
    ...customLabels,
  }

  const rootRef = useRef<HTMLDivElement | null>(null)
  const [resolvedOrientation, setResolvedOrientation] =
    useState<SplitOrientation>(
      orientation === 'auto' ? 'vertical' : orientation,
    )

  useEffect(() => {
    if (orientation !== 'auto') {
      setResolvedOrientation(orientation)
      return
    }
    const el = rootRef.current
    if (!el) return

    const evaluate = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 && rect.height <= 0) return
      const next: SplitOrientation =
        rect.width < autoStackWidth || rect.height > rect.width * 1.15
          ? 'horizontal'
          : 'vertical'
      setResolvedOrientation((prev) => (prev === next ? prev : next))
    }

    evaluate()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(evaluate)
    ro.observe(el)
    return () => ro.disconnect()
  }, [orientation, autoStackWidth])

  // Splitter pointer tracking
  const [isHovered, setIsHovered] = useState(false)
  const draggingRef = useRef(false)
  const pointerIdRef = useRef<number | null>(null)
  const downPosRef = useRef(0)
  const movedRef = useRef(false)
  const endDragRef = useRef(split.endDrag)
  endDragRef.current = split.endDrag

  useEffect(() => {
    return () => {
      if (draggingRef.current) {
        draggingRef.current = false
        pointerIdRef.current = null
        endDragRef.current()
      }
    }
  }, [])

  const isVertical = resolvedOrientation === 'vertical'
  const showFullscreenCue =
    split.isFullscreen && (isHovered || split.isDragging)
  const showTensionCue = !split.isFullscreen && split.tension !== 'none'

  const primaryPercent = `${(split.ratio * 100).toFixed(2)}%`
  const secondaryPercent = `${((1 - split.ratio) * 100).toFixed(2)}%`

  const applyClientPos = (clientPos: number) => {
    const el = rootRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const start = isVertical ? rect.left : rect.top
    const total = isVertical ? rect.width : rect.height
    split.updateDragPosition(clientPos, start, total)
  }

  return (
    <div
      ref={rootRef}
      className={className ? `sx-split ${className}` : 'sx-split'}
      data-theme={theme}
      data-orientation={resolvedOrientation}
      data-flipped={split.flipped || undefined}
      data-dragging={split.isDragging || undefined}
      data-fullscreen={split.isFullscreen || undefined}
      style={style}
    >
      {!split.isFullscreen && (
        <div
          className="sx-split-pane sx-split-primary"
          style={
            split.isOpen
              ? { flexBasis: primaryPercent }
              : { flexBasis: '100%' }
          }
        >
          {primary}
        </div>
      )}

      {split.isOpen && (
        <div
          role="separator"
          aria-orientation={resolvedOrientation}
          aria-label={
            split.isFullscreen ? labels.exitFullscreen : labels.resize
          }
          aria-valuenow={Math.round(split.ratio * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          tabIndex={0}
          className="sx-split-handle"
          data-orientation={resolvedOrientation}
          data-flipped={split.flipped || undefined}
          data-fullscreen={split.isFullscreen || undefined}
          data-tension={split.tension !== 'none' ? split.tension : undefined}
          style={
            {
              '--sx-split-tension': split.tensionAmount.toFixed(3),
            } as CSSProperties
          }
          title={split.isFullscreen ? labels.exitFullscreen : labels.resetHint}
          onDoubleClick={() => {
            if (split.isFullscreen) {
              split.setFullscreen(false)
            } else {
              split.resetRatio()
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              if (split.isFullscreen) split.setFullscreen(false)
              else split.resetRatio()
              return
            }

            const isDec = isVertical
              ? e.key === 'ArrowLeft'
              : e.key === 'ArrowUp'
            const isInc = isVertical
              ? e.key === 'ArrowRight'
              : e.key === 'ArrowDown'
            if (!isDec && !isInc) return

            e.preventDefault()
            if (split.isFullscreen) {
              split.setFullscreen(false)
              return
            }
            const delta = (isInc ? 0.04 : -0.04) * (split.flipped ? -1 : 1)
            split.setRatio(split.ratio + delta)
          }}
          onPointerEnter={() => setIsHovered(true)}
          onPointerLeave={() => setIsHovered(false)}
          onPointerDown={(e) => {
            if (e.button !== 0 || draggingRef.current) return
            e.preventDefault()
            draggingRef.current = true
            pointerIdRef.current = e.pointerId
            movedRef.current = false
            downPosRef.current = isVertical ? e.clientX : e.clientY
            split.beginDrag()
            try {
              e.currentTarget.setPointerCapture(e.pointerId)
            } catch {
              // Ignore
            }
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current || pointerIdRef.current !== e.pointerId) {
              return
            }
            const pos = isVertical ? e.clientX : e.clientY
            if (Math.abs(pos - downPosRef.current) > 4) {
              movedRef.current = true
            }
            applyClientPos(pos)
          }}
          onPointerUp={(e) => {
            if (!draggingRef.current || pointerIdRef.current !== e.pointerId) {
              return
            }
            draggingRef.current = false
            pointerIdRef.current = null
            const wasClick = !movedRef.current
            split.endDrag()
            try {
              e.currentTarget.releasePointerCapture(e.pointerId)
            } catch {
              // Ignore
            }
            if (split.isFullscreen && wasClick) {
              split.setFullscreen(false)
            }
          }}
          onPointerCancel={(e) => {
            if (!draggingRef.current || pointerIdRef.current !== e.pointerId) {
              return
            }
            draggingRef.current = false
            pointerIdRef.current = null
            split.endDrag()
          }}
        >
          <span className="sx-split-bar" aria-hidden="true" />

          {showFullscreenCue && (
            <span
              className="sx-split-cue sx-split-cue-restore"
              aria-hidden="true"
            >
              {labels.exitFullscreen}
            </span>
          )}

          {showTensionCue && (
            <span
              className={`sx-split-cue sx-split-cue-${split.tension}`}
              aria-hidden="true"
            >
              {split.tension === 'close' ? labels.close : labels.fullscreen}
            </span>
          )}
        </div>
      )}

      {split.isOpen && (
        <div
          className="sx-split-pane sx-split-secondary"
          style={
            split.isFullscreen
              ? { flexBasis: '100%' }
              : { flexBasis: secondaryPercent }
          }
        >
          {secondary}
        </div>
      )}
    </div>
  )
}
