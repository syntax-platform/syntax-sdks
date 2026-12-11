import type {
  DrawDocument,
  DrawPointerInput,
  DrawStroke,
  DrawTool,
  DrawToolContext,
  StrokePoint,
} from '../types'
import {
  computeDocumentBounds,
  computeStrokeBounds,
  hitTestStroke,
  snapLineEndpoint,
  splitStrokeBySegment,
} from './geometry'

function appendPoints(
  existing: readonly StrokePoint[],
  incoming: readonly StrokePoint[],
  minDistSq = 0.25,
): readonly StrokePoint[] {
  let next: StrokePoint[] | undefined
  for (let i = 0; i < incoming.length; i++) {
    const pt = incoming[i]
    const last = (next ?? existing).at(-1)
    if (last) {
      const dx = pt[0] - last[0]
      const dy = pt[1] - last[1]
      if (dx * dx + dy * dy < minDistSq) continue
    }
    next ??= existing.slice()
    next.push(pt)
  }
  return next ?? existing
}

function makeFreehandTool(config: {
  id: string
  label: string
  shortcut: string
  sizeMultiplier: number
  opacityMultiplier: number
  defaultSize: number
  defaultOpacity: number
  simulatePressureWhenNotPen: boolean
}): DrawTool {
  let draft: DrawStroke | null = null

  return {
    id: config.id,
    label: config.label,
    shortcut: config.shortcut,
    cursor: 'crosshair',
    defaultSize: config.defaultSize,
    defaultOpacity: config.defaultOpacity,

    onPointerDown(input: DrawPointerInput, ctx: DrawToolContext) {
      const { color, size, opacity } = ctx.state
      const pts: StrokePoint[] =
        input.coalescedPoints.length > 0
          ? [...input.coalescedPoints]
          : [[input.worldX, input.worldY, input.pressure]]

      const strokeSize = size * config.sizeMultiplier
      const strokeOpacity = Math.max(0.05, Math.min(1, opacity * config.opacityMultiplier))
      const simulatePressure =
        config.simulatePressureWhenNotPen && input.pointerType !== 'pen'

      draft = {
        id: ctx.createId(),
        tool: config.id,
        color,
        size: strokeSize,
        opacity: strokeOpacity,
        points: pts,
        simulatePressure,
      }
      ctx.setActiveStroke(draft)
      ctx.emitSound('stroke-start')
    },

    onPointerMove(input: DrawPointerInput, ctx: DrawToolContext) {
      if (!draft) return
      const incoming: readonly StrokePoint[] =
        input.coalescedPoints.length > 0
          ? input.coalescedPoints
          : [[input.worldX, input.worldY, input.pressure]]
      const nextPoints = appendPoints(draft.points, incoming)
      if (nextPoints.length === draft.points.length) return
      draft = { ...draft, points: nextPoints }
      ctx.setActiveStroke(draft)
    },

    onPointerUp(input: DrawPointerInput, ctx: DrawToolContext) {
      if (!draft) return
      const points = appendPoints(draft.points, [[input.worldX, input.worldY, input.pressure]])
      const finalized: DrawStroke = {
        ...draft,
        points,
        bounds: computeStrokeBounds(points, draft.size),
      }
      draft = null
      ctx.commitActiveStroke(finalized)
      ctx.emitSound('stroke-end')
    },

    onPointerCancel(ctx: DrawToolContext) {
      draft = null
      ctx.setActiveStroke(null)
    },
  }
}

const createPenTool = () => makeFreehandTool({
  id: 'pen',
  label: 'Pen',
  shortcut: 'P',
  sizeMultiplier: 1,
  opacityMultiplier: 1,
  defaultSize: 4,
  defaultOpacity: 1,
  simulatePressureWhenNotPen: true,
})

const createHighlighterTool = () => makeFreehandTool({
  id: 'highlighter',
  label: 'Highlighter',
  shortcut: 'H',
  sizeMultiplier: 3.2,
  opacityMultiplier: 0.36,
  defaultSize: 6,
  defaultOpacity: 1,
  simulatePressureWhenNotPen: false,
})

function createLineTool(): DrawTool {
  let anchor: StrokePoint | null = null
  let draft: DrawStroke | null = null

  function linePoints(start: StrokePoint, input: DrawPointerInput): readonly StrokePoint[] {
    const end: StrokePoint = [input.worldX, input.worldY, input.pressure]
    return [start, input.shiftKey ? snapLineEndpoint(start, end, 15) : end]
  }

  return {
    id: 'line',
    label: 'Line',
    shortcut: 'L',
    cursor: 'crosshair',
    defaultSize: 4,
    defaultOpacity: 1,

    onPointerDown(input: DrawPointerInput, ctx: DrawToolContext) {
      const { color, size, opacity } = ctx.state
      anchor = [input.worldX, input.worldY, input.pressure]
      draft = {
        id: ctx.createId(),
        tool: 'line',
        color,
        size,
        opacity,
        points: [anchor, anchor],
        simulatePressure: false,
      }
      ctx.setActiveStroke(draft)
      ctx.emitSound('stroke-start')
    },

    onPointerMove(input: DrawPointerInput, ctx: DrawToolContext) {
      if (!draft || !anchor) return
      draft = { ...draft, points: linePoints(anchor, input) }
      ctx.setActiveStroke(draft)
    },

    onPointerUp(input: DrawPointerInput, ctx: DrawToolContext) {
      if (!draft || !anchor) return
      const points = linePoints(anchor, input)
      const finalized: DrawStroke = {
        ...draft,
        points,
        bounds: computeStrokeBounds(points, draft.size),
      }
      anchor = null
      draft = null
      ctx.commitActiveStroke(finalized)
      ctx.emitSound('stroke-end')
    },

    onPointerCancel(ctx: DrawToolContext) {
      anchor = null
      draft = null
      ctx.setActiveStroke(null)
    },
  }
}

