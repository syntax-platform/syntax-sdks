import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react'
import type { DrawEngine } from '../engine/DrawEngine'
import { resolveInkColor } from '../engine/palette'
import {
  useDrawEngine,
  type UseDrawEngineOptions,
} from '../hooks/useDrawEngine'
import type {
  DrawBackground,
  DrawLayerContext,
  DrawTheme,
  InkColor,
} from '../types'
import { BrushDrawer } from './BrushDrawer'
import { DrawCanvas } from './DrawCanvas'
import {
  BuiltinToolIcon,
  RadialMenu,
  useRadialMenu,
  type RadialMenuItem,
} from './RadialMenu'

export interface DrawWorkspaceProps extends UseDrawEngineOptions {
  /** Optional externally owned `DrawEngine` instance. */
  readonly engine?: DrawEngine
  readonly theme?: DrawTheme
  readonly background?: DrawBackground
  readonly gridSpacing?: number
  readonly overlay?: (ctx: DrawLayerContext) => ReactNode
  readonly toolbar?: boolean
  /** Place controls above the paper or float them over the canvas. */
  readonly toolbarLayout?: 'docked' | 'floating'
  readonly brushDrawer?: boolean
  readonly radialMenu?: boolean
  readonly radialItems?: readonly RadialMenuItem[]
  readonly toolbarStart?: ReactNode
  readonly toolbarEnd?: ReactNode
  readonly footer?: ReactNode
  readonly extraColors?: readonly InkColor[]
  readonly shortcuts?: boolean
  readonly readOnly?: boolean
  readonly className?: string
  readonly style?: CSSProperties
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/**
 * Batteries-included drawing workspace with dual-layer canvas, floating toolbar,
 * collapsible brush drawer, Procreate-style radial menu, chrome dimming while
 * stroking, and keyboard shortcut handling.
 */
export function DrawWorkspace({
  engine: externalEngine,
  theme = 'light',
  background = 'dot',
  gridSpacing = 24,
  overlay,
  toolbar = true,
  toolbarLayout = 'floating',
  brushDrawer = true,
  radialMenu = true,
  radialItems,
  toolbarStart,
  toolbarEnd,
  footer,
  extraColors,
  shortcuts = true,
  readOnly = false,
  className,
  style,
  ...engineOptions
}: DrawWorkspaceProps) {
  const internal = useDrawEngine(engineOptions)
  const engine = externalEngine ?? internal.engine

  const state = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  )

  const [drawerOpen, setDrawerOpen] = useState(false)
  const workspace = useRef<HTMLDivElement>(null)

  // Close brush drawer as soon as a stroke begins so the canvas stays calm
  useEffect(() => {
    if (state.isStroking && drawerOpen) {
      setDrawerOpen(false)
    }
  }, [state.isStroking, drawerOpen])

  // Keep shortcuts in the focused workspace so they cannot consume lesson controls.
  useEffect(() => {
    if (!shortcuts || readOnly || typeof window === 'undefined') return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.target instanceof Element) || !workspace.current?.contains(e.target)) return
      if (isEditableTarget(e.target) || e.target.closest('button, a[href], [role="button"]')) return
      const handled = engine.handleKeyDown({
        key: e.key,
        code: e.code,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
      })
      if (handled) {
        e.preventDefault()
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      engine.handleKeyUp({ key: e.key, code: e.code })
    }

