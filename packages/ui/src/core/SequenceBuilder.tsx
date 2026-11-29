import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { InlineNote } from './Primitives'
import {
  shouldIgnoreShortcut,
  usePrefersReducedMotion,
  type EvaluationState,
} from './types'

export interface SequenceBlock {
  id: string
  label: ReactNode
  /** Plain-text description used for accessible labels and screen-reader announcements. */
  plainText?: string
}

export interface ValidSequence {
  steps: readonly string[]
  label?: string
}

export interface SequenceBuilderProps {
  pool: readonly SequenceBlock[]
  chosen: readonly string[]
  expectedSlots: number
  validSequences?: readonly ValidSequence[]
  /** When true, grows slots dynamically without revealing exact step count. */
  dynamicSlots?: boolean
  /** When true, suppresses per-row match/mismatch marks on retries. */
  hideRowHints?: boolean
  /** Enables optional hide-tiles recall toggle. */
  allowSelfTest?: boolean
  defaultSelfTest?: boolean
  selfTestPrompt?: ReactNode
  evaluation?: EvaluationState
  feedback?: ReactNode
  active?: boolean
  emptySlotHint?: string
  ariaLabel?: string
  onChange: (next: string[]) => void
  onSound?: (cue: 'drag-started' | 'drag-released') => void
  className?: string
}

type Source = { kind: 'bank' | 'line'; index: number }
type Point = { x: number; y: number }
type Box = Point & { width: number; height: number }
type Move = { blockId: string; source: Source; from: Box; to: Box }
type Gesture = {
  kind: 'pressed' | 'dragging'
  source: Source
  blockId: string
  start: Point
  point: Point
  box: Box
  pointerId: number
  targets: { source: Source; rect: Box }[]
}
type Settling = {
  kind: 'settling'
  moves: Move[]
  next: (string | null)[]
  started: boolean
  destination: Source | null
}
type Transient = Gesture | Settling | null

const keyOf = (source: Source) => `${source.kind}-${source.index}`
const sameSource = (a: Source, b: Source) => a.kind === b.kind && a.index === b.index

function textForBlock(block: SequenceBlock): string {
  if (block.plainText) return block.plainText
  if (typeof block.label === 'string' || typeof block.label === 'number') {
    return String(block.label)
  }
  return block.id
}

function RowMark({ kind }: { kind: 'success' | 'match' | 'mismatch' }) {
  return (
    <div className="sx-ui-seq-row-mark" data-kind={kind} aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <path
          fill="currentColor"
          d={
            kind === 'mismatch'
              ? 'M6 4.62069L2.37931 1L1 2.37931L4.62069 6L1 9.62069L2.37931 11L6 7.37931L9.62069 11L11 9.62069L7.37931 6L11 2.37931L9.62069 1L6 4.62069Z'
              : 'M12 3.00002L10.5882 1.58826L4.58824 7.58826L1.41176 4.41178L0 5.82354L4.58827 10.4117L12 3.00002Z'
          }
        />
      </svg>
    </div>
  )
}

function DragGrip() {
  return (
    <svg
      width="12"
      height="14"
      viewBox="0 0 12 14"
      fill="none"
      className="sx-ui-seq-grip"
      aria-hidden="true"
    >
      <circle cx="3.5" cy="3" r="1.25" fill="currentColor" />
      <circle cx="8.5" cy="3" r="1.25" fill="currentColor" />
      <circle cx="3.5" cy="7" r="1.25" fill="currentColor" />
      <circle cx="8.5" cy="7" r="1.25" fill="currentColor" />
      <circle cx="3.5" cy="11" r="1.25" fill="currentColor" />
      <circle cx="8.5" cy="11" r="1.25" fill="currentColor" />
    </svg>
  )
}

