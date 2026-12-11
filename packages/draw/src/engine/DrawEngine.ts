import type {
  DrawCamera,
  DrawDocument,
  DrawEngineOptions,
  DrawEngineSnapshot,
  DrawKeyInput,
  DrawPointerInput,
  DrawSoundEvent,
  DrawStroke,
  DrawTool,
  DrawToolContext,
  EraserCursorState,
  EraserMode,
  InkColor,
  PalmRejectionMode,
  PointerEventLike,
  RectLike,
  StrokePoint,
} from '../types'
import { computeDocumentBounds, computeStrokeBounds } from './geometry'
import { HistoryStack } from './history'
import { defaultTools, instantiateDrawTool } from './tools'

const EMPTY_DOC: DrawDocument = { version: 1, strokes: [] }
const DEFAULT_CAMERA: DrawCamera = { x: 0, y: 0, zoom: 1 }

export function createEmptyDocument(): DrawDocument {
  return { version: 1, strokes: [] }
}

export function serializeDocument(doc: DrawDocument): string {
  return JSON.stringify(doc)
}

export function deserializeDocument(raw: string): DrawDocument {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return createEmptyDocument()
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as { version?: unknown }).version !== 1 ||
    !Array.isArray((parsed as { strokes?: unknown }).strokes)
  ) {
    return createEmptyDocument()
  }

  const rawStrokes = (parsed as { strokes: unknown[] }).strokes
  const strokes: DrawStroke[] = []

  for (let i = 0; i < rawStrokes.length; i++) {
    const item = rawStrokes[i]
    if (!item || typeof item !== 'object') continue
    const s = item as Partial<DrawStroke>
    if (
      typeof s.id !== 'string' ||
      typeof s.tool !== 'string' ||
      typeof s.color !== 'string' ||
      typeof s.size !== 'number' ||
      typeof s.opacity !== 'number' ||
      !Array.isArray(s.points)
    ) {
      continue
    }

    const points: StrokePoint[] = []
    for (let j = 0; j < s.points.length; j++) {
      const pt = s.points[j]
      if (
        Array.isArray(pt) &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number'
      ) {
        points.push(
          typeof pt[2] === 'number' ? [pt[0], pt[1], pt[2]] : [pt[0], pt[1]],
        )
      }
    }

    strokes.push({
      id: s.id,
      tool: s.tool,
      color: s.color as InkColor,
      size: s.size,
      opacity: s.opacity,
      points,
      simulatePressure: s.simulatePressure,
      bounds: s.bounds ?? computeStrokeBounds(points, s.size),
    })
  }

  return {
    version: 1,
    strokes,
    bounds: computeDocumentBounds(strokes),
  }
}

interface TouchTracker {
  x: number
  y: number
}

/**
 * Headless, zero-storage drawing engine managing document state, camera,
 * tools, undo/redo history, adaptive palm rejection, stylus barrel eraser,
 * 2-finger pinch/pan, and Space hold-to-pan.
 */
export class DrawEngine {
  readonly #history: HistoryStack<DrawDocument>
  readonly #listeners = new Set<() => void>()
  readonly #toolMap = new Map<string, DrawTool>()
  #toolsList: DrawTool[] = []

  #camera: DrawCamera
  #toolId: string
  #color: InkColor
  #size: number
  #opacity: number
  #eraserMode: EraserMode
  #palmRejection: PalmRejectionMode
  readonly #minZoom: number
  readonly #maxZoom: number
  #onChange?: (doc: DrawDocument) => void
  #onSound?: (event: DrawSoundEvent) => void

  #activeStroke: DrawStroke | null = null
  #eraserCursor: EraserCursorState | null = null
  #activePointerId: number | null = null
  #activePointerType: string | null = null
  #activeToolDuringStroke: DrawTool | null = null
  #isStroking = false

  // Overrides & adaptive input state
  #spacePanning = false
  #barrelErasing = false
  #seenPen = false

  // Multi-touch pinch/pan tracking
  readonly #activeTouches = new Map<number, TouchTracker>()
  #pinchActive = false
  #lastPinchCenter: { x: number; y: number } | null = null
  #lastPinchDist = 0