    const onBlur = () => {
      engine.handleWindowBlur()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      engine.handleWindowBlur()
    }
  }, [engine, shortcuts, readOnly])

  const resolvedRadialItems = useMemo<readonly RadialMenuItem[]>(() => {
    if (radialItems) return radialItems
    const items: RadialMenuItem[] = state.tools.slice(0, 5).map((tool) => ({
      id: tool.id,
      label: tool.label,
      shortcut: tool.shortcut,
    }))
    items.push({ id: 'undo', label: 'Undo', shortcut: 'Ctrl+Z' })
    return items
  }, [radialItems, state.tools])

  const handleRadialSelect = useCallback(
    (id: string) => {
      if (id === 'undo') {
        engine.undo()
      } else if (id === 'redo') {
        engine.redo()
      } else {
        engine.setTool(id)
      }
    },
    [engine],
  )

  const radial = useRadialMenu({
    items: resolvedRadialItems,
    onSelect: handleRadialSelect,
    enabled: radialMenu && !readOnly,
  })

  const swatchHex = resolveInkColor(state.color, theme)
  const hasStrokes = state.document.strokes.length > 0

  return (
    <div
      ref={workspace}
      className={[
        'sx-draw-workspace',
        toolbarLayout === 'docked' && 'sx-draw-workspace-docked',
        className,
      ].filter(Boolean).join(' ')}
      data-theme={theme}
      data-stroking={state.isStroking || undefined}
      style={style}
    >
      <DrawCanvas
        engine={engine}
        theme={theme}
        background={background}
        gridSpacing={gridSpacing}
        overlay={overlay}
        readOnly={readOnly}
        onContextMenuTrigger={
          radialMenu && !readOnly ? radial.openFromPointer : undefined
        }
      />

      {toolbar && !readOnly && (
        <div
          className="sx-draw-chrome sx-draw-toolbar-wrap"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="sx-draw-toolbar" role="toolbar" aria-label="Drawing tools">
            {toolbarStart && (
              <>
                <div className="sx-draw-slot">{toolbarStart}</div>
                <span className="sx-draw-divider" aria-hidden="true" />
              </>
            )}

            {state.tools.map((tool) => {
              const active = state.effectiveToolId === tool.id
              return (
                <button
                  key={tool.id}
                  type="button"
                  className="sx-draw-tool-btn"
                  data-active={active || undefined}
                  aria-pressed={active}
                  aria-label={tool.label}
                  title={
                    tool.shortcut
                      ? `${tool.label} (${tool.shortcut})`
                      : tool.label
                  }
                  onClick={() => {
                    if (state.toolId === tool.id && brushDrawer && tool.id !== 'pan') {
                      setDrawerOpen((prev) => !prev)
                    } else {
                      engine.setTool(tool.id)
                    }
                  }}
                >
                  <BuiltinToolIcon id={tool.id} />
                </button>
              )
            })}

            {brushDrawer && (
              <>
                <span className="sx-draw-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="sx-draw-tool-btn sx-draw-brush-trigger"
                  data-active={drawerOpen || undefined}
                  aria-expanded={drawerOpen}
                  aria-label="Brush settings"
                  title="Brush & color settings"
                  onClick={() => setDrawerOpen((prev) => !prev)}
                >
                  <span
                    className="sx-draw-brush-dot"
                    style={{
                      backgroundColor: swatchHex,
                      width: Math.max(7, Math.min(14, state.size + 4)),
                      height: Math.max(7, Math.min(14, state.size + 4)),
                      opacity: state.opacity,
                    }}
                  />
                </button>
              </>
            )}

            <span className="sx-draw-divider" aria-hidden="true" />

            <button
              type="button"
              className="sx-draw-tool-btn"
              disabled={!state.canUndo}
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              onClick={() => engine.undo()}
            >
              <BuiltinToolIcon id="undo" />
            </button>
            <button
              type="button"
              className="sx-draw-tool-btn"
              disabled={!state.canRedo}
              aria-label="Redo"
              title="Redo (Ctrl+Shift+Z)"
              onClick={() => engine.redo()}
            >
              <BuiltinToolIcon id="redo" />
            </button>

            {toolbarEnd && (
              <>
                <span className="sx-draw-divider" aria-hidden="true" />
                <div className="sx-draw-slot">{toolbarEnd}</div>
              </>
            )}
          </div>

          {brushDrawer && (
            <BrushDrawer
              open={drawerOpen}
              theme={theme}
              toolId={state.effectiveToolId}
              color={state.color}
              size={state.size}
              opacity={state.opacity}
              eraserMode={state.eraserMode}
              hasStrokes={hasStrokes}
              extraColors={extraColors}
              onColorChange={(c) => engine.setColor(c)}
              onSizeChange={(s) => engine.setSize(s)}
              onOpacityChange={(o) => engine.setOpacity(o)}
              onEraserModeChange={(m) => engine.setEraserMode(m)}
              onClear={() => {
                engine.clear()
                setDrawerOpen(false)
              }}
              onClose={() => setDrawerOpen(false)}
            />
          )}
        </div>
      )}

      {footer && (
        <div
          className="sx-draw-chrome sx-draw-footer"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {footer}
        </div>
      )}

      {radialMenu && !readOnly && (
        <RadialMenu
          state={radial.state}
          items={resolvedRadialItems}
          activeToolId={state.effectiveToolId}
          theme={theme}
          onSelect={radial.select}
          onCancel={radial.close}
        />
      )}
    </div>
  )
}
