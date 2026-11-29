import type {
  BuiltinBackground,
  DrawDocument,
  DrawTheme,
  ExportOptions,
} from '../types'
import { computeDocumentBounds, getStrokePath } from './geometry'
import { PAPER_SURFACES, resolveInkColor } from './palette'
import { drawStrokeToContext } from './renderStroke'

const round2 = (n: number): string => {
  const r = Math.round(n * 100) / 100
  return Object.is(r, -0) ? '0' : String(r)
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function exportSpacing(spacing = 24): number {
  return Number.isFinite(spacing) && spacing > 0 ? spacing : 24
}

function resolveExportBox(doc: DrawDocument, opts: ExportOptions) {
  const padding = opts.padding ?? 24
  const bounds = doc.bounds ?? computeDocumentBounds(doc.strokes)
  if (!bounds) {
    const width = opts.width ?? 800
    const height = opts.height ?? 600
    return { x: 0, y: 0, width, height }
  }
  const x = bounds.minX - padding
  const y = bounds.minY - padding
  const width = opts.width ?? Math.max(1, bounds.maxX - bounds.minX + padding * 2)
  const height = opts.height ?? Math.max(1, bounds.maxY - bounds.minY + padding * 2)
  return { x, y, width, height }
}

function buildSvgPatternDefs(
  bg: BuiltinBackground,
  theme: DrawTheme,
  spacing: number,
): { defs: string; fillRef: string } | null {
  if (bg === 'blank') return null
  const color = PAPER_SURFACES[theme].pattern
  const majorColor = PAPER_SURFACES[theme].patternMajor

  if (bg === 'dot') {
    const s = spacing
    return {
      defs: `<pattern id="sx-bg" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><circle cx="${round2(s * 0.5)}" cy="${round2(s * 0.5)}" r="1.2" fill="${color}"/></pattern>`,
      fillRef: 'url(#sx-bg)',
    }
  }

  if (bg === 'grid') {
    const s = spacing
    const major = s * 5
    return {
      defs:
        `<pattern id="sx-bg-minor" width="${s}" height="${s}" patternUnits="userSpaceOnUse">` +
        `<path d="M ${s} 0 L 0 0 0 ${s}" fill="none" stroke="${color}" stroke-width="0.75"/>` +
        `</pattern>` +
        `<pattern id="sx-bg" width="${major}" height="${major}" patternUnits="userSpaceOnUse">` +
        `<rect width="${major}" height="${major}" fill="url(#sx-bg-minor)"/>` +
        `<path d="M ${major} 0 L 0 0 0 ${major}" fill="none" stroke="${majorColor}" stroke-width="1"/>` +
        `</pattern>`,
      fillRef: 'url(#sx-bg)',
    }
  }

  if (bg === 'lined') {
    const s = spacing
    return {
      defs: `<pattern id="sx-bg" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><line x1="0" y1="${s}" x2="${s}" y2="${s}" stroke="${color}" stroke-width="0.9"/></pattern>`,
      fillRef: 'url(#sx-bg)',
    }
  }

  // isometric
  const s = spacing
  const h = s * Math.sqrt(3)
  return {
    defs:
      `<pattern id="sx-bg" width="${round2(s)}" height="${round2(h)}" patternUnits="userSpaceOnUse">` +
      `<path d="M 0 0 L ${round2(s)} ${round2(h)} M ${round2(s)} 0 L 0 ${round2(h)} M 0 ${round2(h * 0.5)} L ${round2(s)} ${round2(h * 0.5)}" fill="none" stroke="${color}" stroke-width="0.75"/>` +
      `</pattern>`,
    fillRef: 'url(#sx-bg)',
  }
}

/**
 * Pure string SVG exporter — zero DOM dependency, works in both browser and Node.
 */
export function exportDocumentToSvg(
  doc: DrawDocument,
  opts: ExportOptions = {},
): string {
  const theme: DrawTheme = opts.theme ?? 'light'
  const background = opts.background ?? 'blank'
  const spacing = exportSpacing(opts.gridSpacing)
  const box = resolveExportBox(doc, opts)

  let bgColor: string | null = null
  let patternBg: BuiltinBackground | null = null

  if (background === 'transparent') {
    bgColor = null
  } else if (typeof background === 'string' && background.startsWith('#')) {
    bgColor = background
  } else {
    bgColor = PAPER_SURFACES[theme].bg
    patternBg = background as BuiltinBackground
  }

  const pattern = patternBg ? buildSvgPatternDefs(patternBg, theme, spacing) : null

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round2(box.width)}" height="${round2(box.height)}" viewBox="${round2(box.x)} ${round2(box.y)} ${round2(box.width)} ${round2(box.height)}">`,
  ]

  if (pattern) {
    parts.push(`<defs>${pattern.defs}</defs>`)
  }

  if (bgColor) {
    parts.push(
      `<rect x="${round2(box.x)}" y="${round2(box.y)}" width="${round2(box.width)}" height="${round2(box.height)}" fill="${escapeAttr(bgColor)}"/>`,
    )
  }

  if (pattern) {
    parts.push(
      `<rect x="${round2(box.x)}" y="${round2(box.y)}" width="${round2(box.width)}" height="${round2(box.height)}" fill="${pattern.fillRef}"/>`,
    )
  }

  for (let i = 0; i < doc.strokes.length; i++) {
    const stroke = doc.strokes[i]
    const d = getStrokePath(stroke)
    if (!d) continue
    const fill = resolveInkColor(stroke.color, theme)
    const opacityAttr =
      stroke.opacity < 1 ? ` fill-opacity="${round2(stroke.opacity)}"` : ''
    const blendAttr =
      stroke.tool === 'highlighter' && theme === 'light'
        ? ' style="mix-blend-mode:multiply"'
        : ''
    parts.push(
      `<path d="${d}" fill="${escapeAttr(fill)}"${opacityAttr}${blendAttr}/>`,
    )
  }

  parts.push('</svg>')
  return parts.join('')
}

