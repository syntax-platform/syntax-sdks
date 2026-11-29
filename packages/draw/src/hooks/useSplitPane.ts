import { useCallback, useState } from 'react'

export type SplitOrientation = 'vertical' | 'horizontal'
export type SplitOrientationMode = SplitOrientation | 'auto'
export type SplitTension = 'none' | 'close' | 'fullscreen'

export interface UseSplitPaneOptions {
  /** Controlled primary pane fraction (0..1). */
  readonly ratio?: number
  /** Uncontrolled initial primary pane fraction (default 0.5). */
  readonly defaultRatio?: number
  readonly onRatioChange?: (ratio: number) => void
  /** Minimum primary pane fraction before fullscreen tension kicks in (default 0.22). */
  readonly minRatio?: number
  /** Maximum primary pane fraction before close tension kicks in (default 0.78). */
  readonly maxRatio?: number
  /** Controlled secondary pane open state. */
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly onOpenChange?: (open: boolean) => void
  /** Controlled secondary pane fullscreen state. */
  readonly fullscreen?: boolean
  readonly defaultFullscreen?: boolean
  readonly onFullscreenChange?: (fullscreen: boolean) => void
  /** Controlled pane flip state (swaps primary & secondary sides). */
  readonly flipped?: boolean
  readonly defaultFlipped?: boolean
  readonly onFlippedChange?: (flipped: boolean) => void
  /** Allow rubber-band snapping to close or fullscreen (default true). */
  readonly allowClose?: boolean
  readonly allowFullscreen?: boolean
}

export interface UseSplitPaneResult {
  readonly ratio: number
  readonly isOpen: boolean
  readonly isFullscreen: boolean
  readonly flipped: boolean
  readonly isDragging: boolean
  readonly tension: SplitTension
  readonly tensionAmount: number
  readonly setRatio: (next: number) => void
  readonly resetRatio: () => void
  readonly setOpen: (next: boolean) => void
  readonly toggleOpen: () => void
  readonly setFullscreen: (next: boolean) => void
  readonly toggleFullscreen: () => void
  readonly setFlipped: (next: boolean) => void
  readonly toggleFlipped: () => void
  readonly beginDrag: () => void
  readonly updateDragPosition: (
    clientPos: number,
    containerStart: number,
    containerSize: number,
  ) => void
  readonly endDrag: () => void
}

const SNAP_BAND = 0.14
const SNAP_COMMIT_THRESHOLD = 0.7

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

/**
 * Headless state hook for a generic split pane with rubber-band tension snap
 * to close or fullscreen, pane flipping, and controlled/uncontrolled support.
 * Zero `localStorage` coupling.
 */
