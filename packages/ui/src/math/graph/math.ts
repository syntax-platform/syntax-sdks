import type { GeoColor, GeoLine, GeoScene, MathGraphCurve } from '../types'

export type GraphMode = 'interactive' | 'display'

export type DraggableConstraintKind = 'free' | 'horizontal' | 'vertical' | 'line'

export type DraggablePointSpec = {
  id: string
  x: number
  y: number
  label?: string
  color?: GeoColor
  /** Optional custom constraint callback returning snapped [x, y] */
  constrain?: (x: number, y: number) => [number, number]
  /** Optional directional handle presentation (defaults to 'free') */
  direction?: DraggableConstraintKind
  /** Angle in math degrees (0 = horizontal, 90 = vertical) for 'line' pill orientation */
  lineAngleDeg?: number
  /** Optional explicit valid snap samples [x, y][] shown as r=2 dots while dragging */
  snapSamples?: readonly (readonly [number, number])[]
  /** Group ID for dynamic spotlighting */
  group?: string
}

export type GhostPreview =
  | { kind: 'line'; a: number; b: number; c: number; label?: string }
  | { kind: 'point'; x: number; y: number; label?: string }
  | { kind: 'circle'; cx?: number; cy?: number; r: number }

export type Bounds = {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export type Viewport = {
  width: number
  height: number
  padLeft: number
  padRight: number
  padTop: number
  padBottom: number
  plotX: number
  plotY: number
  plotW: number
  plotH: number
  /** px per math unit (strictly 1:1 on X and Y) */
  scale: number
  bounds: Bounds
  toPxX: (x: number) => number
  toPxY: (y: number) => number
  toMathX: (px: number) => number
  toMathY: (py: number) => number
}

export function fmtNum(n: number): string {
  if (Math.abs(n) < 1e-9) return '0'
  const r = Math.round(n * 100) / 100
  const s = Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '')
  return s.replace('-', '−')
}

export function fmtCoord(x: number, y: number): string {
  return `(${fmtNum(x)}, ${fmtNum(y)})`
}

/**
 * Shared opacity helper for group spotlighting and dimmed geometry/labels.
 */
export function computeGroupOpacity(
  dim: boolean | undefined,
  group: string | undefined,
  activeGroup: string | null,
  isDragging: boolean,
  variant: 'geometry' | 'label' = 'geometry',
): number {
  if (variant === 'label') {
    if (activeGroup) {
      if (group === activeGroup) return 1
      if (group) return 0.16
      return dim ? 0.28 : 0.78
    }
    if (dim) return isDragging ? 0.25 : 0.45
    return 1
  }

  if (activeGroup) {
    if (group === activeGroup) return 1
    if (group) return 0.18
    return dim ? 0.24 : 0.72
  }
  if (dim) return isDragging ? 0.24 : 0.34
  return 1
}

/**
 * Shared clamping & grid-snapping rule used by both pointer drags and
 * keyboard arrow-key movement so interaction bounds are always identical.
 */
export function clampDragPoint(
  rawX: number,
  rawY: number,
  pt: DraggablePointSpec,
  bounds: Bounds,
  snapToGrid: number | null,
): [number, number] {
  if (pt.constrain) {
    return pt.constrain(rawX, rawY)
  }

  let sx = rawX
  let sy = rawY
  if (snapToGrid && snapToGrid > 0) {
    sx = Math.round(sx / snapToGrid) * snapToGrid
    sy = Math.round(sy / snapToGrid) * snapToGrid
  }

  const minX = Math.ceil(bounds.xMin * 2) / 2
  const maxX = Math.floor(bounds.xMax * 2) / 2
  const minY = Math.ceil(bounds.yMin * 2) / 2
  const maxY = Math.floor(bounds.yMax * 2) / 2

  sx = Math.max(minX, Math.min(maxX, sx))
  sy = Math.max(minY, Math.min(maxY, sy))

  // Avoid floating-point drift like -0 or 1.5000000000000002
  sx = Math.abs(sx) < 1e-9 ? 0 : Math.round(sx * 10000) / 10000
  sy = Math.abs(sy) < 1e-9 ? 0 : Math.round(sy * 10000) / 10000

  return [sx, sy]
}

