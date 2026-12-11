import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import type { DrawEngine } from '../engine/DrawEngine'
import {
  boundsIntersect,
  getStrokeBounds,
  getViewportWorldBounds,
} from '../engine/geometry'
import { drawStrokeToContext } from '../engine/renderStroke'
import { resolveInkColor } from '../engine/palette'
import type {
  DrawBackground,
  DrawLayerContext,
  DrawStroke,
  DrawTheme,
} from '../types'
import { PaperBackground } from './PaperBackground'

export interface DrawCanvasProps {
  readonly engine: DrawEngine
  readonly theme?: DrawTheme
  readonly background?: DrawBackground
  readonly gridSpacing?: number
  readonly overlay?: (ctx: DrawLayerContext) => ReactNode
  readonly readOnly?: boolean
  readonly className?: string
  readonly style?: CSSProperties
  readonly onContextMenuTrigger?: (event: ReactPointerEvent<HTMLDivElement>) => void
}

function resizeHiDpiCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  dpr: number,
): void {
  const targetW = Math.max(1, Math.round(width * dpr))
  const targetH = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
}

/**
 * Pure dual-layer HiDPI drawing canvas:
 * - Committed layer renders persisted strokes using cached `Path2D` + AABB viewport culling.
 * - Active layer renders ONLY the live stroke & tool preview at 60–240Hz.
 * Supports pluggable `background` and `overlay` slots.
 */
export function DrawCanvas({
  engine,
  theme = 'light',
  background = 'dot',
  gridSpacing = 24,
  overlay,
  readOnly = false,
  className,
  style,
  onContextMenuTrigger,
}: DrawCanvasProps) {
  const state = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  )

  const containerRef = useRef<HTMLDivElement | null>(null)
  const committedRef = useRef<HTMLCanvasElement | null>(null)
  const activeRef = useRef<HTMLCanvasElement | null>(null)
  const pathCacheRef = useRef<WeakMap<DrawStroke, Path2D>>(new WeakMap())
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  })

  // Track responsive viewport size
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const update = () => {
      const rect = el.getBoundingClientRect()
      setSize((prev) =>
        prev.width === rect.width && prev.height === rect.height
          ? prev
          : { width: rect.width, height: rect.height },
      )
    }

    update()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Non-passive wheel listener for smooth zoom/pan
  useEffect(() => {
    const el = containerRef.current
    if (!el || readOnly) return

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      engine.handleWheel(e, el.getBoundingClientRect())
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [engine, readOnly])

  // Render committed layer (only re-runs on document, camera, theme, or viewport change)
  useEffect(() => {
    const canvas = committedRef.current
    if (!canvas || size.width <= 0 || size.height <= 0) return

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    resizeHiDpiCanvas(canvas, size.width, size.height, dpr)

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.width, size.height)

    const { camera, document: doc } = state
    if (doc.strokes.length === 0) return

    const viewBounds = getViewportWorldBounds(
      camera,
      size.width,
      size.height,
      32,
    )

    ctx.save()
    ctx.translate(camera.x, camera.y)
    ctx.scale(camera.zoom, camera.zoom)

    const cache = pathCacheRef.current
    for (let i = 0; i < doc.strokes.length; i++) {
      const stroke = doc.strokes[i]
      const sb = getStrokeBounds(stroke)
      if (sb && !boundsIntersect(sb, viewBounds)) continue
      drawStrokeToContext(ctx, stroke, theme, cache)
    }

    ctx.restore()
  }, [state.document, state.camera, theme, size.width, size.height])

  // Render active layer (live stroke + tool preview at 60–240Hz)
  useEffect(() => {
    const canvas = activeRef.current
    if (!canvas || size.width <= 0 || size.height <= 0) return

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    resizeHiDpiCanvas(canvas, size.width, size.height, dpr)

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.width, size.height)

    const { activeStroke, eraserCursor, camera } = state
    const activeTool = engine.getTool(state.effectiveToolId)
    if (!activeStroke && !eraserCursor && !activeTool?.renderPreview) return

    ctx.save()
    ctx.translate(camera.x, camera.y)
    ctx.scale(camera.zoom, camera.zoom)

    if (activeStroke) {
      drawStrokeToContext(ctx, activeStroke, theme)
    }
    activeTool?.renderPreview?.(ctx, state, theme)

    ctx.restore()
  }, [
    engine,
    state,
    state.activeStroke,
    state.eraserCursor,
    state.camera,
    state.effectiveToolId,
    theme,
    size.width,
    size.height,
  ])

  const layerCtx = useMemo<DrawLayerContext>(
    () => ({
      camera: state.camera,
      width: size.width,
      height: size.height,
      theme,
      worldToScreen: engine.worldToScreen,
      screenToWorld: engine.screenToWorld,
    }),
    [state.camera, size.width, size.height, theme, engine],
  )

  const activeTool = engine.getTool(state.effectiveToolId)
  const cursor = readOnly
    ? 'default'
    : state.effectiveToolId === 'pan' && state.isStroking
      ? 'grabbing'
      : activeTool?.cursor ?? 'crosshair'

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (readOnly) return

    // Secondary button (right-click) delegated to radial menu if configured
    if (e.button === 2 && onContextMenuTrigger) {
      onContextMenuTrigger(e)
      return
    }

    const el = containerRef.current
    if (!el) return

    const handled = engine.handlePointerDown(
      e.nativeEvent,
      el.getBoundingClientRect(),
    )
    if (handled) {
      e.preventDefault()
      el.focus({ preventScroll: true })
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // Ignore synthetic / detached pointer capture errors
      }
    }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (readOnly) return
    const el = containerRef.current
    if (!el) return
    engine.handlePointerMove(e.nativeEvent, el.getBoundingClientRect())
  }

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (readOnly) return
    const el = containerRef.current
    if (!el) return
    engine.handlePointerUp(e.nativeEvent, el.getBoundingClientRect())
    try {
      if (el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore
    }
  }

  const handlePointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    engine.handlePointerCancel(e.nativeEvent)
  }

  return (
    <div
      ref={containerRef}
      className={className ? `sx-draw-canvas ${className}` : 'sx-draw-canvas'}
      data-theme={theme}
      data-tool={state.effectiveToolId}
      data-stroking={state.isStroking || undefined}
      data-read-only={readOnly || undefined}
      tabIndex={readOnly ? undefined : 0}
      role={readOnly ? undefined : 'region'}
      aria-label={readOnly ? undefined : 'Drawing canvas'}
      style={{ cursor, ...style }}
      onContextMenu={(e) => {
        if (onContextMenuTrigger) {
          e.preventDefault()
        }
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
    >
      {typeof background === 'function' ? (
        <div className="sx-draw-bg">{background(layerCtx)}</div>
      ) : (
        <PaperBackground
          kind={background}
          camera={state.camera}
          theme={theme}
          spacing={gridSpacing}
        />
      )}

      <canvas
        ref={committedRef}
        className="sx-draw-layer sx-draw-layer-committed"
        aria-hidden="true"
      />
      <canvas
        ref={activeRef}
        className="sx-draw-layer sx-draw-layer-active"
        aria-hidden="true"
      />

      {overlay && <div className="sx-draw-overlay">{overlay(layerCtx)}</div>}
    </div>
  )
}