export function useSplitPane(
  options: UseSplitPaneOptions = {},
): UseSplitPaneResult {
  const {
    ratio: controlledRatio,
    defaultRatio = 0.5,
    onRatioChange,
    minRatio = 0.22,
    maxRatio = 0.78,
    open: controlledOpen,
    defaultOpen = true,
    onOpenChange,
    fullscreen: controlledFullscreen,
    defaultFullscreen = false,
    onFullscreenChange,
    flipped: controlledFlipped,
    defaultFlipped = false,
    onFlippedChange,
    allowClose = true,
    allowFullscreen = true,
  } = options

  const [uncontrolledRatio, setUncontrolledRatio] = useState(defaultRatio)
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen)
  const [uncontrolledFullscreen, setUncontrolledFullscreen] =
    useState(defaultFullscreen)
  const [uncontrolledFlipped, setUncontrolledFlipped] = useState(defaultFlipped)

  const [isDragging, setIsDragging] = useState(false)
  const [tension, setTension] = useState<SplitTension>('none')
  const [tensionAmount, setTensionAmount] = useState(0)

  const ratio = controlledRatio ?? uncontrolledRatio
  const isOpen = controlledOpen ?? uncontrolledOpen
  const isFullscreen = controlledFullscreen ?? uncontrolledFullscreen
  const flipped = controlledFlipped ?? uncontrolledFlipped

  const setRatio = useCallback(
    (next: number) => {
      const clamped = clamp(next, minRatio, maxRatio)
      if (controlledRatio === undefined) {
        setUncontrolledRatio(clamped)
      }
      onRatioChange?.(clamped)
    },
    [controlledRatio, minRatio, maxRatio, onRatioChange],
  )

  const resetRatio = useCallback(() => {
    setRatio(defaultRatio)
  }, [defaultRatio, setRatio])

  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) {
        setUncontrolledOpen(next)
      }
      onOpenChange?.(next)
      if (!next && isFullscreen) {
        if (controlledFullscreen === undefined) {
          setUncontrolledFullscreen(false)
        }
        onFullscreenChange?.(false)
      }
    },
    [
      controlledOpen,
      onOpenChange,
      isFullscreen,
      controlledFullscreen,
      onFullscreenChange,
    ],
  )

  const toggleOpen = useCallback(() => setOpen(!isOpen), [isOpen, setOpen])

  const setFullscreen = useCallback(
    (next: boolean) => {
      if (controlledFullscreen === undefined) {
        setUncontrolledFullscreen(next)
      }
      onFullscreenChange?.(next)
      if (next && !isOpen) {
        if (controlledOpen === undefined) {
          setUncontrolledOpen(true)
        }
        onOpenChange?.(true)
      }
    },
    [
      controlledFullscreen,
      onFullscreenChange,
      isOpen,
      controlledOpen,
      onOpenChange,
    ],
  )

  const toggleFullscreen = useCallback(
    () => setFullscreen(!isFullscreen),
    [isFullscreen, setFullscreen],
  )

  const setFlipped = useCallback(
    (next: boolean) => {
      if (controlledFlipped === undefined) {
        setUncontrolledFlipped(next)
      }
      onFlippedChange?.(next)
    },
    [controlledFlipped, onFlippedChange],
  )

  const toggleFlipped = useCallback(
    () => setFlipped(!flipped),
    [flipped, setFlipped],
  )

  const beginDrag = useCallback(() => {
    setIsDragging(true)
    setTension('none')
    setTensionAmount(0)
  }, [])

  const updateDragPosition = useCallback(
    (clientPos: number, containerStart: number, containerSize: number) => {
      if (containerSize <= 0) return
      const posFrac = (clientPos - containerStart) / containerSize
      const rawPrimary = flipped ? 1 - posFrac : posFrac

      // If currently fullscreen, dragging away from the primary edge restores the split
      if (isFullscreen) {
        if (rawPrimary >= minRatio * 0.65) {
          setFullscreen(false)
          setRatio(clamp(rawPrimary, minRatio, maxRatio))
        }
        return
      }

      if (allowClose && rawPrimary > maxRatio) {
        const over = rawPrimary - maxRatio
        const t = clamp(over / SNAP_BAND, 0, 1)
        // Subtle rubber-band give beyond maxRatio
        setRatio(maxRatio)
        setTension('close')
        setTensionAmount(t)
        return
      }

      if (allowFullscreen && rawPrimary < minRatio) {
        const under = minRatio - rawPrimary
        const t = clamp(under / SNAP_BAND, 0, 1)
        setRatio(minRatio)
        setTension('fullscreen')
        setTensionAmount(t)
        return
      }

      setTension('none')
      setTensionAmount(0)
      setRatio(rawPrimary)
    },
    [
      flipped,
      isFullscreen,
      minRatio,
      maxRatio,
      allowClose,
      allowFullscreen,
      setFullscreen,
      setRatio,
    ],
  )

  const endDrag = useCallback(() => {
    setIsDragging(false)
    if (tension === 'close' && tensionAmount >= SNAP_COMMIT_THRESHOLD) {
      setOpen(false)
      setRatio(defaultRatio)
    } else if (
      tension === 'fullscreen' &&
      tensionAmount >= SNAP_COMMIT_THRESHOLD
    ) {
      setFullscreen(true)
    }
    setTension('none')
    setTensionAmount(0)
  }, [tension, tensionAmount, setOpen, setRatio, defaultRatio, setFullscreen])

  return {
    ratio,
    isOpen,
    isFullscreen,
    flipped,
    isDragging,
    tension,
    tensionAmount,
    setRatio,
    resetRatio,
    setOpen,
    toggleOpen,
    setFullscreen,
    toggleFullscreen,
    setFlipped,
    toggleFlipped,
    beginDrag,
    updateDragPosition,
    endDrag,
  }
}