export function computeBounds(
  scene: GeoScene,
  draggables?: readonly DraggablePointSpec[],
): Bounds {
  if (
    scene.xMin !== undefined &&
    scene.xMax !== undefined &&
    scene.yMin !== undefined &&
    scene.yMax !== undefined
  ) {
    return {
      xMin: scene.xMin,
      xMax: scene.xMax,
      yMin: scene.yMin,
      yMax: scene.yMax,
    }
  }

  const xs: number[] = [0]
  const ys: number[] = [0]
  const add = (x: number, y: number) => {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      xs.push(x)
      ys.push(y)
    }
  }

  scene.points?.forEach(p => add(p.x, p.y))
  draggables?.forEach(p => add(p.x, p.y))
  scene.segments?.forEach(s => {
    add(s.from[0], s.from[1])
    add(s.to[0], s.to[1])
  })
  scene.polygons?.forEach(poly => poly.vertices.forEach(([x, y]) => add(x, y)))
  scene.circles?.forEach(c => {
    add(c.cx - c.r, c.cy - c.r)
    add(c.cx + c.r, c.cy + c.r)
  })
  scene.riseRuns?.forEach(r => {
    add(r.from[0], r.from[1])
    add(r.to[0], r.to[1])
  })
  scene.curves?.forEach(curve => {
    const [dMin, dMax] = curve.domain ?? [scene.xMin ?? -5, scene.xMax ?? 5]
    if (!Number.isFinite(dMin) || !Number.isFinite(dMax) || dMax <= dMin) return
    const steps = 24
    for (let i = 0; i <= steps; i++) {
      const x = dMin + ((dMax - dMin) * i) / steps
      const y = curve.fn(x)
      if (y !== null && Number.isFinite(y) && Math.abs(y) < 1000) {
        add(x, y)
      }
    }
  })

  const rawXMin = Math.min(...xs)
  const rawXMax = Math.max(...xs)
  const rawYMin = Math.min(...ys)
  const rawYMax = Math.max(...ys)

  const spanX = Math.max(4, rawXMax - rawXMin)
  const spanY = Math.max(4, rawYMax - rawYMin)
  const padX = Math.max(1.5, Math.ceil(spanX * 0.18))
  const padY = Math.max(1.5, Math.ceil(spanY * 0.18))

  return {
    xMin: scene.xMin ?? Math.floor(rawXMin - padX),
    xMax: scene.xMax ?? Math.ceil(rawXMax + padX),
    yMin: scene.yMin ?? Math.floor(rawYMin - padY),
    yMax: scene.yMax ?? Math.ceil(rawYMax + padY),
  }
}

/**
 * Builds a 1:1 aspect-ratio-preserving coordinate viewport.
 * Padding guarantees axis arrowheads, axis labels, and edge handle focus rings
 * stay cleanly inside `viewBox` even on 320px narrow mobile viewports:
 * `padLeft = 28`, `padRight = 28`, `padTop = 32`, `padBottom = 28`, `plotW = 328`.
 */
