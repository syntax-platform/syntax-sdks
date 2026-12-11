// Types
export type {
  BuiltinBackground,
  DrawBackground,
  DrawBounds,
  DrawCamera,
  DrawDocument,
  DrawEngineOptions,
  DrawEngineSnapshot,
  DrawKeyInput,
  DrawLayerContext,
  DrawPointerInput,
  DrawSoundEvent,
  DrawStroke,
  DrawTheme,
  DrawTool,
  DrawToolContext,
  EraserCursorState,
  EraserMode,
  ExportOptions,
  InkColor,
  PalmRejectionMode,
  PointerEventLike,
  RectLike,
  SemanticInkColor,
  StrokePoint,
  StrokeToolKind,
} from './types'

// Engine
export {
  DrawEngine,
  createEmptyDocument,
  deserializeDocument,
  serializeDocument,
} from './engine/DrawEngine'
export { exportDocumentToPng, exportDocumentToSvg } from './engine/export'
export {
  boundsIntersect,
  buildHighlighterPath,
  buildLineCapsulePath,
  buildPenPath,
  computeDocumentBounds,
  computeStrokeBounds,
  getStrokeBounds,
  getStrokePath,
  getSvgPathFromStroke,
  getViewportWorldBounds,
  hitTestStroke,
  pointToSegmentDistSq,
  segmentToSegmentDistSq,
  snapLineEndpoint,
  splitStrokeBySegment,
} from './engine/geometry'
export { HistoryStack } from './engine/history'
export {
  isSemanticColor,
  PAPER_SURFACES,
  resolveInkColor,
  SEMANTIC_COLOR_LABELS,
  SEMANTIC_COLORS,
  SEMANTIC_PALETTE,
} from './engine/palette'
export {
  defaultTools,
  eraserTool,
  highlighterTool,
  lineTool,
  panTool,
  penTool,
} from './engine/tools'

// Hooks
export {
  useDrawEngine,
  type UseDrawEngineOptions,
  type UseDrawEngineResult,
} from './hooks/useDrawEngine'
export {
  useSplitPane,
  type SplitOrientation,
  type SplitOrientationMode,
  type SplitTension,
  type UseSplitPaneOptions,
  type UseSplitPaneResult,
} from './hooks/useSplitPane'

// Components
export { BrushDrawer, type BrushDrawerProps } from './components/BrushDrawer'
export { DrawCanvas, type DrawCanvasProps } from './components/DrawCanvas'
export {
  DrawWorkspace,
  type DrawWorkspaceProps,
} from './components/DrawWorkspace'
export { DrawWorkspaceToggle, type DrawWorkspaceToggleProps } from './components/DrawWorkspaceToggle'
export {
  PaperBackground,
  type PaperBackgroundProps,
} from './components/PaperBackground'
export {
  angleToRadialIndex,
  BuiltinToolIcon,
  DEFAULT_RADIAL_ITEMS,
  RADIAL_DEADZONE,
  RadialMenu,
  useRadialMenu,
  type RadialMenuItem,
  type RadialMenuProps,
  type RadialMenuState,
  type UseRadialMenuOptions,
} from './components/RadialMenu'
export {
  SplitPane,
  type SplitPaneLabels,
  type SplitPaneProps,
} from './components/SplitPane'
