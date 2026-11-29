import type { DrawStroke, DrawTheme } from '../types'
import { getStrokePath } from './geometry'
import { resolveInkColor } from './palette'

export function drawStrokeToContext(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  stroke: DrawStroke,
  theme: DrawTheme,
  pathCache?: WeakMap<DrawStroke, Path2D>,
): void {
  let path = pathCache?.get(stroke)
  if (!path) {
    const d = getStrokePath(stroke)
    if (!d) return
    path = new Path2D(d)
    pathCache?.set(stroke, path)
  }

  ctx.save()
  ctx.globalAlpha = stroke.opacity
  if (stroke.tool === 'highlighter' && theme === 'light') {
    ctx.globalCompositeOperation = 'multiply'
  }
  ctx.fillStyle = resolveInkColor(stroke.color, theme)
  ctx.fill(path)
  ctx.restore()
}