export function buildViewport(
  scene: GeoScene,
  mode: GraphMode,
  draggables?: readonly DraggablePointSpec[],
): Viewport {
  const b = computeBounds(scene, draggables)
  const padLeft = 28
  const padRight = 28
  const padTop = 32
  const padBottom = 28
  const availW = 328
  const width = padLeft + availW + padRight // 384

  const rawSpanX = Math.max(1, b.xMax - b.xMin)
  const rawSpanY = Math.max(1, b.yMax - b.yMin)

  let availH: number
  if (mode === 'interactive') {
    availH = 328
  } else {
    const idealH = (availW * rawSpanY) / rawSpanX
    availH = Math.round(Math.max(216, Math.min(312, idealH)))
  }
  const height = padTop + availH + padBottom

  // Strict 1:1 scale so 90 deg angles and circles are mathematically faithful
  const scale = Math.min(availW / rawSpanX, availH / rawSpanY)

  // Expand the tighter axis symmetrically around its center so the plot fills availW x availH
  const effSpanX = availW / scale
  const effSpanY = availH / scale
  const cx = (b.xMin + b.xMax) / 2
  const cy = (b.yMin + b.yMax) / 2

  const bounds: Bounds = {
    xMin: cx - effSpanX / 2,
    xMax: cx + effSpanX / 2,
    yMin: cy - effSpanY / 2,
    yMax: cy + effSpanY / 2,
  }

  const toPxX = (x: number) => padLeft + (x - bounds.xMin) * scale
  const toPxY = (y: number) => padTop + (bounds.yMax - y) * scale
  const toMathX = (px: number) => bounds.xMin + (px - padLeft) / scale
  const toMathY = (py: number) => bounds.yMax - (py - padTop) / scale

  return {
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    plotX: padLeft,
    plotY: padTop,
    plotW: availW,
    plotH: availH,
    scale,
    bounds,
    toPxX,
    toPxY,
    toMathX,
    toMathY,
  }
}

/**
 * Computes clean grid spacing and label step so gridlines and tick numbers
 * never crowd, matching Brilliant's readable axis cadence.
 */
export function computeAxisCadence(vp: Viewport): { gridStep: number; labelStep: number } {
  const span = Math.max(
    vp.bounds.xMax - vp.bounds.xMin,
    vp.bounds.yMax - vp.bounds.yMin,
  )
  if (span <= 9) return { gridStep: 1, labelStep: 1 }
  if (span <= 15) return { gridStep: 1, labelStep: 2 }
  if (span <= 22) return { gridStep: 2, labelStep: 2 }
  if (span <= 36) return { gridStep: 2, labelStep: 4 }
  return { gridStep: 5, labelStep: 5 }
}

/**
 * Clips an infinite line (ax + by + c = 0) to the visible plot bounds.
 */
export function clipLineToBounds(
  line: Pick<GeoLine, 'a' | 'b' | 'c'>,
  b: Bounds,
): [[number, number], [number, number]] | null {
  const { a, b: B, c } = line
  const eps = 1e-9
  const pts: [number, number][] = []

  const pushUnique = (x: number, y: number) => {
    if (
      x < b.xMin - 1e-6 ||
      x > b.xMax + 1e-6 ||
      y < b.yMin - 1e-6 ||
      y > b.yMax + 1e-6
    ) {
      return
    }
    if (!pts.some(([px, py]) => Math.hypot(px - x, py - y) < 1e-4)) {
      pts.push([x, y])
    }
  }

  if (Math.abs(B) > eps) {
    pushUnique(b.xMin, -(a * b.xMin + c) / B)
    pushUnique(b.xMax, -(a * b.xMax + c) / B)
  }
  if (Math.abs(a) > eps) {
    pushUnique(-(B * b.yMin + c) / a, b.yMin)
    pushUnique(-(B * b.yMax + c) / a, b.yMax)
  }

  if (pts.length < 2) return null
  let best: [[number, number], [number, number]] = [pts[0]!, pts[1]!]
  let bestDist = -1
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(pts[i]![0] - pts[j]![0], pts[i]![1] - pts[j]![1])
      if (d > bestDist) {
        bestDist = d
        best = [pts[i]!, pts[j]!]
      }
    }
  }
  return best
}

/**
 * Samples a smooth curve `y = fn(x)` across the visible viewport domain,
 * automatically splitting the SVG path across `null`/non-finite gaps and
 * vertical asymptotes so discontinuous functions render cleanly.
 */