function ChevronIcon({ dir }: { dir: 'up' | 'down' }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d={dir === 'up' ? 'M2.5 7.5L6 4L9.5 7.5' : 'M2.5 4.5L6 8L9.5 4.5'}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function RemoveIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function SequenceBuilder({
  pool,
  chosen,
  expectedSlots,
  validSequences,
  dynamicSlots = false,
  hideRowHints = false,
  allowSelfTest = false,
  defaultSelfTest = false,
  selfTestPrompt = 'Talk through your sequence first, then reveal the tiles to assemble and check your order.',
  evaluation = 'idle',
  feedback,
  active = true,
  emptySlotHint = 'Drag or tap a step below',
  ariaLabel = 'Ordered sequence builder',
  onChange,
  onSound,
  className = '',
}: SequenceBuilderProps) {
  const locked = evaluation !== 'idle'
  const reducedMotion = usePrefersReducedMotion()

  const slotCount = dynamicSlots
    ? Math.min(pool.length, Math.max(2, chosen.length + (locked ? 0 : 1)))
    : Math.max(
        expectedSlots,
        chosen.length,
        ...(validSequences?.map(vp => vp.steps.length) ?? [expectedSlots]),
      )

  const makeInitialSlots = (ids: readonly string[], count: number): (string | null)[] => {
    const arr: (string | null)[] = Array(count).fill(null)
    for (let i = 0; i < Math.min(ids.length, count); i++) {
      arr[i] = ids[i] ?? null
    }
    return arr
  }

  const rootRef = useRef<HTMLDivElement>(null)
  const [slots, setSlots] = useState<(string | null)[]>(() => makeInitialSlots(chosen, slotCount))
  const slotsRef = useRef(slots)
  slotsRef.current = slots

  const [transient, setTransient] = useState<Transient>(null)
  const [tilesHidden, setTilesHidden] = useState<boolean>(allowSelfTest && defaultSelfTest)
  const [announcement, setAnnouncement] = useState<string>('')
  const transientRef = useRef<Transient>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const generationRef = useRef(0)

  useEffect(() => {
    setTilesHidden(allowSelfTest && defaultSelfTest)
  }, [allowSelfTest, defaultSelfTest, pool])

  const blockById = (id: string | null): SequenceBlock | null =>
    id ? pool.find(b => b.id === id) ?? null : null
  const bankIndexOf = (id: string) => pool.findIndex(b => b.id === id)

  const changeTransient = (value: Transient) => {
    transientRef.current = value
    setTransient(value)
  }

  const cancelEdit = () => {
    generationRef.current += 1
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    changeTransient(null)
  }

  useEffect(() => {
    const compacted = slotsRef.current.filter((x): x is string => x !== null)
    const same =
      compacted.length === chosen.length && compacted.every((id, i) => id === chosen[i])
    if (!same || slotsRef.current.length !== slotCount) {
      cancelEdit()
      const next = makeInitialSlots(chosen, slotCount)
      slotsRef.current = next
      setSlots(next)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, slotCount, pool])

  useEffect(() => {
    return () => {
      generationRef.current += 1
      if (timerRef.current !== null) clearTimeout(timerRef.current)
    }
  }, [])

  const measureBox = (source: Source): Box | null => {
    const root = rootRef.current
    if (!root) return null
    const origin = root.getBoundingClientRect()
    const node = root.querySelector<HTMLElement>(`[data-seq-location="${keyOf(source)}"]`)
    if (!node) return null
    const rect = node.getBoundingClientRect()
    return {
      x: rect.x - origin.x,
      y: rect.y - origin.y,
      width: rect.width,
      height: rect.height,
    }
  }

  const localPoint = (clientX: number, clientY: number): Point => {
    const root = rootRef.current
    if (!root) return { x: 0, y: 0 }
    const rect = root.getBoundingClientRect()
    return { x: clientX - rect.x, y: clientY - rect.y }
  }

  const commitSlots = (next: (string | null)[], liveMessage?: string) => {
    slotsRef.current = next
    setSlots(next)
    if (liveMessage) setAnnouncement(liveMessage)
    onChange(next.filter((x): x is string => x !== null))
  }

  const focusLineSlot = (index: number) => {
    requestAnimationFrame(() => {
      const tile = rootRef.current?.querySelector<HTMLElement>(
        `[data-seq-location="line-${index}"] [data-seq-tile]`,
      )
      tile?.focus()
    })
  }

  const moveSlot = (index: number, delta: -1 | 1) => {
    if (locked) return
    const targetIdx = index + delta
    if (targetIdx < 0 || targetIdx >= slotsRef.current.length) return
    const cur = [...slotsRef.current]
    const movingId = cur[index]
    if (!movingId) return
    const swapped = cur[targetIdx] ?? null
    cur[targetIdx] = movingId
    cur[index] = swapped
    const block = blockById(movingId)
    onSound?.('drag-released')
    commitSlots(
      cur,
      block ? `Moved "${textForBlock(block)}" to position ${targetIdx + 1} of ${cur.length}.` : undefined,
    )
    focusLineSlot(targetIdx)
  }

  const removeSlot = (index: number) => {
    if (locked) return
    const cur = [...slotsRef.current]
    const removedId = cur[index]
    if (!removedId) return
    cur[index] = null
    const block = blockById(removedId)
    onSound?.('drag-released')
    commitSlots(cur, block ? `Removed "${textForBlock(block)}" from position ${index + 1}.` : undefined)
  }

  const addBlock = (block: SequenceBlock) => {
    if (locked) return
    const cur = [...slotsRef.current]
    const emptyIdx = cur.indexOf(null)
    if (emptyIdx < 0) return
    cur[emptyIdx] = block.id
    onSound?.('drag-released')
    commitSlots(cur, `Placed "${textForBlock(block)}" at position ${emptyIdx + 1}.`)
  }

  const settle = (gesture: Gesture, destination: Source) => {
    const from = gesture.source
    const next = [...slotsRef.current]
    const measured = (source: Source): Box | null =>
      gesture.targets.find(t => sameSource(t.source, source))?.rect ?? measureBox(source)

    const homeIndex = bankIndexOf(gesture.blockId)
    const home: Source = { kind: 'bank', index: Math.max(0, homeIndex) }
    const to: Source = destination.kind === 'bank' ? home : destination
    const moves: Move[] = []

    if (from.kind === 'line' && to.kind === 'line' && from.index !== to.index) {
      const dir = to.index > from.index ? 1 : -1
      for (let i = from.index; i !== to.index; i += dir) {
        const shiftedId = next[i + dir] ?? null
        next[i] = shiftedId
        if (shiftedId) {
          const sFrom = measured({ kind: 'line', index: i + dir })
          const sTo = measured({ kind: 'line', index: i })
          if (sFrom && sTo) {
            moves.push({
              blockId: shiftedId,
              source: { kind: 'line', index: i + dir },
              from: sFrom,
              to: sTo,
            })
          }
        }
      }
      next[to.index] = gesture.blockId
    } else {
      if (from.kind === 'line') {
        next[from.index] = null
      }
      if (to.kind === 'line') {
        const displaced = next[to.index] ?? null
        if (displaced !== null && displaced !== gesture.blockId) {
          const returnTo: Source = { kind: 'bank', index: Math.max(0, bankIndexOf(displaced)) }
          const dispFrom = measured(to)
          const dispTo = measured(returnTo)
          if (dispFrom && dispTo) {
            moves.push({ blockId: displaced, source: to, from: dispFrom, to: dispTo })
          }
        }
        next[to.index] = gesture.blockId
      }
    }

    const fromBox: Box = { ...gesture.box }
    if (gesture.kind === 'dragging') {
      fromBox.x += gesture.point.x - gesture.start.x
      fromBox.y += gesture.point.y - gesture.start.y - 8
    }
    const toBox = measured(to)
    if (toBox) {
      moves.push({ blockId: gesture.blockId, source: from, from: fromBox, to: toBox })
    }

    const block = blockById(gesture.blockId)
    const liveMsg = block
      ? to.kind === 'line'
        ? `Placed "${textForBlock(block)}" at position ${to.index + 1}.`
        : `Returned "${textForBlock(block)}" to the bank.`
      : undefined

    onSound?.('drag-released')

    if (moves.length === 0 || reducedMotion) {
      changeTransient(null)
      commitSlots(next, liveMsg)
      return
    }

    const token = ++generationRef.current
    changeTransient({
      kind: 'settling',
      moves,
      next,
      started: false,
      destination: gesture.kind === 'dragging' ? to : null,
    })

    timerRef.current = setTimeout(() => {
      if (token !== generationRef.current) return
      timerRef.current = null
      changeTransient(null)
      commitSlots(next, liveMsg)
    }, 220)
  }

  const press = (event: ReactPointerEvent, source: Source, blockId: string) => {
    if (!active || locked || transientRef.current || event.button !== 0) return
    if ((event.target as HTMLElement | null)?.closest('button')) return
    event.preventDefault()

    const point =
      event.pointerType === 'mouse'
        ? localPoint(Math.floor(event.clientX), Math.floor(event.clientY))
        : localPoint(event.clientX, event.clientY)
    const rect = event.currentTarget.getBoundingClientRect()
    const origin = rootRef.current?.getBoundingClientRect()
    if (!origin) return

    const sources: Source[] = [
      ...pool.map((_, index) => ({ kind: 'bank' as const, index })),
      ...slotsRef.current.map((_, index) => ({ kind: 'line' as const, index })),
    ]
    const targets: { source: Source; rect: Box }[] = []
    for (const s of sources) {
      const b = measureBox(s)
      if (b) targets.push({ source: s, rect: b })
    }

    changeTransient({
      kind: 'pressed',
      source,
      blockId,
      start: point,
      point,
      targets,
      pointerId: event.pointerId,
      box: {
        x: rect.x - origin.x,
        y: rect.y - origin.y,
        width: rect.width,
        height: rect.height,
      },
    })
  }

  const dropTarget = (gesture: Gesture): Source | null => {
    const tile: Box = {
      ...gesture.box,
      x: gesture.box.x + gesture.point.x - gesture.start.x,
      y: gesture.box.y + gesture.point.y - gesture.start.y,
    }
    let best: Source | null = null
    let bestArea = 0
    for (const { source, rect } of gesture.targets) {
      const overlapW = Math.max(
        0,
        Math.min(tile.x + tile.width, rect.x + rect.width) - Math.max(tile.x, rect.x),
      )
      const overlapH = Math.max(
        0,
        Math.min(tile.y + tile.height, rect.y + rect.height) - Math.max(tile.y, rect.y),
      )
      const area = overlapW * overlapH
      if (area > bestArea) {
        bestArea = area
        best = source
      }
    }
    return best
  }

  const pointerHandlersRef = useRef({
    move: (_event: PointerEvent) => {},
    up: (_event: PointerEvent) => {},
    cancel: (_event: PointerEvent) => {},
  })

  pointerHandlersRef.current = {
    move: (event: PointerEvent) => {
      const state = transientRef.current
      if (!state || state.kind === 'settling' || state.pointerId !== event.pointerId) return
      const point = localPoint(event.clientX, event.clientY)
      const distance = Math.hypot(point.x - state.start.x, point.y - state.start.y)
      const kind = state.kind === 'dragging' || distance > 5 ? 'dragging' : 'pressed'
      changeTransient({ ...state, kind, point })
      if (state.kind === 'pressed' && kind === 'dragging') {
        onSound?.('drag-started')
      }
    },
    up: (event: PointerEvent) => {
      const state = transientRef.current
      if (!state || state.kind === 'settling' || state.pointerId !== event.pointerId) return
      const gesture: Gesture = { ...state, point: localPoint(event.clientX, event.clientY) }

      if (state.kind === 'dragging') {
        const target = dropTarget(gesture)
        if (target) {
          settle(gesture, target)
        } else if (state.source.kind === 'line') {
          settle(gesture, { kind: 'bank', index: Math.max(0, bankIndexOf(state.blockId)) })
        } else {
          changeTransient(null)
        }
        return
      }

      if (state.source.kind === 'line') {
        settle(gesture, { kind: 'bank', index: Math.max(0, bankIndexOf(state.blockId)) })
        return
      }
      const firstEmpty = slotsRef.current.indexOf(null)
      if (firstEmpty < 0) {
        cancelEdit()
        return
      }
      settle(gesture, { kind: 'line', index: firstEmpty })
    },
    cancel: (event: PointerEvent) => {
      const state = transientRef.current
      if (state && state.kind !== 'settling' && state.pointerId === event.pointerId) cancelEdit()
    },
  }

  useEffect(() => {
    if (!active) {
      if (transientRef.current && transientRef.current.kind !== 'settling') cancelEdit()
      return
    }
    const onMove = (e: PointerEvent) => pointerHandlersRef.current.move(e)
    const onUp = (e: PointerEvent) => pointerHandlersRef.current.up(e)
    const onCancel = (e: PointerEvent) => pointerHandlersRef.current.cancel(e)
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('pointercancel', onCancel)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointercancel', onCancel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  useLayoutEffect(() => {
    const pending = transientRef.current
    if (!active || pending?.kind !== 'settling' || pending.started) return
    const root = rootRef.current
    if (root) {
      for (const node of root.querySelectorAll('.sx-ui-seq-settling')) {
        void getComputedStyle(node).transform
      }
    }
    const token = generationRef.current
    const frame = requestAnimationFrame(() => {
      if (token === generationRef.current && transientRef.current === pending) {
        changeTransient({ ...pending, started: true })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [active, transient])

  useEffect(() => {
    if (!active || locked || tilesHidden) return
    const onKey = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        transientRef.current ||
        shouldIgnoreShortcut(e.target)
      ) {
        return
      }
      const n = Number(e.key)
      if (Number.isInteger(n) && n >= 1 && n <= pool.length) {
        e.preventDefault()
        const block = pool[n - 1]
        if (!block) return
        const cur = [...slotsRef.current]
        const existingIdx = cur.indexOf(block.id)
        if (existingIdx >= 0) {
          cur[existingIdx] = null
          onSound?.('drag-released')
          commitSlots(cur, `Removed "${textForBlock(block)}" from position ${existingIdx + 1}.`)
        } else {
          const emptyIdx = cur.indexOf(null)
          if (emptyIdx >= 0) {
            cur[emptyIdx] = block.id
            onSound?.('drag-released')
            commitSlots(cur, `Placed "${textForBlock(block)}" at position ${emptyIdx + 1}.`)
          }
        }
      } else if (e.key === 'Backspace') {
        const cur = [...slotsRef.current]
        for (let i = cur.length - 1; i >= 0; i--) {
          if (cur[i] !== null) {
            e.preventDefault()
            const removed = blockById(cur[i]!)
            cur[i] = null
            onSound?.('drag-released')
            commitSlots(
              cur,
              removed ? `Removed "${textForBlock(removed)}" from position ${i + 1}.` : undefined,
            )
            break
          }
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, locked, tilesHidden, pool])

  const closestSequence = (() => {
    if (!validSequences || validSequences.length === 0) return null
    const placedIds = slots.filter((x): x is string => x !== null)
    let best = validSequences[0]!
    let bestScore = -1
    for (const seq of validSequences) {
      const score = seq.steps.filter(s => placedIds.includes(s)).length
      if (score > bestScore) {
        bestScore = score
        best = seq
      }
    }
    return best
  })()

  const rowMark = (index: number): 'success' | 'match' | 'mismatch' | null => {
    if (evaluation === 'idle') return null
    const id = slots[index]
    if (!id) return null
    if (evaluation === 'correct') return 'success'
    if (hideRowHints) return null
    const compactedIndex = slots.slice(0, index).filter(Boolean).length
    if (closestSequence && closestSequence.steps[compactedIndex] === id) return 'match'
    return 'mismatch'
  }

  const moves: Move[] = transient?.kind === 'settling' ? transient.moves : []
  const isMoving = (source: Source) =>
    moves.some(m => sameSource(m.source, source)) ||
    (transient?.kind === 'dragging' && sameSource(transient.source, source))

  const destination =
    transient?.kind === 'dragging'
      ? dropTarget(transient)
      : transient?.kind === 'settling'
        ? transient.destination
        : null

  const isSelectedDest = (source: Source) => Boolean(destination && sameSource(source, destination))
  const placedSet = new Set(slots.filter((x): x is string => x !== null))

  return (
    <div
      ref={rootRef}
      className={['sx-ui-seq-root', className].filter(Boolean).join(' ')}
      data-syntax-ui="sequence-builder"
    >
      <span className="sx-ui-sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>

      <div className="sx-ui-seq-shell">
        <div className="sx-ui-seq-editor" role="region" aria-label={ariaLabel}>
          <div className="sx-ui-seq-lines">
            <div className="sx-ui-seq-numbers" aria-hidden="true">
              {slots.map((_, index) => {
                const mark = rowMark(index)
                return (
                  <div
                    key={index}
                    className="sx-ui-seq-num"
                    data-feedback={mark ?? undefined}
                  >
                    <span className={mark ? 'is-hidden' : undefined}>{index + 1}</span>
                    {mark && <RowMark kind={mark} />}
                  </div>
                )
              })}
            </div>

            <div className="sx-ui-seq-slots">
              {slots.map((blockId, index) => {
                const source: Source = { kind: 'line', index }
                const block = blockById(blockId)
                const selected = isSelectedDest(source)
                const moving = isMoving(source)
                const isNextEmpty = !block && index === slots.indexOf(null) && !locked && !transient
                const shiftTransform = (() => {
                  if (
                    !reducedMotion &&
                    transient?.kind === 'dragging' &&
                    transient.source.kind === 'line' &&
                    destination?.kind === 'line' &&
                    transient.source.index !== destination.index
                  ) {
                    const fromIdx = transient.source.index
                    const toIdx = destination.index
                    const stepY = (transient.box.height || 44) + 10
                    if (fromIdx < toIdx && index > fromIdx && index <= toIdx) {
                      return `translateY(${-stepY}px)`
                    }
                    if (fromIdx > toIdx && index >= toIdx && index < fromIdx) {
                      return `translateY(${stepY}px)`
                    }
                  }
                  return 'translateY(0px)'
                })()

                return (
                  <div
                    key={index}
                    className="sx-ui-seq-slot"
                    data-seq-location={keyOf(source)}
                  >
                    {block ? (
                      <>
                        {!locked && (
                          <div
                            className="sx-ui-seq-backdrop"
                            data-selected={selected ? 'true' : undefined}
                          />
                        )}
                        <div
                          className="sx-ui-seq-tile"
                          data-seq-tile="true"
                          data-read-only={locked ? 'true' : 'false'}
                          style={{
                            opacity: moving
                              ? 0
                              : selected &&
                                  transient?.kind === 'dragging' &&
                                  transient.source.kind !== 'line'
                                ? 0.45
                                : 1,
                            transform: shiftTransform,
                          }}
                          role={locked ? undefined : 'button'}
                          tabIndex={locked ? undefined : 0}
                          aria-label={
                            locked
                              ? `Position ${index + 1}: ${textForBlock(block)}`
                              : `Position ${index + 1}: ${textForBlock(block)}. Press Alt+Up or Alt+Down to reorder, or Enter to remove.`
                          }
                          onPointerDown={e => press(e, source, block.id)}
                          onKeyDown={e => {
                            if (locked) return
                            if (e.altKey && e.key === 'ArrowUp') {
                              e.preventDefault()
                              moveSlot(index, -1)
                            } else if (e.altKey && e.key === 'ArrowDown') {
                              e.preventDefault()
                              moveSlot(index, 1)
                            } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'Delete') {
                              e.preventDefault()
                              removeSlot(index)
                            }
                          }}
                          title={locked ? undefined : 'Drag to reorder, Alt+Arrows to move, or tap to remove'}
                        >
                          <div className="sx-ui-seq-tile-face">
                            {!locked && <DragGrip />}
                            <span className="sx-ui-seq-tile-label">{block.label}</span>
                            {!locked && (
                              <span className="sx-ui-seq-tile-controls">
                                <button
                                  type="button"
                                  className="sx-ui-seq-ctrl-btn"
                                  disabled={index === 0}
                                  aria-label={`Move "${textForBlock(block)}" up`}
                                  onClick={e => {
                                    e.stopPropagation()
                                    moveSlot(index, -1)
                                  }}
                                >
                                  <ChevronIcon dir="up" />
                                </button>
                                <button
                                  type="button"
                                  className="sx-ui-seq-ctrl-btn"
                                  disabled={index === slots.length - 1}
                                  aria-label={`Move "${textForBlock(block)}" down`}
                                  onClick={e => {
                                    e.stopPropagation()
                                    moveSlot(index, 1)
                                  }}
                                >
                                  <ChevronIcon dir="down" />
                                </button>
                                <button
                                  type="button"
                                  className="sx-ui-seq-ctrl-btn"
                                  aria-label={`Remove "${textForBlock(block)}"`}
                                  onClick={e => {
                                    e.stopPropagation()
                                    removeSlot(index)
                                  }}
                                >
                                  <RemoveIcon />
                                </button>
                              </span>
                            )}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div
                        className="sx-ui-seq-empty"
                        data-selected={selected ? 'true' : undefined}
                      >
                        {isNextEmpty ? emptySlotHint : ''}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {!locked && (
        <div className="sx-ui-seq-bank-region">
          <div className="sx-ui-seq-helper-bar">
            <span className="sx-ui-seq-helper-hint">
              {tilesHidden
                ? 'Recall mode: outline your steps first, then reveal the tiles.'
                : 'Drag or tap tiles in order (keys 1–9, Alt+Arrows to reorder).'}
            </span>
            {allowSelfTest && (
              <button
                type="button"
                className="sx-ui-seq-self-test-toggle"
                aria-pressed={tilesHidden}
                data-active={tilesHidden ? 'true' : undefined}
                onClick={() => setTilesHidden(v => !v)}
              >
                {tilesHidden ? 'Show tiles' : 'Hide tiles (self-test)'}
              </button>
            )}
          </div>

          {tilesHidden ? (
            <div className="sx-ui-seq-veil">
              <p>{selfTestPrompt}</p>
              <button
                type="button"
                className="sx-ui-btn is-secondary is-sm"
                onClick={() => setTilesHidden(false)}
              >
                Reveal tiles &amp; build
              </button>
            </div>
          ) : (
            <div className="sx-ui-seq-bank">
              {pool.map((block, index) => {
                const source: Source = { kind: 'bank', index }
                const isPlaced = placedSet.has(block.id)
                const moving = isMoving(source)
                const selected = isSelectedDest(source)
                return (
                  <div
                    key={block.id}
                    className="sx-ui-seq-bank-slot"
                    data-seq-location={keyOf(source)}
                    data-used={isPlaced ? 'true' : undefined}
                    data-selected={selected ? 'true' : undefined}
                  >
                    <div className="sx-ui-seq-bank-ghost" aria-hidden="true">
                      <span className="sx-ui-seq-tile-num">{index + 1}</span>
                      <span>{block.label}</span>
                    </div>
                    {!isPlaced && (
                      <div
                        className="sx-ui-seq-tile sx-ui-seq-bank-tile"
                        role="button"
                        tabIndex={0}
                        aria-label={`Add item ${index + 1}: ${textForBlock(block)}`}
                        data-read-only="false"
                        style={{ opacity: moving ? 0 : 1 }}
                        onPointerDown={e => press(e, source, block.id)}
                        onKeyDown={e => {
                          if (e.key !== 'Enter' && e.key !== ' ') return
                          e.preventDefault()
                          addBlock(block)
                        }}
                      >
                        <div className="sx-ui-seq-tile-face">
                          <span className="sx-ui-seq-tile-num">{index + 1}</span>
                          <span className="sx-ui-seq-tile-label">{block.label}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {moves.map((move, idx) => {
        const block = blockById(move.blockId)
        if (!block) return null
        return (
          <div
            key={`${generationRef.current}-${idx}`}
            className="sx-ui-seq-floating sx-ui-seq-settling"
            data-started={transient?.kind === 'settling' && transient.started ? 'true' : undefined}
            style={
              {
                left: move.to.x,
                top: move.to.y,
                width: move.from.width,
                '--move-x': `${move.from.x - move.to.x}px`,
                '--move-y': `${move.from.y - move.to.y}px`,
              } as CSSProperties
            }
          >
            <div className="sx-ui-seq-tile-face">
              <DragGrip />
              <span className="sx-ui-seq-tile-label">{block.label}</span>
            </div>
          </div>
        )
      })}

      {transient?.kind === 'dragging' &&
        (() => {
          const block = blockById(transient.blockId)
          if (!block) return null
          return (
            <div
              className="sx-ui-seq-floating is-dragging"
              style={{
                left: transient.box.x + transient.point.x - transient.start.x,
                top: transient.box.y + transient.point.y - transient.start.y - 8,
                width: transient.box.width,
              }}
            >
              <div className="sx-ui-seq-tile-face">
                <DragGrip />
                <span className="sx-ui-seq-tile-label">{block.label}</span>
              </div>
            </div>
          )
        })()}

      {feedback && evaluation !== 'idle' && (
        <InlineNote tone={evaluation === 'correct' ? 'correct' : 'hint'}>
          {feedback}
        </InlineNote>
      )}
    </div>
  )
}

export const PlanBuilder = SequenceBuilder
export type PlanBlock = SequenceBlock
export type ValidPlan = ValidSequence
export type PlanBuilderProps = SequenceBuilderProps
