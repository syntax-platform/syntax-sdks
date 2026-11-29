import { useEffect, useState } from 'react'
import {
  resolveInkColor,
  SEMANTIC_COLOR_LABELS,
  SEMANTIC_COLORS,
} from '../engine/palette'
import type { DrawTheme, EraserMode, InkColor } from '../types'

export interface BrushDrawerProps {
  readonly open: boolean
  readonly theme: DrawTheme
  readonly toolId: string
  readonly color: InkColor
  readonly size: number
  readonly opacity: number
  readonly eraserMode: EraserMode
  readonly hasStrokes: boolean
  readonly extraColors?: readonly InkColor[]
  readonly onColorChange: (color: InkColor) => void
  readonly onSizeChange: (size: number) => void
  readonly onOpacityChange: (opacity: number) => void
  readonly onEraserModeChange: (mode: EraserMode) => void
  readonly onClear: () => void
  readonly onClose?: () => void
}

/**
 * Calm collapsible brush drawer with a live SVG nib preview, semantic color
 * swatches, size/opacity sliders, eraser mode switch, and inline two-step
 * clear confirmation (zero modal dialogs).
 */
export function BrushDrawer({
  open,
  theme,
  toolId,
  color,
  size,
  opacity,
  eraserMode,
  hasStrokes,
  extraColors,
  onColorChange,
  onSizeChange,
  onOpacityChange,
  onEraserModeChange,
  onClear,
}: BrushDrawerProps) {
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    if (!open) {
      setConfirmClear(false)
      return
    }
    if (!confirmClear) return
    const timer = window.setTimeout(() => setConfirmClear(false), 3200)
    return () => window.clearTimeout(timer)
  }, [open, confirmClear])

  if (!open) return null

  const resolvedColor = resolveInkColor(color, theme)
  const isHighlighter = toolId === 'highlighter'
  const isEraser = toolId === 'eraser'
  const previewWidth = isHighlighter
    ? Math.min(26, size * 2.2)
    : Math.max(1.5, Math.min(22, size))
  const previewOpacity = isHighlighter ? opacity * 0.38 : opacity

  const swatches: InkColor[] = extraColors
    ? [...SEMANTIC_COLORS, ...extraColors]
    : [...SEMANTIC_COLORS]

  return (
    <div
      className="sx-draw-drawer"
      data-theme={theme}
      role="dialog"
      aria-label="Brush settings"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Live nib / stroke preview */}
      <div className="sx-draw-preview" aria-hidden="true">
        <svg viewBox="0 0 180 42" width="100%" height="42">
          {isEraser ? (
            <circle
              cx="90"
              cy="21"
              r={Math.max(5, Math.min(16, size * 1.4))}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="3 2.5"
              opacity={0.75}
            />
          ) : toolId === 'line' ? (
            <line
              x1="22"
              y1="28"
              x2="158"
              y2="14"
              stroke={resolvedColor}
              strokeWidth={previewWidth}
              strokeOpacity={previewOpacity}
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M 18 26 C 52 10, 82 34, 118 18 S 150 22, 162 17"
              fill="none"
              stroke={resolvedColor}
              strokeWidth={previewWidth}
              strokeOpacity={previewOpacity}
              strokeLinecap={isHighlighter ? 'butt' : 'round'}
              strokeLinejoin="round"
            />
          )}
        </svg>
      </div>

      {/* Semantic color swatches */}
      {!isEraser && (
        <div className="sx-draw-section">
          <div className="sx-draw-swatches" role="radiogroup" aria-label="Ink color">
            {swatches.map((swatch) => {
              const hex = resolveInkColor(swatch, theme)
              const active = color === swatch
              const label =
                swatch in SEMANTIC_COLOR_LABELS
                  ? SEMANTIC_COLOR_LABELS[swatch as keyof typeof SEMANTIC_COLOR_LABELS]
                  : swatch
              return (
                <button
                  key={swatch}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={label}
                  title={label}
                  className="sx-draw-swatch"
                  data-active={active || undefined}
                  onClick={() => onColorChange(swatch)}
                >
                  <span
                    className="sx-draw-swatch-dot"
                    style={{ backgroundColor: hex }}
                  />
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Size slider */}
      <label className="sx-draw-slider-row">
        <span className="sx-draw-label">Size</span>
        <input
          type="range"
          className="sx-draw-range"
          min={1}
          max={24}
          step={0.5}
          value={size}
          onChange={(e) => onSizeChange(Number(e.target.value))}
        />
        <span className="sx-draw-value">{size.toFixed(size % 1 === 0 ? 0 : 1)}</span>
      </label>

      {/* Opacity slider */}
      {!isEraser && (
        <label className="sx-draw-slider-row">
          <span className="sx-draw-label">Opacity</span>
          <input
            type="range"
            className="sx-draw-range"
            min={0.15}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => onOpacityChange(Number(e.target.value))}
          />
          <span className="sx-draw-value">{Math.round(opacity * 100)}%</span>
        </label>
      )}

      {/* Eraser mode toggle */}
      {isEraser && (
        <div className="sx-draw-section">
          <span className="sx-draw-label">Eraser mode</span>
          <div className="sx-draw-segmented" role="radiogroup" aria-label="Eraser mode">
            {(['stroke', 'split'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={eraserMode === mode}
                className="sx-draw-seg-btn"
                data-active={eraserMode === mode || undefined}
                onClick={() => onEraserModeChange(mode)}
              >
                {mode === 'stroke' ? 'Whole stroke' : 'Split path'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Inline two-step clear confirmation */}
      <div className="sx-draw-drawer-footer">
        {!confirmClear ? (
          <button
            type="button"
            className="sx-draw-clear-btn"
            disabled={!hasStrokes}
            onClick={() => setConfirmClear(true)}
          >
            Clear canvas
          </button>
        ) : (
          <div className="sx-draw-clear-confirm">
            <button
              type="button"
              className="sx-draw-clear-btn sx-draw-clear-danger"
              onClick={() => {
                setConfirmClear(false)
                onClear()
              }}
            >
              Confirm clear
            </button>
            <button
              type="button"
              className="sx-draw-clear-btn"
              onClick={() => setConfirmClear(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
