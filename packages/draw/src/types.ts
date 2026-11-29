import type { ReactNode } from 'react'

export type SemanticInkColor =
  | 'ink'
  | 'blue'
  | 'teal'
  | 'amber'
  | 'green'
  | 'violet'
  | 'red'

export type InkColor = SemanticInkColor | `#${string}`

export type DrawTheme = 'light' | 'dark'

export type StrokePoint = readonly [x: number, y: number, pressure?: number]

export type StrokeToolKind = 'pen' | 'highlighter' | 'line' | (string & {})

export interface DrawBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

export interface DrawStroke {
  readonly id: string
  readonly tool: StrokeToolKind
  readonly color: InkColor
  readonly size: number
  readonly opacity: number
  readonly points: readonly StrokePoint[]
  readonly simulatePressure?: boolean
  readonly bounds?: DrawBounds
}

export interface DrawDocument {
  readonly version: 1
  readonly strokes: readonly DrawStroke[]
  readonly bounds?: DrawBounds
}

export interface DrawCamera {
  readonly x: number
  readonly y: number
  readonly zoom: number
}

export type BuiltinBackground = 'blank' | 'dot' | 'grid' | 'lined' | 'isometric'

export interface DrawLayerContext {
  readonly camera: DrawCamera
  readonly width: number
  readonly height: number
  readonly theme: DrawTheme
  readonly worldToScreen: (x: number, y: number) => { x: number; y: number }
  readonly screenToWorld: (x: number, y: number) => { x: number; y: number }
}

export type DrawBackground =
  | BuiltinBackground
  | ((ctx: DrawLayerContext) => ReactNode)

export type EraserMode = 'stroke' | 'split'

export type PalmRejectionMode = 'auto' | 'pen-only' | 'off'

export type DrawSoundEvent =
  | 'stroke-start'
  | 'stroke-end'
  | 'erase'
  | 'undo'
  | 'redo'
  | 'clear'
  | 'tool-select'

export interface DrawPointerInput {
  readonly pointerId: number
  readonly pointerType: string
  readonly screenX: number
  readonly screenY: number
  readonly worldX: number
  readonly worldY: number
  readonly pressure: number
  readonly buttons: number
  readonly button: number
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly coalescedPoints: readonly StrokePoint[]
  readonly timestamp: number
}

export interface DrawKeyInput {
  readonly key: string
  readonly code?: string
  readonly shiftKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly altKey: boolean
}

export interface EraserCursorState {
  readonly x: number
  readonly y: number
  readonly radius: number
}

export interface DrawEngineSnapshot {
  readonly document: DrawDocument
  readonly camera: DrawCamera
  readonly toolId: string
  readonly effectiveToolId: string
  readonly color: InkColor
  readonly size: number
  readonly opacity: number
  readonly eraserMode: EraserMode
  readonly palmRejection: PalmRejectionMode
  readonly isStroking: boolean
  readonly activeStroke: DrawStroke | null
  readonly eraserCursor: EraserCursorState | null
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly tools: readonly DrawTool[]
}

export interface DrawToolContext {
  readonly state: DrawEngineSnapshot
  readonly createId: () => string
  setActiveStroke(stroke: DrawStroke | null): void
  commitActiveStroke(stroke?: DrawStroke | null): void
  setEraserCursor(cursor: EraserCursorState | null): void
  beginTransaction(): void
  updateDocument(doc: DrawDocument): void
  commitTransaction(): void
  cancelTransaction(): void
  panBy(dx: number, dy: number): void
  emitSound(event: DrawSoundEvent): void
}

export interface DrawTool {
  readonly id: string
  readonly label: string
  readonly shortcut?: string
  readonly cursor?: string
  readonly isEraser?: boolean
  readonly defaultSize?: number
  readonly defaultOpacity?: number
  onPointerDown?: (input: DrawPointerInput, ctx: DrawToolContext) => void
  onPointerMove?: (input: DrawPointerInput, ctx: DrawToolContext) => void
  onPointerUp?: (input: DrawPointerInput, ctx: DrawToolContext) => void
  onPointerCancel?: (ctx: DrawToolContext) => void
  onKeyDown?: (input: DrawKeyInput, ctx: DrawToolContext) => boolean | void
  renderPreview?: (
    ctx2d: CanvasRenderingContext2D,
    state: DrawEngineSnapshot,
    theme: DrawTheme,
  ) => void
}

export interface ExportOptions {
  readonly theme?: DrawTheme
  readonly background?: BuiltinBackground | 'transparent' | `#${string}`
  readonly padding?: number
  readonly scale?: number
  readonly width?: number
  readonly height?: number
  readonly gridSpacing?: number
}

export interface DrawEngineOptions {
  readonly initialDocument?: DrawDocument
  readonly initialCamera?: Partial<DrawCamera>
  readonly initialTool?: string
  readonly initialColor?: InkColor
  readonly initialSize?: number
  readonly initialOpacity?: number
  readonly initialEraserMode?: EraserMode
  readonly palmRejection?: PalmRejectionMode
  readonly tools?: readonly DrawTool[]
  readonly maxHistory?: number
  readonly minZoom?: number
  readonly maxZoom?: number
  readonly onChange?: (doc: DrawDocument) => void
  readonly onSound?: (event: DrawSoundEvent) => void
}

export interface PointerEventLike {
  readonly pointerId: number
  readonly pointerType?: string
  readonly clientX: number
  readonly clientY: number
  readonly pressure?: number
  readonly button?: number
  readonly buttons?: number
  readonly shiftKey?: boolean
  readonly altKey?: boolean
  readonly ctrlKey?: boolean
  readonly metaKey?: boolean
  readonly timeStamp?: number
  getCoalescedEvents?: () => readonly PointerEventLike[]
}

export interface RectLike {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}
