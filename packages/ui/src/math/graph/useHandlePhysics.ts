import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DraggablePointSpec, Viewport } from './math'
import { HANDLE_METRICS } from './tokens'

export interface VisualHandleState {
  id: string
  x: number
  y: number
  dotR: number
}

interface HandleTarget {
  id: string
  tx: number
  ty: number
  tDotR: number
  free: boolean
}

interface SpringNode {
  x: number
  y: number
  vx: number
  vy: number
  dotR: number
  vDotR: number
  /** Timestamp until which viscous slow-down stays engaged during separation */
  viscousUntil: number
}

function isFreeHandle(pt: DraggablePointSpec): boolean {
  return (
    pt.direction !== 'horizontal' &&
    pt.direction !== 'vertical' &&
    pt.direction !== 'line'
  )
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function snapshotFromNodes(
  targets: readonly HandleTarget[],
  nodes: Map<string, SpringNode>,
): Record<string, VisualHandleState> {
  const out: Record<string, VisualHandleState> = {}
  for (const t of targets) {
    const node = nodes.get(t.id)
    out[t.id] = node
      ? { id: t.id, x: node.x, y: node.y, dotR: node.dotR }
      : { id: t.id, x: t.tx, y: t.ty, dotR: t.tDotR }
  }
  return out
}

function snapshotFromTargets(
  targets: readonly HandleTarget[],
): Record<string, VisualHandleState> {
  const out: Record<string, VisualHandleState> = {}
  for (const t of targets) {
    out[t.id] = { id: t.id, x: t.tx, y: t.ty, dotR: t.tDotR }
  }
  return out
}

/**
 * 60fps spring-damper physics for BrilliantGraph draggable handles.
 *
 * - Pure render (zero render-time ref mutations), StrictMode-clean.
 * - Immediately short-circuits animations under `prefers-reduced-motion: reduce`.
 * - Normal open-space dragging stays crisp and responsive.
 * - Opt-in merge scenes slow only during the final overlap into one grid point.
 * - Stops RAF immediately when settled (0% idle CPU).
 */
export function useHandlePhysics(
  draggables: readonly DraggablePointSpec[] | undefined,
  vp: Viewport,
  pressedId: string | null,
  dragOffset: { dx: number; dy: number },
  compact: boolean,
  mergeNearbyHandles: boolean,
): Record<string, VisualHandleState> {
  const m = compact ? HANDLE_METRICS.compact : HANDLE_METRICS.regular
  const vpKey = `${vp.width}:${vp.height}:${vp.bounds.xMin}:${vp.bounds.xMax}:${vp.bounds.yMin}:${vp.bounds.yMax}`

  const [reducedMotion, setReducedMotion] = useState<boolean>(prefersReducedMotion)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReducedMotion(mq.matches)
    onChange()
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    return undefined
  }, [])

  const targets = useMemo<HandleTarget[]>(() => {
    const list = draggables ?? []
    return list.map(pt => {
      const isPressed = pressedId === pt.id
      const free = isFreeHandle(pt)
      const tx = vp.toPxX(pt.x) + (isPressed ? dragOffset.dx : 0)
      const ty = vp.toPxY(pt.y) + (isPressed ? dragOffset.dy : 0)
      const baseR = free ? m.dotRadius : 4
      const pressScale = free ? m.pressScaleFree : m.pressScaleDirectional
      const tDotR = isPressed ? baseR * pressScale : baseR
      return { id: pt.id, tx, ty, tDotR, free }
    })
  }, [
    draggables,
    vp,
    pressedId,
    dragOffset.dx,
    dragOffset.dy,
    m.dotRadius,
    m.pressScaleFree,
    m.pressScaleDirectional,
  ])

  const nodesRef = useRef<Map<string, SpringNode>>(new Map())
  const targetsRef = useRef<HandleTarget[]>(targets)
  const rafRef = useRef<number | null>(null)
  const lastTsRef = useRef<number>(0)
  const vpKeyRef = useRef<string>(vpKey)
  const mergeRef = useRef<boolean>(mergeNearbyHandles)
  const mergeDistRef = useRef<number>(m.discRadius * 1.22)

  const [animatedState, setAnimatedState] = useState<{
    vpKey: string
    handles: Record<string, VisualHandleState>
  }>(() => ({
    vpKey,
    handles: snapshotFromTargets(targets),
  }))

  useLayoutEffect(() => {
    targetsRef.current = targets
    mergeRef.current = mergeNearbyHandles
    mergeDistRef.current = m.discRadius * 1.22

    const vpChanged = vpKeyRef.current !== vpKey
    vpKeyRef.current = vpKey

    const cancelLoop = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }

    if (targets.length === 0) {
      cancelLoop()
      nodesRef.current.clear()
      setAnimatedState({ vpKey, handles: {} })
      return
    }

    // Short-circuit spring animation completely under prefers-reduced-motion: reduce
    if (reducedMotion) {
      cancelLoop()
      nodesRef.current.clear()
      for (const t of targets) {
        nodesRef.current.set(t.id, {
          x: t.tx,
          y: t.ty,
          vx: 0,
          vy: 0,
          dotR: t.tDotR,
          vDotR: 0,
          viscousUntil: 0,
        })
      }
      setAnimatedState({ vpKey, handles: snapshotFromTargets(targets) })
      return
    }

    const nowPerf = typeof performance !== 'undefined' ? performance.now() : 0
    const nextIds = new Set(targets.map(t => t.id))

    let immediateChange = vpChanged

    for (const t of targets) {
      const isPressed = pressedId === t.id
      const existing = nodesRef.current.get(t.id)
      if (!existing || vpChanged) {
        nodesRef.current.set(t.id, {
          x: t.tx,
          y: t.ty,
          vx: 0,
          vy: 0,
          dotR: t.tDotR,
          vDotR: 0,
          viscousUntil: 0,
        })
        immediateChange = true
      } else if (isPressed && (!mergeNearbyHandles || nowPerf >= existing.viscousUntil)) {
        // Lock actively dragged handle 1:1 to live target so it never lags behind line or cursor
        if (Math.abs(existing.x - t.tx) > 1e-4 || Math.abs(existing.y - t.ty) > 1e-4) {
          existing.x = t.tx
          existing.y = t.ty
          existing.vx = 0
          existing.vy = 0
          immediateChange = true
        }
      }
    }

    // Remove stale handles
    for (const id of Array.from(nodesRef.current.keys())) {
      if (!nextIds.has(id)) {
        nodesRef.current.delete(id)
        immediateChange = true
      }
    }

    // Detect proximity for opt-in telophase viscous damping
    const mergeDistance = mergeDistRef.current
    const freeTargets = targets.filter(t => t.free)
    if (mergeNearbyHandles && freeTargets.length >= 2) {
      for (let i = 0; i < freeTargets.length; i++) {
        for (let j = i + 1; j < freeTargets.length; j++) {
          const tA = freeTargets[i]!
          const tB = freeTargets[j]!
          const nA = nodesRef.current.get(tA.id)
          const nB = nodesRef.current.get(tB.id)
          if (!nA || !nB) continue
          const curD = Math.hypot(nA.x - nB.x, nA.y - nB.y)
          const tgtD = Math.hypot(tA.tx - tB.tx, tA.ty - tB.ty)
          if (curD < mergeDistance || tgtD < mergeDistance) {
            const until = nowPerf + 380
            nA.viscousUntil = Math.max(nA.viscousUntil, until)
            nB.viscousUntil = Math.max(nB.viscousUntil, until)
          }
        }
      }
    }

    if (immediateChange) {
      setAnimatedState({
        vpKey,
        handles: snapshotFromNodes(targets, nodesRef.current),
      })
    }

    let needsRun = false
    for (const t of targets) {
      const node = nodesRef.current.get(t.id)
      if (!node) continue
      if (
        Math.abs(node.x - t.tx) > 0.08 ||
        Math.abs(node.y - t.ty) > 0.08 ||
        Math.abs(node.dotR - t.tDotR) > 0.04 ||
        Math.abs(node.vx) > 0.4 ||
        Math.abs(node.vy) > 0.4 ||
        Math.abs(node.vDotR) > 0.4
      ) {
        needsRun = true
        break
      }
    }

    if (!needsRun || rafRef.current !== null) return

    lastTsRef.current = nowPerf

    const step = (ts: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (ts - lastTsRef.current) / 1000))
      lastTsRef.current = ts

      let anyMoving = false
      const curTargets = targetsRef.current
      const curMerge = mergeRef.current
      const curMergeDist = mergeDistRef.current

      const minPeerDist = new Map<string, number>()
      if (curMerge) {
        for (let i = 0; i < curTargets.length; i++) {
          const tgtA = curTargets[i]!
          if (!tgtA.free) continue
          const nA = nodesRef.current.get(tgtA.id)
          if (!nA) continue
          let best = Infinity
          for (let j = 0; j < curTargets.length; j++) {
            if (i === j) continue
            const tgtB = curTargets[j]!
            if (!tgtB.free) continue
            const nB = nodesRef.current.get(tgtB.id)
            if (!nB) continue
            const dCur = Math.hypot(nA.x - nB.x, nA.y - nB.y)
            const dTgt = Math.hypot(tgtA.tx - tgtB.tx, tgtA.ty - tgtB.ty)
            best = Math.min(best, dCur, dTgt)
          }
          minPeerDist.set(tgtA.id, best)
        }
      }

      for (const tgt of curTargets) {
        const node = nodesRef.current.get(tgt.id)
        if (!node) continue

        const peerD = minPeerDist.get(tgt.id) ?? Infinity
        const inViscousWindow = ts < node.viscousUntil
        let viscous = 0
        if (curMerge && peerD < curMergeDist) {
          viscous = Math.max(
            0,
            Math.min(1, (curMergeDist - peerD) / curMergeDist),
          )
        }
        if (inViscousWindow) {
          viscous = Math.max(viscous, 0.85)
        }

        const kPos = 540 * (1 - viscous) + 135 * viscous
        const cPos = 44 * (1 - viscous) + 23.2 * viscous

        const ax = (tgt.tx - node.x) * kPos - node.vx * cPos
        const ay = (tgt.ty - node.y) * kPos - node.vy * cPos
        node.vx += ax * dt
        node.vy += ay * dt
        node.x += node.vx * dt
        node.y += node.vy * dt

        // Bouncy Brilliant click spring for the inner nucleus radius
        const kRad = 360
        const cRad = 22.5
        const aRad = (tgt.tDotR - node.dotR) * kRad - node.vDotR * cRad
        node.vDotR += aRad * dt
        node.dotR = Math.max(2, node.dotR + node.vDotR * dt)

        const posStill =
          Math.abs(tgt.tx - node.x) < 0.14 &&
          Math.abs(tgt.ty - node.y) < 0.14 &&
          Math.abs(node.vx) < 0.8 &&
          Math.abs(node.vy) < 0.8
        const radStill =
          Math.abs(tgt.tDotR - node.dotR) < 0.04 && Math.abs(node.vDotR) < 0.4

        if (posStill) {
          node.x = tgt.tx
          node.y = tgt.ty
          node.vx = 0
          node.vy = 0
        }
        if (radStill) {
          node.dotR = tgt.tDotR
          node.vDotR = 0
        }

        if (!posStill || !radStill) {
          anyMoving = true
        }
      }

      setAnimatedState({
        vpKey: vpKeyRef.current,
        handles: snapshotFromNodes(curTargets, nodesRef.current),
      })

      if (anyMoving) {
        rafRef.current = requestAnimationFrame(step)
      } else {
        rafRef.current = null
      }
    }

    rafRef.current = requestAnimationFrame(step)
  }, [targets, vpKey, pressedId, mergeNearbyHandles, m.discRadius, reducedMotion])

  // StrictMode-clean RAF cancellation on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [])

  // Pure derivation for render: under reduced motion or viewport resize, snap immediately
  return useMemo(() => {
    if (reducedMotion || animatedState.vpKey !== vpKey) {
      return snapshotFromTargets(targets)
    }
    const out: Record<string, VisualHandleState> = {}
    for (const t of targets) {
      const existing = animatedState.handles[t.id]
      out[t.id] = existing ?? { id: t.id, x: t.tx, y: t.ty, dotR: t.tDotR }
    }
    return out
  }, [reducedMotion, animatedState, vpKey, targets])
}
