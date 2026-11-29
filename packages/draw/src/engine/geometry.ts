import { getStroke } from 'perfect-freehand'
import type { DrawBounds, DrawCamera, DrawStroke, StrokePoint } from '../types'

const round2 = (n: number): string => {
  const r = Math.round(n * 100) / 100
  return Object.is(r, -0) ? '0' : String(r)
}

/**
 * Converts a closed polygon outline from `perfect-freehand` into a smooth
 * quadratic-midpoint SVG path string (`M ... Q ... Z`). Identical output on
 * both HTML5 Canvas `Path2D` and SVG export.
 */
export function getSvgPathFromStroke(outline: readonly (readonly number[])[]): string {
  const len = outline.length
  if (len === 0) return ''

  if (len === 1) {
    const [x, y] = outline[0]
    return `M ${round2(x)} ${round2(y)} Z`
  }

  let d = `M ${round2(outline[0][0])} ${round2(outline[0][1])} Q `
  for (let i = 0; i < len; i++) {
    const [x0, y0] = outline[i]
    const [x1, y1] = outline[(i + 1) % len]
    const mx = (x0 + x1) * 0.5
    const my = (y0 + y1) * 0.5
    d += `${round2(x0)} ${round2(y0)} ${round2(mx)} ${round2(my)} `
  }
  return `${d}Z`
}

/**
 * Snaps a line endpoint to the nearest `stepDeg` (default 15°) angle increment
 * while preserving the Euclidean distance from `start`.
 */
export function snapLineEndpoint(
  start: StrokePoint,
  end: StrokePoint,
  stepDeg = 15,
): StrokePoint {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const dist = Math.hypot(dx, dy)
  if (dist < 1e-6) return end
  const stepRad = (stepDeg * Math.PI) / 180
  const snappedAngle = Math.round(Math.atan2(dy, dx) / stepRad) * stepRad
  return [
    start[0] + Math.cos(snappedAngle) * dist,
    start[1] + Math.sin(snappedAngle) * dist,
    end[2],
  ]
}

/**
 * Builds an exact rounded-end straight-line capsule SVG path between `p0` and `p1`.
 */
export function buildLineCapsulePath(
  p0: StrokePoint,
  p1: StrokePoint,
  size: number,
): string {
  const r = Math.max(size * 0.5, 0.5)
  const dx = p1[0] - p0[0]
  const dy = p1[1] - p0[1]
  const len = Math.hypot(dx, dy)

  if (len < 0.01) {
    const cx = p0[0]
    const cy = p0[1]
    return (
      `M ${round2(cx - r)} ${round2(cy)} ` +
      `A ${round2(r)} ${round2(r)} 0 1 0 ${round2(cx + r)} ${round2(cy)} ` +
      `A ${round2(r)} ${round2(r)} 0 1 0 ${round2(cx - r)} ${round2(cy)} Z`
    )
  }

  const nx = (-dy / len) * r
  const ny = (dx / len) * r

  const ax0 = p0[0] + nx
  const ay0 = p0[1] + ny
  const ax1 = p1[0] + nx
  const ay1 = p1[1] + ny
  const bx1 = p1[0] - nx
  const by1 = p1[1] - ny
  const bx0 = p0[0] - nx
  const by0 = p0[1] - ny

  return (
    `M ${round2(ax0)} ${round2(ay0)} ` +
    `L ${round2(ax1)} ${round2(ay1)} ` +
    `A ${round2(r)} ${round2(r)} 0 0 0 ${round2(bx1)} ${round2(by1)} ` +
    `L ${round2(bx0)} ${round2(by0)} ` +
    `A ${round2(r)} ${round2(r)} 0 0 0 ${round2(ax0)} ${round2(ay0)} Z`
  )
}

/**
 * Builds a flat translucent ribbon path for the highlighter tool.
 */
export function buildHighlighterPath(
  points: readonly StrokePoint[],
  size: number,
): string {
  if (points.length === 0) return ''
  if (points.length === 1) {
    return buildLineCapsulePath(points[0], points[0], size)
  }

  const outline = getStroke(points as unknown as number[][], {
    size,
    thinning: 0,
    smoothing: 0.45,
    streamline: 0.5,
    simulatePressure: false,
    start: { cap: false, taper: 0 },
    end: { cap: false, taper: 0 },
    last: true,
  })
  return getSvgPathFromStroke(outline)
}

/**
 * Builds a responsive freehand ink path using `perfect-freehand`.
 */
export function buildPenPath(
  points: readonly StrokePoint[],
  size: number,
  simulatePressure = true,
): string {
  if (points.length === 0) return ''
  if (points.length === 1) {
    const p = points[0]
    const pressure = typeof p[2] === 'number' && !simulatePressure ? p[2] : 0.5
    const dotSize = size * (0.65 + pressure * 0.5)
    return buildLineCapsulePath(p, p, dotSize)
  }

  const outline = getStroke(points as unknown as number[][], {
    size,
    thinning: 0.45,
    smoothing: 0.55,
    streamline: 0.45,
    simulatePressure,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
    last: true,
  })
  return getSvgPathFromStroke(outline)
}