export function buildCurvePathData(
  curve: MathGraphCurve,
  vp: Viewport,
  samples = 220,
): { d: string; pointsPx: [number, number][] } {
  const xLo = curve.domain
    ? Math.max(vp.bounds.xMin, curve.domain[0])
    : vp.bounds.xMin
  const xHi = curve.domain
    ? Math.min(vp.bounds.xMax, curve.domain[1])
    : vp.bounds.xMax

  if (xHi <= xLo) return { d: '', pointsPx: [] }

  const ySpan = vp.bounds.yMax - vp.bounds.yMin
  const yLimitLo = vp.bounds.yMin - ySpan * 2.5
  const yLimitHi = vp.bounds.yMax + ySpan * 2.5
  const maxJumpY = ySpan * 1.4

  const parts: string[] = []
  const pointsPx: [number, number][] = []
  let penDown = false
  let prevY = 0

  for (let i = 0; i <= samples; i++) {
    const x = xLo + ((xHi - xLo) * i) / samples
    const y = curve.fn(x)
    if (y === null || !Number.isFinite(y) || y < yLimitLo || y > yLimitHi) {
      penDown = false
      continue
    }

    if (penDown && Math.abs(y - prevY) > maxJumpY) {
      penDown = false
    }

    const px = vp.toPxX(x)
    const py = vp.toPxY(y)
    parts.push(`${penDown ? 'L' : 'M'} ${px.toFixed(2)} ${py.toFixed(2)}`)
    if (y >= vp.bounds.yMin && y <= vp.bounds.yMax) {
      pointsPx.push([px, py])
    }
    penDown = true
    prevY = y
  }

  return { d: parts.join(' '), pointsPx }
}

/**
 * Perpendicular pixel distance from point (px, py) to segment (x1, y1)-(x2, y2).
 */
export function distPointToSegmentPx(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1)
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq))
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

/**
 * Generates the list of valid snap points (in math coordinates) shown as
 * crisp r=2 lattice dots while a draggable handle is pressed.
 */
export function computeSnapLattice(
  vp: Viewport,
  activePoint: DraggablePointSpec,
  snapToGrid: number | null,
): [number, number][] {
  if (activePoint.snapSamples && activePoint.snapSamples.length > 0) {
    return activePoint.snapSamples
      .filter(
        ([x, y]) =>
          x >= vp.bounds.xMin - 1e-6 &&
          x <= vp.bounds.xMax + 1e-6 &&
          y >= vp.bounds.yMin - 1e-6 &&
          y <= vp.bounds.yMax + 1e-6,
      )
      .map(([x, y]) => [x, y] as [number, number])
  }

  if (activePoint.constrain) {
    const seen = new Map<string, [number, number]>()
    const gridSteps = 10
    for (let ix = 0; ix <= gridSteps; ix++) {
      const mx =
        vp.bounds.xMin + ((vp.bounds.xMax - vp.bounds.xMin) * ix) / gridSteps
      for (let iy = 0; iy <= gridSteps; iy++) {
        const my =
          vp.bounds.yMin + ((vp.bounds.yMax - vp.bounds.yMin) * iy) / gridSteps
        const [sx, sy] = activePoint.constrain(mx, my)
        if (
          Number.isFinite(sx) &&
          Number.isFinite(sy) &&
          sx >= vp.bounds.xMin - 1e-6 &&
          sx <= vp.bounds.xMax + 1e-6 &&
          sy >= vp.bounds.yMin - 1e-6 &&
          sy <= vp.bounds.yMax + 1e-6
        ) {
          const key = `${Math.round(sx * 100)},${Math.round(sy * 100)}`
          if (!seen.has(key)) seen.set(key, [sx, sy])
        }
      }
    }
    return [...seen.values()]
  }

  const step = snapToGrid ?? 1
  if (step <= 0) return []

  const dots: [number, number][] = []
  const xStart = Math.ceil((vp.bounds.xMin + 1e-6) / step) * step
  const xEnd = Math.floor((vp.bounds.xMax - 1e-6) / step) * step
  const yStart = Math.ceil((vp.bounds.yMin + 1e-6) / step) * step
  const yEnd = Math.floor((vp.bounds.yMax - 1e-6) / step) * step

  const nx = Math.floor((xEnd - xStart) / step) + 1
  const ny = Math.floor((yEnd - yStart) / step) + 1
  const effectiveStep = nx * ny > 225 ? step * 2 : step

  for (let x = xStart; x <= xEnd + 1e-6; x += effectiveStep) {
    for (let y = yStart; y <= yEnd + 1e-6; y += effectiveStep) {
      dots.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000])
    }
  }
  return dots
}