function drawCanvasBackgroundPattern(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  bg: BuiltinBackground,
  theme: DrawTheme,
  box: { x: number; y: number; width: number; height: number },
  spacing: number,
): void {
  if (bg === 'blank') return
  const color = PAPER_SURFACES[theme].pattern
  const majorColor = PAPER_SURFACES[theme].patternMajor

  ctx.save()
  const startX = Math.floor(box.x / spacing) * spacing
  const endX = box.x + box.width
  const startY = Math.floor(box.y / spacing) * spacing
  const endY = box.y + box.height

  if (bg === 'dot') {
    ctx.fillStyle = color
    for (let x = startX; x <= endX; x += spacing) {
      for (let y = startY; y <= endY; y += spacing) {
        ctx.beginPath()
        ctx.arc(x, y, 1.2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (bg === 'grid' || bg === 'lined') {
    const drawLines = (step: number, stroke: string, width: number) => {
      ctx.lineWidth = width
      ctx.strokeStyle = stroke
      ctx.beginPath()
      if (bg === 'grid') {
        for (let x = Math.floor(box.x / step) * step; x <= endX; x += step) {
          ctx.moveTo(x, box.y)
          ctx.lineTo(x, endY)
        }
      }
      for (let y = Math.floor(box.y / step) * step; y <= endY; y += step) {
        ctx.moveTo(box.x, y)
        ctx.lineTo(endX, y)
      }
      ctx.stroke()
    }
    drawLines(spacing, color, bg === 'grid' ? 0.75 : 0.9)
    if (bg === 'grid') drawLines(spacing * 5, majorColor, 1)
  } else if (bg === 'isometric') {
    const h = spacing * Math.sqrt(3)
    const iStartX = Math.floor(box.x / spacing) * spacing - spacing
    const iStartY = Math.floor(box.y / h) * h - h
    ctx.lineWidth = 0.75
    ctx.strokeStyle = color
    ctx.beginPath()
    for (let y = iStartY; y <= endY + h; y += h) {
      ctx.moveTo(box.x, y + h * 0.5)
      ctx.lineTo(endX, y + h * 0.5)
      for (let x = iStartX; x <= endX + spacing; x += spacing) {
        ctx.moveTo(x, y)
        ctx.lineTo(x + spacing, y + h)
        ctx.moveTo(x + spacing, y)
        ctx.lineTo(x, y + h)
      }
    }
    ctx.stroke()
  }

  ctx.restore()
}

/**
 * Renders the document onto a HiDPI offscreen/HTML canvas and resolves to a PNG `Blob`.
 */
export async function exportDocumentToPng(
  doc: DrawDocument,
  opts: ExportOptions = {},
): Promise<Blob> {
  const theme: DrawTheme = opts.theme ?? 'light'
  const background = opts.background ?? 'blank'
  const scale = Math.max(0.5, opts.scale ?? 2)
  const spacing = exportSpacing(opts.gridSpacing)
  const box = resolveExportBox(doc, opts)

  const pxWidth = Math.max(1, Math.ceil(box.width * scale))
  const pxHeight = Math.max(1, Math.ceil(box.height * scale))

  let canvas: HTMLCanvasElement | OffscreenCanvas
  let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null

  if (typeof document !== 'undefined') {
    const el = document.createElement('canvas')
    el.width = pxWidth
    el.height = pxHeight
    canvas = el
    ctx = el.getContext('2d')
  } else if (typeof OffscreenCanvas !== 'undefined') {
    const el = new OffscreenCanvas(pxWidth, pxHeight)
    canvas = el
    ctx = el.getContext('2d')
  } else {
    throw new Error('exportDocumentToPng requires a browser Canvas or OffscreenCanvas environment')
  }

  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for PNG export')
  }

  ctx.scale(scale, scale)
  ctx.translate(-box.x, -box.y)

  if (background !== 'transparent') {
    const fill =
      typeof background === 'string' && background.startsWith('#')
        ? background
        : PAPER_SURFACES[theme].bg
    ctx.fillStyle = fill
    ctx.fillRect(box.x, box.y, box.width, box.height)
    if (!background.startsWith('#')) {
      drawCanvasBackgroundPattern(
        ctx,
        background as BuiltinBackground,
        theme,
        box,
        spacing,
      )
    }
  }

  for (const stroke of doc.strokes) drawStrokeToContext(ctx, stroke, theme)

  if ('convertToBlob' in canvas) {
    return canvas.convertToBlob({ type: 'image/png' })
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Canvas failed to produce a PNG blob'))
    }, 'image/png')
  })
}