/**
 * Computes the SVG path `d` for any `DrawStroke`.
 */
export function getStrokePath(stroke: DrawStroke): string {
  const { points, size, tool } = stroke
  if (points.length === 0) return ''

  if (tool === 'line') {
    const start = points[0]
    const end = points[points.length - 1]
    return buildLineCapsulePath(start, end, size)
  }

  if (tool === 'highlighter') {
    return buildHighlighterPath(points, size)
  }

  return buildPenPath(points, size, stroke.simulatePressure ?? true)
}

/**
 * Computes the axis-aligned bounding box (AABB) of a stroke's points padded by stroke width.
 */
export function computeStrokeBounds(
  points: readonly StrokePoint[],
  size: number,
): DrawBounds | undefined {
  if (points.length === 0) return undefined
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (let i = 0; i < points.length; i++) {
    const x = points[i][0]
    const y = points[i][1]
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }

  const pad = Math.max(size * 0.75, 1) + 2
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  }
}

export function getStrokeBounds(stroke: DrawStroke): DrawBounds | undefined {
  return stroke.bounds ?? computeStrokeBounds(stroke.points, stroke.size)
}

export function computeDocumentBounds(
  strokes: readonly DrawStroke[],
): DrawBounds | undefined {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let found = false

  for (let i = 0; i < strokes.length; i++) {
    const b = getStrokeBounds(strokes[i])
    if (!b) continue
    found = true
    if (b.minX < minX) minX = b.minX
    if (b.minY < minY) minY = b.minY
    if (b.maxX > maxX) maxX = b.maxX
    if (b.maxY > maxY) maxY = b.maxY
  }

  return found ? { minX, minY, maxX, maxY } : undefined
}

export function boundsIntersect(a: DrawBounds, b: DrawBounds): boolean {
  return (
    a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minY <= b.maxY &&
    a.maxY >= b.minY
  )
}

export function getViewportWorldBounds(
  camera: DrawCamera,
  width: number,
  height: number,
  margin = 0,
): DrawBounds {
  const invZoom = 1 / Math.max(camera.zoom, 1e-4)
  return {
    minX: (-camera.x - margin) * invZoom,
    minY: (-camera.y - margin) * invZoom,
    maxX: (width - camera.x + margin) * invZoom,
    maxY: (height - camera.y + margin) * invZoom,
  }
}

/**
 * Squared distance from point P(px, py) to segment AB.
 */
export function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax
  const aby = by - ay
  const lenSq = abx * abx + aby * aby
  if (lenSq < 1e-9) {
    const dx = px - ax
    const dy = py - ay
    return dx * dx + dy * dy
  }
  let t = ((px - ax) * abx + (py - ay) * aby) / lenSq
  if (t < 0) t = 0
  else if (t > 1) t = 1
  const cx = ax + abx * t
  const cy = ay + aby * t
  const dx = px - cx
  const dy = py - cy
  return dx * dx + dy * dy
}

function orient2d(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
}

function segmentsProperlyIntersect(
  a0x: number,
  a0y: number,
  a1x: number,
  a1y: number,
  b0x: number,
  b0y: number,
  b1x: number,
  b1y: number,
): boolean {
  const d1 = orient2d(a0x, a0y, a1x, a1y, b0x, b0y)
  const d2 = orient2d(a0x, a0y, a1x, a1y, b1x, b1y)
  const d3 = orient2d(b0x, b0y, b1x, b1y, a0x, a0y)
  const d4 = orient2d(b0x, b0y, b1x, b1y, a1x, a1y)

  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true
  }
  return false
}

/**
 * Exact minimum squared distance between two 2D line segments A and B.
 */
export function segmentToSegmentDistSq(
  a0x: number,
  a0y: number,
  a1x: number,
  a1y: number,
  b0x: number,
  b0y: number,
  b1x: number,
  b1y: number,
): number {
  if (segmentsProperlyIntersect(a0x, a0y, a1x, a1y, b0x, b0y, b1x, b1y)) {
    return 0
  }
  const d1 = pointToSegmentDistSq(a0x, a0y, b0x, b0y, b1x, b1y)
  const d2 = pointToSegmentDistSq(a1x, a1y, b0x, b0y, b1x, b1y)
  const d3 = pointToSegmentDistSq(b0x, b0y, a0x, a0y, a1x, a1y)
  const d4 = pointToSegmentDistSq(b1x, b1y, a0x, a0y, a1x, a1y)
  return Math.min(d1, d2, d3, d4)
}

/**
 * Swept-segment hit-test against a stroke (AABB coarse check + exact segment distance).
 */