function createEraserTool(): DrawTool {
  let prevX = 0
  let prevY = 0
  let erasing = false
  let erasedAny = false

  const getRadius = (ctx: DrawToolContext): number => {
    const zoom = Math.max(ctx.state.camera.zoom, 0.1)
    return Math.max(ctx.state.size * 2.2, 10) / Math.sqrt(zoom)
  }

  const applyEraseSegment = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    ctx: DrawToolContext,
  ) => {
    const radius = getRadius(ctx)
    ctx.setEraserCursor({ x: x1, y: y1, radius })

    const currentDoc = ctx.state.document
    const { strokes } = currentDoc
    if (strokes.length === 0) return

    const mode = ctx.state.eraserMode
    let changed = false
    const nextStrokes: DrawStroke[] = []

    for (let i = 0; i < strokes.length; i++) {
      const stroke = strokes[i]
      if (mode === 'stroke') {
        if (hitTestStroke(stroke, x0, y0, x1, y1, radius)) {
          changed = true
          continue
        }
        nextStrokes.push(stroke)
      } else {
        const result = splitStrokeBySegment(
          stroke,
          x0,
          y0,
          x1,
          y1,
          radius,
          ctx.createId,
        )
        if (result.length !== 1 || result[0] !== stroke) {
          changed = true
        }
        for (let j = 0; j < result.length; j++) {
          nextStrokes.push(result[j])
        }
      }
    }

    if (changed) {
      erasedAny = true
      const nextDoc: DrawDocument = {
        version: 1,
        strokes: nextStrokes,
        bounds: computeDocumentBounds(nextStrokes),
      }
      ctx.updateDocument(nextDoc)
    }
  }

  return {
    id: 'eraser',
    label: 'Eraser',
    shortcut: 'E',
    cursor: 'none',
    isEraser: true,

    onPointerDown(input: DrawPointerInput, ctx: DrawToolContext) {
      erasing = true
      erasedAny = false
      prevX = input.worldX
      prevY = input.worldY
      ctx.beginTransaction()
      applyEraseSegment(prevX, prevY, prevX, prevY, ctx)
    },

    onPointerMove(input: DrawPointerInput, ctx: DrawToolContext) {
      if (!erasing) return
      const pts =
        input.coalescedPoints.length > 0
          ? input.coalescedPoints
          : ([[input.worldX, input.worldY]] as readonly StrokePoint[])
      for (let i = 0; i < pts.length; i++) {
        const [nx, ny] = pts[i]
        applyEraseSegment(prevX, prevY, nx, ny, ctx)
        prevX = nx
        prevY = ny
      }
    },

    onPointerUp(_input: DrawPointerInput, ctx: DrawToolContext) {
      if (!erasing) return
      erasing = false
      ctx.setEraserCursor(null)
      ctx.commitTransaction()
      if (erasedAny) {
        ctx.emitSound('erase')
      }
      erasedAny = false
    },

    onPointerCancel(ctx: DrawToolContext) {
      erasing = false
      erasedAny = false
      ctx.setEraserCursor(null)
      ctx.cancelTransaction()
    },

    renderPreview(ctx2d, state, theme) {
      const cur = state.eraserCursor
      if (!cur) return
      ctx2d.save()
      ctx2d.beginPath()
      ctx2d.arc(cur.x, cur.y, cur.radius, 0, Math.PI * 2)
      ctx2d.strokeStyle =
        theme === 'dark' ? 'rgba(242, 242, 242, 0.72)' : 'rgba(20, 20, 20, 0.55)'
      ctx2d.fillStyle =
        theme === 'dark' ? 'rgba(242, 242, 242, 0.08)' : 'rgba(20, 20, 20, 0.05)'
      ctx2d.lineWidth = 1.25 / Math.max(state.camera.zoom, 0.1)
      ctx2d.fill()
      ctx2d.stroke()
      ctx2d.restore()
    },
  }
}

function createPanTool(): DrawTool {
  let panning = false
  let lastScreenX = 0
  let lastScreenY = 0

  return {
    id: 'pan',
    label: 'Pan',
    shortcut: 'Space',
    cursor: 'grab',

    onPointerDown(input: DrawPointerInput) {
      panning = true
      lastScreenX = input.screenX
      lastScreenY = input.screenY
    },

    onPointerMove(input: DrawPointerInput, ctx: DrawToolContext) {
      if (!panning) return
      const dx = input.screenX - lastScreenX
      const dy = input.screenY - lastScreenY
      lastScreenX = input.screenX
      lastScreenY = input.screenY
      if (dx !== 0 || dy !== 0) {
        ctx.panBy(dx, dy)
      }
    },

    onPointerUp() {
      panning = false
    },

    onPointerCancel() {
      panning = false
    },
  }
}

export const penTool = createPenTool()
export const highlighterTool = createHighlighterTool()
export const lineTool = createLineTool()
export const eraserTool = createEraserTool()
export const panTool = createPanTool()

const builtInFactories = new Map<DrawTool, () => DrawTool>([
  [penTool, createPenTool],
  [highlighterTool, createHighlighterTool],
  [lineTool, createLineTool],
  [eraserTool, createEraserTool],
  [panTool, createPanTool],
])

export function instantiateDrawTool(tool: DrawTool): DrawTool {
  return builtInFactories.get(tool)?.() ?? tool
}

export const defaultTools: readonly DrawTool[] = [
  penTool,
  highlighterTool,
  lineTool,
  eraserTool,
  panTool,
]
