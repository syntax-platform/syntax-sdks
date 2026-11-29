import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Sema,
  type SemaExpressionName,
  type SemaShapeName,
  type SemaState,
  type SemaTailName,
} from '../sema/Sema'
import { usePrefersReducedMotion } from '../core/types'
import {
  buildClauseCaptionWindow,
  findActivePrompt,
  findActiveWordIndex,
  sampleCompanionTrack,
} from './companionTrack'
import type { CompanionPromptDisplayMode, CompanionTrack } from './types'

const DEFAULT_POKE_QUIPS = [
  'Watch how each piece connects!',
  'Grab and stretch me anytime!',
  'Pause the video and I will follow your cursor!',
  'Scrub the timeline to revisit any step.',
]

const DEFAULT_STRETCH_QUIPS = [
  'Boing! Right back in place!',
  'Whoa, stretchy!',
  'Snapped right back on track!',
]

export interface CompanionStageOverlayProps {
  track: CompanionTrack | null
  videoRef: React.RefObject<HTMLVideoElement | null>
  playing: boolean
  voiceOn: boolean
  displayMode: CompanionPromptDisplayMode
  theme?: 'light' | 'dark'
  companionShape?: SemaShapeName
  companionTail?: SemaTailName
  fallbackCaption?: string
  pokeQuips?: readonly string[]
  stretchQuips?: readonly string[]
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * Resolves 4-way edge placement so callouts and bubbles never clip past
 * the stage boundaries (auto-flips left/right/top/bottom near edges).
 */
function resolvePlacement(
  requested: string | undefined,
  x: number,
  y: number,
): 'left' | 'right' | 'top' | 'bottom' {
  if (requested === 'left' && x > 0.28) return 'left'
  if (requested === 'right' && x < 0.72) return 'right'
  if (requested === 'top' && y > 0.24) return 'top'
  if (requested === 'bottom' && y < 0.76) return 'bottom'
  if (x > 0.64) return 'left'
  if (x < 0.36) return 'right'
  if (y < 0.26) return 'bottom'
  if (y > 0.74) return 'top'
  return x > 0.5 ? 'left' : 'right'
}

export function CompanionStageOverlay({
  track,
  videoRef,
  playing,
  voiceOn,
  displayMode,
  theme,
  companionShape = 'jenson',
  companionTail = 'jenson',
  fallbackCaption,
  pokeQuips = DEFAULT_POKE_QUIPS,
  stretchQuips = DEFAULT_STRETCH_QUIPS,
}: CompanionStageOverlayProps) {
  const reducedMotion = usePrefersReducedMotion()

  const layerRef = useRef<HTMLDivElement | null>(null)
  const actorRef = useRef<HTMLDivElement | null>(null)
  const stretchWrapRef = useRef<HTMLDivElement | null>(null)
  const haloRef = useRef<HTMLDivElement | null>(null)
  const tetherLineRef = useRef<SVGLineElement | null>(null)
  const tetherAnchorDotRef = useRef<SVGCircleElement | null>(null)

  const [semaSize, setSemaSize] = useState(44)
  const [isStretching, setIsStretching] = useState(false)
  const [isSettling, setIsSettling] = useState(false)
  const [justSnapped, setJustSnapped] = useState(false)
  const [pokeQuip, setPokeQuip] = useState<string | null>(null)
  const [docHidden, setDocHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false,
  )

  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pokeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const quipIdxRef = useRef(0)

  const physRef = useRef({
    x: 0.16,
    y: 0.22,
    vx: 0,
    vy: 0,
    initialized: false,
    lastFrameMs: 0,
    dragging: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    movedMaxPx: 0,
    targetPullX: 0,
    targetPullY: 0,
    pullX: 0,
    pullY: 0,
    pullVx: 0,
    pullVy: 0,
  })

  const [hud, setHud] = useState<{
    t: number
    x: number
    y: number
    lookX: number
    lookY: number
    state: SemaState
    expression?: SemaExpressionName
    shape: SemaShapeName
    speakingNow: boolean
    activeWordIdx: number
  }>({
    t: 0,
    x: 0.16,
    y: 0.22,
    lookX: 0.5,
    lookY: 0.3,
    state: 'speaking',
    expression: 'attentive',
    shape: companionShape,
    speakingNow: false,
    activeWordIdx: -1,
  })

  // Responsive Sema sizing matching clamp(30px, 8cqw, 52px)
  useEffect(() => {
    const el = layerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const w = el.getBoundingClientRect().width
      if (w > 0) {
        setSemaSize(Math.round(clamp(w * 0.08, 30, 52)))
      }
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Track document visibility so rAF suspends completely in background tabs
  useEffect(() => {
    const onVis = () => setDocHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Full drag/spring state reset whenever track changes
  useEffect(() => {
    const p = physRef.current
    p.initialized = false
    p.vx = 0
    p.vy = 0
    p.lastFrameMs = 0
    p.dragging = false
    p.pointerId = -1
    p.movedMaxPx = 0
    p.targetPullX = 0
    p.targetPullY = 0
    p.pullX = 0
    p.pullY = 0
    p.pullVx = 0
    p.pullVy = 0

    setIsStretching(false)
    setIsSettling(false)
    setJustSnapped(false)
    setPokeQuip(null)

    if (stretchWrapRef.current) stretchWrapRef.current.style.transform = ''
    if (tetherLineRef.current) tetherLineRef.current.style.opacity = '0'
    if (tetherAnchorDotRef.current) tetherAnchorDotRef.current.style.opacity = '0'

    const first = track ? sampleCompanionTrack(track, 0) : null
    if (first) {
      p.x = first.x
      p.y = first.y
      p.initialized = true
      if (actorRef.current) {
        actorRef.current.style.left = `${(first.x * 100).toFixed(3)}%`
        actorRef.current.style.top = `${(first.y * 100).toFixed(3)}%`
        actorRef.current.style.transform = `translate(-50%, -50%) scale(${(first.scale ?? 1).toFixed(3)})`
      }
    }
    setHud(prev => ({
      ...prev,
      t: 0,
      x: first?.x ?? 0.16,
      y: first?.y ?? 0.22,
      activeWordIdx: -1,
      speakingNow: false,
    }))
  }, [track])

  useEffect(() => {
    return () => {
      if (pokeTimerRef.current !== null) clearTimeout(pokeTimerRef.current)
      if (snapTimerRef.current !== null) clearTimeout(snapTimerRef.current)
    }
  }, [])

  const showTempQuip = useCallback((msg: string, durationMs = 2100) => {
    setPokeQuip(msg)
    if (pokeTimerRef.current !== null) clearTimeout(pokeTimerRef.current)
    pokeTimerRef.current = setTimeout(() => setPokeQuip(null), durationMs)
  }, [])

  const applyStaticFrame = useCallback(
    (t: number) => {
      if (!track) return
      const sample = sampleCompanionTrack(track, t)
      const p = physRef.current
      p.x = sample.x
      p.y = sample.y
      p.initialized = true
      const scale = sample.scale ?? 1
      if (actorRef.current) {
        actorRef.current.style.left = `${(sample.x * 100).toFixed(3)}%`
        actorRef.current.style.top = `${(sample.y * 100).toFixed(3)}%`
        actorRef.current.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`
      }
      const wordIdx = findActiveWordIndex(track.words, t)
      const activeWord = wordIdx >= 0 ? track.words[wordIdx] : null
      const isVocalizing = Boolean(
        playing &&
          voiceOn &&
          activeWord &&
          t >= activeWord.start - 0.02 &&
          t <= activeWord.end + 0.06,
      )
      const resolvedShape: SemaShapeName =
        sample.shape && sample.shape !== 'circle' ? sample.shape : companionShape
      setHud({
        t,
        x: sample.x,
        y: sample.y,
        lookX: sample.lookX,
        lookY: sample.lookY,
        state: sample.state,
        expression: sample.expression ?? undefined,
        shape: resolvedShape,
        speakingNow: isVocalizing,
        activeWordIdx: wordIdx,
      })
    },
    [track, playing, voiceOn, companionShape],
  )

  // Always snap cleanly on video seeked / timeupdate when paused or under reduced motion
  useEffect(() => {
    const video = videoRef.current
    if (!video || !track) return
    const onSync = () => {
      if (!playing || reducedMotion) {
        applyStaticFrame(video.currentTime || 0)
      }
    }
    onSync()
    video.addEventListener('seeked', onSync)
    video.addEventListener('timeupdate', onSync)
    return () => {
      video.removeEventListener('seeked', onSync)
      video.removeEventListener('timeupdate', onSync)
    }
  }, [videoRef, track, playing, reducedMotion, applyStaticFrame])

  // On-demand rAF loop: runs ONLY while (playing || isStretching || isSettling) && !docHidden && !reducedMotion
  const shouldAnimate = Boolean(
    track && !docHidden && !reducedMotion && (playing || isStretching || isSettling),
  )

  useEffect(() => {
    if (!shouldAnimate || !track) return
    let rafId = 0
    let lastHudCommit = 0
    physRef.current.lastFrameMs = 0

    const tick = (nowMs: number) => {
      const p = physRef.current
      const dt = p.lastFrameMs ? Math.min(0.05, Math.max(0.001, (nowMs - p.lastFrameMs) / 1000)) : 1 / 60
      p.lastFrameMs = nowMs

      const video = videoRef.current
      const t = video ? video.currentTime : 0
      const sample = sampleCompanionTrack(track, t)

      if (!p.initialized) {
        p.x = sample.x
        p.y = sample.y
        p.vx = 0
        p.vy = 0
        p.initialized = true
      } else {
        const stiffness = 135
        const damping = 18.5
        p.vx += ((sample.x - p.x) * stiffness - p.vx * damping) * dt
        p.vy += ((sample.y - p.y) * stiffness - p.vy * damping) * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }

      const kPull = p.dragging ? 340 : 235
      const dPull = p.dragging ? 24 : 10.2
      p.pullVx += ((p.targetPullX - p.pullX) * kPull - p.pullVx * dPull) * dt
      p.pullVy += ((p.targetPullY - p.pullY) * kPull - p.pullVy * dPull) * dt
      p.pullX += p.pullVx * dt
      p.pullY += p.pullVy * dt

      const pullMag = Math.hypot(p.pullX, p.pullY)
      const pullVel = Math.hypot(p.pullVx, p.pullVy)
      const flightDist = Math.hypot(sample.x - p.x, sample.y - p.y)
      const flightVel = Math.hypot(p.vx, p.vy)

      if (!p.dragging && pullMag < 0.25 && pullVel < 0.5) {
        p.pullX = 0
        p.pullY = 0
        p.pullVx = 0
        p.pullVy = 0
      }

      const bankDeg = p.dragging ? 0 : clamp(p.vx * 34, -15, 15)
      const bobPx = p.dragging || !playing ? 0 : Math.sin(nowMs * 0.0034) * 3.0
      const scale = sample.scale ?? 1

      if (actorRef.current) {
        actorRef.current.style.left = `${(p.x * 100).toFixed(3)}%`
        actorRef.current.style.top = `${(p.y * 100).toFixed(3)}%`
        actorRef.current.style.transform = `translate(-50%, -50%) translate3d(${p.pullX.toFixed(2)}px, ${(p.pullY + bobPx).toFixed(2)}px, 0) rotate(${bankDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`
      }

      if (stretchWrapRef.current) {
        if (pullMag > 1.5) {
          const angDeg = (Math.atan2(p.pullY, p.pullX) * 180) / Math.PI
          const stretchAmt = Math.min(0.42, pullMag * 0.005)
          const sx = 1 + stretchAmt
          const sy = 1 / Math.sqrt(sx)
          stretchWrapRef.current.style.transform = `rotate(${angDeg.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(${(-angDeg).toFixed(1)}deg)`
        } else {
          stretchWrapRef.current.style.transform = ''
        }
      }

      if (tetherLineRef.current && tetherAnchorDotRef.current) {
        if (pullMag > 6) {
          const opacity = Math.min(0.75, (pullMag - 6) / 48)
          tetherLineRef.current.setAttribute('x2', (-p.pullX).toFixed(1))
          tetherLineRef.current.setAttribute('y2', (-p.pullY).toFixed(1))
          tetherLineRef.current.style.opacity = opacity.toFixed(3)
          tetherAnchorDotRef.current.setAttribute('cx', (-p.pullX).toFixed(1))
          tetherAnchorDotRef.current.setAttribute('cy', (-p.pullY).toFixed(1))
          tetherAnchorDotRef.current.style.opacity = opacity.toFixed(3)
        } else {
          tetherLineRef.current.style.opacity = '0'
          tetherAnchorDotRef.current.style.opacity = '0'
        }
      }

      if (haloRef.current) {
        const haloScale = Math.max(0.45, 1 - bobPx * 0.025 - pullMag * 0.004)
        haloRef.current.style.transform = `translateX(-50%) scale(${haloScale.toFixed(3)})`
        haloRef.current.style.opacity = Math.max(0.12, 1 - pullMag / 110).toFixed(3)
      }

      if (nowMs - lastHudCommit > 48) {
        lastHudCommit = nowMs
        const wordIdx = findActiveWordIndex(track.words, t)
        const activeWord = wordIdx >= 0 ? track.words[wordIdx] : null
        const isVocalizing = Boolean(
          playing &&
            voiceOn &&
            activeWord &&
            t >= activeWord.start - 0.02 &&
            t <= activeWord.end + 0.06,
        )
        const resolvedShape: SemaShapeName =
          sample.shape && sample.shape !== 'circle' ? sample.shape : companionShape

        let lookX = sample.lookX
        let lookY = sample.lookY
        if (pullMag > 8) {
          lookX = clamp(-p.pullX / 55, -1, 1)
          lookY = clamp(-p.pullY / 55, -1, 1)
        }

        const nextExpr = sample.expression ?? undefined
        setHud(prev => {
          if (
            Math.abs(prev.t - t) < 0.04 &&
            Math.abs(prev.x - p.x) < 0.02 &&
            Math.abs(prev.y - p.y) < 0.02 &&
            prev.activeWordIdx === wordIdx &&
            prev.state === sample.state &&
            prev.expression === nextExpr &&
            prev.shape === resolvedShape &&
            prev.speakingNow === isVocalizing &&
            Math.abs(prev.lookX - lookX) < 0.08 &&
            Math.abs(prev.lookY - lookY) < 0.08
          ) {
            return prev
          }
          return {
            t,
            x: p.x,
            y: p.y,
            lookX,
            lookY,
            state: sample.state,
            expression: nextExpr,
            shape: resolvedShape,
            speakingNow: isVocalizing,
            activeWordIdx: wordIdx,
          }
        })
      }

      // Stop settling rAF once spring is completely at rest and video is paused
      if (
        !playing &&
        !p.dragging &&
        p.pullX === 0 &&
        p.pullY === 0 &&
        flightDist < 0.002 &&
        flightVel < 0.005
      ) {
        setIsSettling(false)
        return
      }

      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [shouldAnimate, track, videoRef, playing, voiceOn, companionShape])

  const activePrompt = useMemo(() => findActivePrompt(track, hud.t), [track, hud.t])
  const captionWindow = useMemo(
    () => buildClauseCaptionWindow(track?.words ?? [], hud.activeWordIdx, 10),
    [track, hud.activeWordIdx],
  )

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || reducedMotion) return
    e.stopPropagation()
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    const p = physRef.current
    p.dragging = true
    p.pointerId = e.pointerId
    p.startClientX = e.clientX
    p.startClientY = e.clientY
    p.movedMaxPx = 0
    setIsStretching(true)
    setIsSettling(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = physRef.current
    if (!p.dragging || p.pointerId !== e.pointerId) return
    e.stopPropagation()
    const rawX = e.clientX - p.startClientX
    const rawY = e.clientY - p.startClientY
    const rawDist = Math.hypot(rawX, rawY)
    if (rawDist > p.movedMaxPx) p.movedMaxPx = rawDist

    const resisted = (rawDist / (1 + rawDist / 165)) * 0.92
    const ratio = rawDist > 0.001 ? resisted / rawDist : 0
    p.targetPullX = rawX * ratio
    p.targetPullY = rawY * ratio
  }

  const finishStretch = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = physRef.current
    if (!p.dragging || p.pointerId !== e.pointerId) return
    e.stopPropagation()
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // ignore
    }
    const maxPull = p.movedMaxPx
    p.dragging = false
    p.pointerId = -1
    p.targetPullX = 0
    p.targetPullY = 0
    setIsStretching(false)

    if (maxPull > 16) {
      setJustSnapped(true)
      if (snapTimerRef.current !== null) clearTimeout(snapTimerRef.current)
      snapTimerRef.current = setTimeout(() => setJustSnapped(false), 950)
      const list = stretchQuips.length > 0 ? stretchQuips : DEFAULT_STRETCH_QUIPS
      const msg = list[quipIdxRef.current % list.length]!
      quipIdxRef.current += 1
      showTempQuip(msg, 1900)
    } else {
      const list = pokeQuips.length > 0 ? pokeQuips : DEFAULT_POKE_QUIPS
      const msg = list[quipIdxRef.current % list.length]!
      quipIdxRef.current += 1
      showTempQuip(msg, 2200)
    }
  }

  if (!track) return null

  const resolvedState: SemaState = isStretching
    ? 'wide'
    : justSnapped
      ? 'wink'
      : playing
        ? hud.state
        : 'idle'

  const resolvedExpression: SemaExpressionName | undefined = isStretching
    ? 'surprised'
    : justSnapped
      ? 'laughing'
      : playing
        ? hud.expression
        : 'curious'

  const showCallout =
    !isStretching &&
    !pokeQuip &&
    (displayMode === 'callout' || displayMode === 'all') &&
    Boolean(activePrompt?.callout)

  const showBubble =
    !isStretching &&
    (Boolean(pokeQuip) ||
      ((displayMode === 'bubble' || displayMode === 'all') && Boolean(activePrompt?.say)))

  const showSubtitle = displayMode === 'subtitle' || displayMode === 'all'
  const placement = resolvePlacement(activePrompt?.side, hud.x, hud.y)
  const accentClass = activePrompt?.accent ? `is-accent-${activePrompt.accent}` : 'is-accent-blue'

  return (
    <div ref={layerRef} className="sx-wt-companion-layer" data-syntax-ui="companion-overlay">
      <div ref={actorRef} className="sx-wt-companion-actor">
        <svg className="sx-wt-tether-svg" viewBox="-200 -200 400 400" aria-hidden="true">
          <line
            ref={tetherLineRef}
            className="sx-wt-tether-line"
            x1="0"
            y1="0"
            x2="0"
            y2="0"
            style={{ opacity: 0 }}
          />
          <circle
            ref={tetherAnchorDotRef}
            className="sx-wt-tether-dot"
            cx="0"
            cy="0"
            r="4.5"
            style={{ opacity: 0 }}
          />
        </svg>

        <div
          className={`sx-wt-companion-anchor${isStretching ? ' is-stretching' : ''}`}
          role="button"
          tabIndex={0}
          aria-label="Interact with Sema companion"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStretch}
          onPointerCancel={finishStretch}
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            e.stopPropagation()
            const list = pokeQuips.length > 0 ? pokeQuips : DEFAULT_POKE_QUIPS
            const msg = list[quipIdxRef.current % list.length]!
            quipIdxRef.current += 1
            showTempQuip(msg, 2200)
          }}
        >
          <div ref={haloRef} className="sx-wt-companion-halo" aria-hidden="true" />
          <div ref={stretchWrapRef} className="sx-wt-stretch-wrap">
            <Sema
              state={resolvedState}
              expression={resolvedExpression}
              shape={hud.shape}
              tail={companionTail}
              size={semaSize}
              theme={theme}
              interactive={false}
              animationPaused={reducedMotion || (!playing && !isStretching && !isSettling)}
              followCursor={!playing && !isStretching && !reducedMotion}
              lookAt={playing || isStretching ? { x: hud.lookX, y: hud.lookY } : null}
              speakLevel={hud.speakingNow && !isStretching ? 0.72 : 0}
              ariaLabel="Sema guiding walkthrough"
            />
          </div>

          {showCallout && activePrompt?.callout && (
            <div className={`sx-wt-prompt-pos is-${placement}`}>
              <span
                key={activePrompt.callout}
                className={`sx-wt-callout ${accentClass}`}
              >
                <span className="sx-wt-callout-dot" aria-hidden="true" />
                {activePrompt.callout}
              </span>
            </div>
          )}

          {showBubble && (pokeQuip || activePrompt?.say) && (
            <div
              className={`sx-wt-prompt-pos is-${placement}${showCallout ? ' is-stacked' : ''}`}
            >
              <div
                key={pokeQuip ?? activePrompt?.say ?? 'bubble'}
                className={`sx-wt-bubble ${accentClass}`}
              >
                {pokeQuip ?? activePrompt?.say}
              </div>
            </div>
          )}
        </div>
      </div>

      {showSubtitle && (captionWindow || activePrompt?.subtitle || fallbackCaption) && (
        <div className="sx-wt-cc-bar" role="status" aria-live="off">
          <div className="sx-wt-cc-pill">
            {captionWindow ? (
              captionWindow.words.map((w, i) => {
                const isActive = i === captionWindow.activeLocalIdx
                const isPast =
                  captionWindow.activeLocalIdx >= 0 && i < captionWindow.activeLocalIdx
                return (
                  <span
                    key={`${w.start}-${i}`}
                    className={`sx-wt-cc-word${isActive ? ' is-active' : ''}${isPast ? ' is-past' : ''}`}
                  >
                    {w.text}{' '}
                  </span>
                )
              })
            ) : (
              <span>{activePrompt?.subtitle ?? fallbackCaption ?? ''}</span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