export function hitTestStroke(
  stroke: DrawStroke,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  eraserRadius: number,
): boolean {
  const { points } = stroke
  if (points.length === 0) return false

  const strokeRadius = stroke.size * 0.5
  const hitR = eraserRadius + strokeRadius
  const queryBounds: DrawBounds = {
    minX: Math.min(x0, x1) - hitR,
    minY: Math.min(y0, y1) - hitR,
    maxX: Math.max(x0, x1) + hitR,
    maxY: Math.max(y0, y1) + hitR,
  }

  const strokeBounds = getStrokeBounds(stroke)
  if (strokeBounds && !boundsIntersect(strokeBounds, queryBounds)) {
    return false
  }

  const hitRSq = hitR * hitR

  if (points.length === 1) {
    return pointToSegmentDistSq(points[0][0], points[0][1], x0, y0, x1, y1) <= hitRSq
  }

  if (stroke.tool === 'line') {
    const a = points[0]
    const b = points[points.length - 1]
    return segmentToSegmentDistSq(a[0], a[1], b[0], b[1], x0, y0, x1, y1) <= hitRSq
  }

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (segmentToSegmentDistSq(a[0], a[1], b[0], b[1], x0, y0, x1, y1) <= hitRSq) {
      return true
    }
  }

  return false
}

/**
 * Splits a vector stroke where swept eraser segment `(x0, y0) -> (x1, y1)` hits it.
 * Returns `[stroke]` (same reference) if untouched, `[]` if completely erased,
 * or 1+ new `DrawStroke` fragments if partially split.
 */
export function splitStrokeBySegment(
  stroke: DrawStroke,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  eraserRadius: number,
  createId: () => string,
): DrawStroke[] {
  if (!hitTestStroke(stroke, x0, y0, x1, y1, eraserRadius)) {
    return [stroke]
  }

  const { points } = stroke
  const hitR = eraserRadius + stroke.size * 0.5
  const hitRSq = hitR * hitR

  if (points.length <= 1) {
    return []
  }

  // Analytic/sampled split for straight line strokes so fragments remain crisp 2-point lines
  if (stroke.tool === 'line') {
    const p0 = points[0]
    const p1 = points[points.length - 1]
    const dx = p1[0] - p0[0]
    const dy = p1[1] - p0[1]
    const len = Math.hypot(dx, dy)
    if (len < 0.5) return []

    const steps = Math.max(24, Math.ceil(len / Math.max(hitR * 0.35, 2)))
    const runs: Array<[number, number]> = []
    let runStart: number | null = null

    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const px = p0[0] + dx * t
      const py = p0[1] + dy * t
      const erased = pointToSegmentDistSq(px, py, x0, y0, x1, y1) <= hitRSq
      if (!erased) {
        if (runStart === null) runStart = t
      } else if (runStart !== null) {
        const endT = (i - 1) / steps
        if ((endT - runStart) * len >= 1) {
          runs.push([runStart, endT])
        }
        runStart = null
      }
    }
    if (runStart !== null && (1 - runStart) * len >= 1) {
      runs.push([runStart, 1])
    }

    return runs.map(([t0, t1]) => {
      const a: StrokePoint = [p0[0] + dx * t0, p0[1] + dy * t0, p0[2]]
      const b: StrokePoint = [p0[0] + dx * t1, p0[1] + dy * t1, p1[2]]
      const segPts: StrokePoint[] = [a, b]
      return {
        ...stroke,
        id: createId(),
        points: segPts,
        bounds: computeStrokeBounds(segPts, stroke.size),
      }
    })
  }

  // Densify sparse freehand segments so fast strokes split accurately at the eraser crossing
  const maxStep = Math.max(hitR * 0.45, 3)
  const dense: StrokePoint[] = [points[0]]
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (segLen > maxStep) {
      const count = Math.ceil(segLen / maxStep)
      const pa = a[2] ?? 0.5
      const pb = b[2] ?? 0.5
      for (let s = 1; s < count; s++) {
        const t = s / count
        dense.push([
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          pa + (pb - pa) * t,
        ])
      }
    }
    dense.push(b)
  }

  const fragments: StrokePoint[][] = []
  let current: StrokePoint[] = []

  for (let i = 0; i < dense.length; i++) {
    const p = dense[i]
    const erased = pointToSegmentDistSq(p[0], p[1], x0, y0, x1, y1) <= hitRSq
    if (!erased) {
      if (current.length > 0) {
        const prev = current[current.length - 1]
        if (segmentToSegmentDistSq(prev[0], prev[1], p[0], p[1], x0, y0, x1, y1) <= hitRSq) {
          if (current.length >= 2) fragments.push(current)
          current = [p]
          continue
        }
      }
      current.push(p)
    } else if (current.length > 0) {
      if (current.length >= 2) fragments.push(current)
      current = []
    }
  }
  if (current.length >= 2) {
    fragments.push(current)
  }

  return fragments.map((fragPts) => ({
    ...stroke,
    id: createId(),
    points: fragPts,
    bounds: computeStrokeBounds(fragPts, stroke.size),
  }))
}