  #idSeq = 0
  #snapshotCache: DrawEngineSnapshot | null = null

  constructor(options: DrawEngineOptions = {}) {
    const initialTools = options.tools ?? defaultTools
    for (const definition of initialTools) {
      const tool = instantiateDrawTool(definition)
      this.#toolMap.set(tool.id, tool)
      this.#toolsList.push(tool)
    }

    const initialDoc = options.initialDocument ?? EMPTY_DOC
    this.#history = new HistoryStack<DrawDocument>(
      initialDoc,
      options.maxHistory ?? 100,
    )

    this.#camera = {
      x: options.initialCamera?.x ?? DEFAULT_CAMERA.x,
      y: options.initialCamera?.y ?? DEFAULT_CAMERA.y,
      zoom: options.initialCamera?.zoom ?? DEFAULT_CAMERA.zoom,
    }
    this.#toolId = options.initialTool ?? this.#toolsList[0]?.id ?? 'pen'
    this.#color = options.initialColor ?? 'ink'
    this.#size = options.initialSize ?? 4
    this.#opacity = options.initialOpacity ?? 1
    this.#eraserMode = options.initialEraserMode ?? 'stroke'
    this.#palmRejection = options.palmRejection ?? 'auto'
    this.#minZoom = options.minZoom ?? 0.25
    this.#maxZoom = options.maxZoom ?? 6
    this.#onChange = options.onChange
    this.#onSound = options.onSound
  }

  setCallbacks(callbacks: {
    onChange?: (doc: DrawDocument) => void
    onSound?: (event: DrawSoundEvent) => void
  }): void {
    this.#onChange = callbacks.onChange
    this.#onSound = callbacks.onSound
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  #emit(docChanged = false): void {
    this.#snapshotCache = null
    if (docChanged) {
      this.#onChange?.(this.#history.present)
    }
    for (const listener of this.#listeners) {
      listener()
    }
  }

  #emitSound(event: DrawSoundEvent): void {
    this.#onSound?.(event)
  }

  readonly #createId = (): string => {
    this.#idSeq += 1
    return `s_${Date.now().toString(36)}_${this.#idSeq.toString(36)}`
  }

  get effectiveToolId(): string {
    if (this.#spacePanning && this.#toolMap.has('pan')) return 'pan'
    if (this.#barrelErasing && this.#toolMap.has('eraser')) return 'eraser'
    return this.#toolId
  }

  getTool(id: string): DrawTool | undefined {
    return this.#toolMap.get(id)
  }

  getActiveTool(): DrawTool | undefined {
    return this.#toolMap.get(this.effectiveToolId) ?? this.#toolsList[0]
  }

  readonly getSnapshot = (): DrawEngineSnapshot => {
    if (this.#snapshotCache) return this.#snapshotCache
    this.#snapshotCache = {
      document: this.#history.present,
      camera: this.#camera,
      toolId: this.#toolId,
      effectiveToolId: this.effectiveToolId,
      color: this.#color,
      size: this.#size,
      opacity: this.#opacity,
      eraserMode: this.#eraserMode,
      palmRejection: this.#palmRejection,
      isStroking: this.#isStroking,
      activeStroke: this.#activeStroke,
      eraserCursor: this.#eraserCursor,
      canUndo: this.#history.canUndo,
      canRedo: this.#history.canRedo,
      tools: this.#toolsList,
    }
    return this.#snapshotCache
  }

  getDocument(): DrawDocument {
    return this.#history.present
  }

  setDocument(
    doc: DrawDocument,
    opts: { pushHistory?: boolean; resetHistory?: boolean; silent?: boolean } = {},
  ): void {
    if (opts.resetHistory) {
      this.#history.reset(doc)
    } else if (opts.pushHistory) {
      this.#history.push(doc)
    } else {
      this.#history.replace(doc)
    }
    this.#emit(!opts.silent)
  }

  commitStroke(stroke: DrawStroke): void {
    const finalized: DrawStroke = stroke.bounds
      ? stroke
      : { ...stroke, bounds: computeStrokeBounds(stroke.points, stroke.size) }
    const nextStrokes = [...this.#history.present.strokes, finalized]
    const nextDoc: DrawDocument = {
      version: 1,
      strokes: nextStrokes,
      bounds: computeDocumentBounds(nextStrokes),
    }
    this.#activeStroke = null
    this.#history.push(nextDoc)
    this.#emit(true)
  }

  undo(): boolean {
    const prev = this.#history.undo()
    if (!prev) return false
    this.#activeStroke = null
    this.#emitSound('undo')
    this.#emit(true)
    return true
  }

  redo(): boolean {
    const next = this.#history.redo()
    if (!next) return false
    this.#activeStroke = null
    this.#emitSound('redo')
    this.#emit(true)
    return true
  }

  clear(): void {
    if (this.#history.present.strokes.length === 0) return
    this.#activeStroke = null
    this.#history.push(createEmptyDocument())
    this.#emitSound('clear')
    this.#emit(true)
  }

  registerTool(definition: DrawTool): void {
    const tool = instantiateDrawTool(definition)
    const exists = this.#toolMap.has(tool.id)
    this.#toolMap.set(tool.id, tool)
    if (exists) {
      this.#toolsList = this.#toolsList.map((t) => (t.id === tool.id ? tool : t))
    } else {
      this.#toolsList = [...this.#toolsList, tool]
    }
    this.#emit()
  }

  setTool(id: string): void {
    if (!this.#toolMap.has(id) || this.#toolId === id) return
    this.#toolId = id
    this.#eraserCursor = null
    this.#emitSound('tool-select')
    this.#emit()
  }

  setColor(color: InkColor): void {
    if (this.#color === color) return
    this.#color = color
    this.#emit()
  }

  setSize(size: number): void {
    const clamped = Math.max(0.5, Math.min(64, size))
    if (this.#size === clamped) return
    this.#size = clamped
    this.#emit()
  }

  setOpacity(opacity: number): void {
    const clamped = Math.max(0.05, Math.min(1, opacity))
    if (this.#opacity === clamped) return
    this.#opacity = clamped
    this.#emit()
  }

  setEraserMode(mode: EraserMode): void {
    if (this.#eraserMode === mode) return
    this.#eraserMode = mode
    this.#emit()
  }

  setPalmRejection(mode: PalmRejectionMode): void {
    if (this.#palmRejection === mode) return
    this.#palmRejection = mode
    if (mode === 'off') {
      this.#seenPen = false
    }
    this.#emit()
  }

  setCamera(partial: Partial<DrawCamera>): void {
    const nextZoom =
      partial.zoom !== undefined
        ? Math.max(this.#minZoom, Math.min(this.#maxZoom, partial.zoom))
        : this.#camera.zoom
    const nextX = partial.x ?? this.#camera.x
    const nextY = partial.y ?? this.#camera.y
    if (
      nextX === this.#camera.x &&
      nextY === this.#camera.y &&
      nextZoom === this.#camera.zoom
    ) {
      return
    }
    this.#camera = { x: nextX, y: nextY, zoom: nextZoom }
    this.#emit()
  }

  panBy(dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return
    this.#camera = {
      x: this.#camera.x + dx,
      y: this.#camera.y + dy,
      zoom: this.#camera.zoom,
    }
    this.#emit()
  }

  zoomAt(factor: number, screenX: number, screenY: number): void {
    const prevZoom = this.#camera.zoom
    const nextZoom = Math.max(
      this.#minZoom,
      Math.min(this.#maxZoom, prevZoom * factor),
    )
    if (nextZoom === prevZoom) return
    const worldX = (screenX - this.#camera.x) / prevZoom
    const worldY = (screenY - this.#camera.y) / prevZoom
    this.#camera = {
      x: screenX - worldX * nextZoom,
      y: screenY - worldY * nextZoom,
      zoom: nextZoom,
    }
    this.#emit()
  }

  resetCamera(): void {
    this.setCamera(DEFAULT_CAMERA)
  }

  fitToContent(width: number, height: number, padding = 32): void {
    const bounds =
      this.#history.present.bounds ??
      computeDocumentBounds(this.#history.present.strokes)
    if (!bounds || width <= 0 || height <= 0) {
      this.resetCamera()
      return
    }
    const contentW = Math.max(1, bounds.maxX - bounds.minX)
    const contentH = Math.max(1, bounds.maxY - bounds.minY)
    const availW = Math.max(1, width - padding * 2)
    const availH = Math.max(1, height - padding * 2)
    const zoom = Math.max(
      this.#minZoom,
      Math.min(this.#maxZoom, Math.min(availW / contentW, availH / contentH, 1.5)),
    )
    const cx = (bounds.minX + bounds.maxX) * 0.5
    const cy = (bounds.minY + bounds.maxY) * 0.5
    this.#camera = {
      x: width * 0.5 - cx * zoom,
      y: height * 0.5 - cy * zoom,
      zoom,
    }
    this.#emit()
  }

  readonly worldToScreen = (x: number, y: number): { x: number; y: number } => ({
    x: x * this.#camera.zoom + this.#camera.x,
    y: y * this.#camera.zoom + this.#camera.y,
  })

  readonly screenToWorld = (x: number, y: number): { x: number; y: number } => ({
    x: (x - this.#camera.x) / this.#camera.zoom,
    y: (y - this.#camera.y) / this.#camera.zoom,
  })

  #createToolContext(): DrawToolContext {
    const self = this
    return {
      get state() {
        return self.getSnapshot()
      },
      createId: this.#createId,
      setActiveStroke: (stroke) => {
        this.#activeStroke = stroke
        this.#emit()
      },
      commitActiveStroke: (stroke) => {
        const target = stroke ?? this.#activeStroke
        this.#activeStroke = null
        if (target && target.points.length > 0) {
          this.commitStroke(target)
        } else {
          this.#emit()
        }
      },
      setEraserCursor: (cursor) => {
        this.#eraserCursor = cursor
        this.#emit()
      },
      beginTransaction: () => {
        this.#history.beginTransaction()
      },
      updateDocument: (doc) => {
        this.#history.updateTransaction(doc)
        this.#emit(true)
      },
      commitTransaction: () => {
        const committed = this.#history.commitTransaction()
        if (committed) {
          this.#emit(true)
        } else {
          this.#emit()
        }
      },
      cancelTransaction: () => {
        const cancelled = this.#history.cancelTransaction()
        if (cancelled) {
          this.#emit(true)
        } else {
          this.#emit()
        }
      },
      panBy: (dx, dy) => {
        this.panBy(dx, dy)
      },
      emitSound: (event) => {
        this.#emitSound(event)
      },
    }
  }

  #normalizePointer(
    e: PointerEventLike,
    rect: RectLike,
  ): DrawPointerInput {
    const screenX = e.clientX - rect.left
    const screenY = e.clientY - rect.top
    const world = this.screenToWorld(screenX, screenY)
    const pointerType = e.pointerType ?? 'mouse'
    const pressure =
      pointerType === 'pen' && typeof e.pressure === 'number' && e.pressure > 0
        ? e.pressure
        : 0.5

    const coalescedPoints: StrokePoint[] = []
    if (typeof e.getCoalescedEvents === 'function') {
      const coalesced = e.getCoalescedEvents()
      for (let i = 0; i < coalesced.length; i++) {
        const ce = coalesced[i]
        const cx = ce.clientX - rect.left
        const cy = ce.clientY - rect.top
        const cw = this.screenToWorld(cx, cy)
        const cp =
          pointerType === 'pen' &&
          typeof ce.pressure === 'number' &&
          ce.pressure > 0
            ? ce.pressure
            : 0.5
        coalescedPoints.push([cw.x, cw.y, cp])
      }
    }

    if (coalescedPoints.length === 0) {
      coalescedPoints.push([world.x, world.y, pressure])
    }

    return {
      pointerId: e.pointerId,
      pointerType,
      screenX,
      screenY,
      worldX: world.x,
      worldY: world.y,
      pressure,
      button: e.button ?? 0,
      buttons: e.buttons ?? 1,
      shiftKey: Boolean(e.shiftKey),
      altKey: Boolean(e.altKey),
      ctrlKey: Boolean(e.ctrlKey),
      metaKey: Boolean(e.metaKey),
      coalescedPoints,
      timestamp: e.timeStamp ?? Date.now(),
    }
  }

  #shouldRejectTouchForDrawing(): boolean {
    if (this.#palmRejection === 'off') return false
    if (this.#palmRejection === 'pen-only') return true
    // 'auto': reject single-finger touch once a stylus has been detected
    return this.#seenPen
  }

  #updatePinchMetrics(): void {
    const pts = Array.from(this.#activeTouches.values())
    if (pts.length < 2) {
      this.#pinchActive = false
      this.#lastPinchCenter = null
      this.#lastPinchDist = 0
      return
    }
    const [a, b] = pts
    this.#pinchActive = true
    this.#lastPinchCenter = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }
    this.#lastPinchDist = Math.hypot(b.x - a.x, b.y - a.y)
  }

  handlePointerDown(e: PointerEventLike, rect: RectLike): boolean {
    const pointerType = e.pointerType ?? 'mouse'
    const screenX = e.clientX - rect.left
    const screenY = e.clientY - rect.top

    if (pointerType === 'pen') {
      this.#seenPen = true
    }

    if (pointerType === 'touch') {
      this.#activeTouches.set(e.pointerId, { x: screenX, y: screenY })
      if (this.#activeTouches.size >= 2) {
        // Cancel any in-progress single-touch stroke so 2-finger pinch never leaves stray dots
        if (this.#activePointerId !== null && this.#activePointerType === 'touch') {
          this.#cancelActiveStroke()
        }
        this.#updatePinchMetrics()
        return true
      }
      if (this.#shouldRejectTouchForDrawing() && this.effectiveToolId !== 'pan') {
        return true
      }
    }

    // Stylus barrel eraser detection (button === 5 or buttons bit 32)
    const isBarrelEraser =
      (e.button ?? 0) === 5 || ((e.buttons ?? 0) & 32) !== 0

    // Ignore secondary right-click (button 2) unless it's barrel eraser
    if (!isBarrelEraser && (e.button ?? 0) !== 0 && (e.button ?? 0) !== 1) {
      return false
    }

    // Middle-click pans directly
    const isMiddlePan = (e.button ?? 0) === 1

    if (this.#activePointerId !== null) return false

    this.#barrelErasing = isBarrelEraser
    const tool = isMiddlePan
      ? this.#toolMap.get('pan') ?? this.getActiveTool()
      : this.getActiveTool()
    if (!tool) return false

    this.#activePointerId = e.pointerId
    this.#activePointerType = pointerType
    this.#activeToolDuringStroke = tool
    this.#isStroking = true

    const input = this.#normalizePointer(e, rect)
    tool.onPointerDown?.(input, this.#createToolContext())
    this.#emit()
    return true
  }

  handlePointerMove(e: PointerEventLike, rect: RectLike): void {
    const pointerType = e.pointerType ?? 'mouse'
    const screenX = e.clientX - rect.left
    const screenY = e.clientY - rect.top

    if (pointerType === 'touch' && this.#activeTouches.has(e.pointerId)) {
      this.#activeTouches.set(e.pointerId, { x: screenX, y: screenY })
      if (this.#pinchActive && this.#activeTouches.size >= 2) {
        const pts = Array.from(this.#activeTouches.values())
        const [a, b] = pts
        const center = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }
        const dist = Math.hypot(b.x - a.x, b.y - a.y)

        if (this.#lastPinchCenter) {
          this.panBy(
            center.x - this.#lastPinchCenter.x,
            center.y - this.#lastPinchCenter.y,
          )
        }
        if (this.#lastPinchDist > 8 && dist > 8) {
          this.zoomAt(dist / this.#lastPinchDist, center.x, center.y)
        }
        this.#lastPinchCenter = center
        this.#lastPinchDist = dist
        return
      }
    }

    if (this.#activePointerId !== e.pointerId || !this.#activeToolDuringStroke) {
      return
    }

    const input = this.#normalizePointer(e, rect)
    this.#activeToolDuringStroke.onPointerMove?.(input, this.#createToolContext())
  }

  handlePointerUp(e: PointerEventLike, rect: RectLike): void {
    const pointerType = e.pointerType ?? 'mouse'
    if (pointerType === 'touch') {
      this.#activeTouches.delete(e.pointerId)
      if (this.#pinchActive) {
        if (this.#activeTouches.size < 2) {
          this.#pinchActive = false
          this.#lastPinchCenter = null
          this.#lastPinchDist = 0
        } else {
          this.#updatePinchMetrics()
        }
        return
      }
    }

    if (this.#activePointerId !== e.pointerId || !this.#activeToolDuringStroke) {
      return
    }

    const tool = this.#activeToolDuringStroke
    const input = this.#normalizePointer(e, rect)

    this.#activePointerId = null
    this.#activePointerType = null
    this.#activeToolDuringStroke = null
    this.#isStroking = false
    this.#barrelErasing = false

    tool.onPointerUp?.(input, this.#createToolContext())
    this.#emit()
  }

  handlePointerCancel(e: { pointerId: number; pointerType?: string }): void {
    if (e.pointerType === 'touch') {
      this.#activeTouches.delete(e.pointerId)
      if (this.#pinchActive) this.#updatePinchMetrics()
    }

    if (this.#activePointerId === e.pointerId) {
      this.#cancelActiveStroke()
    }
  }

  #cancelActiveStroke(): void {
    const tool = this.#activeToolDuringStroke
    this.#activePointerId = null
    this.#activePointerType = null
    this.#activeToolDuringStroke = null
    this.#isStroking = false
    this.#barrelErasing = false
    this.#activeStroke = null
    this.#eraserCursor = null
    tool?.onPointerCancel?.(this.#createToolContext())
    this.#emit()
  }

  handleWheel(
    e: {
      deltaX: number
      deltaY: number
      clientX: number
      clientY: number
      ctrlKey?: boolean
      metaKey?: boolean
    },
    rect: RectLike,
  ): void {
    const screenX = e.clientX - rect.left
    const screenY = e.clientY - rect.top
    if (e.ctrlKey || e.metaKey) {
      const zoomFactor = Math.exp(-e.deltaY * 0.004)
      this.zoomAt(zoomFactor, screenX, screenY)
    } else {
      this.panBy(-e.deltaX, -e.deltaY)
    }
  }

  handleKeyDown(e: DrawKeyInput): boolean {
    const key = e.key
    const lower = key.toLowerCase()
    const mod = e.ctrlKey || e.metaKey

    if (mod && lower === 'z') {
      if (e.shiftKey) {
        return this.redo()
      }
      return this.undo()
    }

    if (mod && lower === 'y') {
      return this.redo()
    }

    if ((e.code === 'Space' || key === ' ') && !mod && !e.altKey) {
      if (!this.#spacePanning) {
        this.#spacePanning = true
        this.#emit()
      }
      return true
    }

    const activeTool = this.getActiveTool()
    if (activeTool?.onKeyDown?.(e, this.#createToolContext())) {
      return true
    }

    if (!mod && !e.altKey) {
      for (const tool of this.#toolsList) {
        if (tool.shortcut && tool.shortcut.toLowerCase() === lower) {
          this.setTool(tool.id)
          return true
        }
      }
    }

    return false
  }

  handleKeyUp(e: { key: string; code?: string }): void {
    if ((e.code === 'Space' || e.key === ' ') && this.#spacePanning) {
      this.#spacePanning = false
      this.#emit()
    }
  }

  handleWindowBlur(): void {
    let changed = false
    if (this.#spacePanning) {
      this.#spacePanning = false
      changed = true
    }
    if (this.#barrelErasing) {
      this.#barrelErasing = false
      changed = true
    }
    if (this.#activeTouches.size > 0) {
      this.#activeTouches.clear()
      this.#pinchActive = false
      this.#lastPinchCenter = null
      this.#lastPinchDist = 0
    }
    if (this.#activePointerId !== null) {
      this.#cancelActiveStroke()
      return
    }
    if (changed) {
      this.#emit()
    }
  }
}
