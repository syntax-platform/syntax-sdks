import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SemaShapeName, SemaTailName } from '../sema/Sema'
import { useDocumentTheme } from '../core/types'
import { CompanionStageOverlay } from './CompanionStageOverlay'
import {
  getCachedCompanionTrack,
  loadCompanionTrack,
  parseCompanionTrack,
} from './companionTrack'
import type {
  CompanionPromptDisplayMode,
  CompanionTrack,
  WalkthroughSpec,
} from './types'
import { formatMediaTime, useVideoPlayback } from './useVideoPlayback'

const PROMPT_MODES: readonly {
  id: CompanionPromptDisplayMode
  label: string
  title: string
}[] = [
  { id: 'callout', label: 'Tags', title: 'Companion callout tags (click or press C to cycle)' },
  { id: 'bubble', label: 'Say', title: 'Companion speech bubbles (click or press C to cycle)' },
  { id: 'subtitle', label: 'CC', title: 'Word-synced captions (click or press C to cycle)' },
  { id: 'all', label: 'All', title: 'Tags + speech + captions (click or press C to cycle)' },
  { id: 'off', label: 'Quiet', title: 'Overlays hidden (click or press C to cycle)' },
]

export interface WalkthroughPlayerProps {
  spec: WalkthroughSpec
  theme?: 'light' | 'dark'
  soundOn?: boolean
  voiceOn?: boolean
  /** Controlled companion overlay display mode (zero localStorage coupling). */
  promptMode?: CompanionPromptDisplayMode
  defaultPromptMode?: CompanionPromptDisplayMode
  onPromptModeChange?: (mode: CompanionPromptDisplayMode) => void
  companionShape?: SemaShapeName
  companionTail?: SemaTailName
  initialLensIndex?: number
  initialStepIndex?: number
  inline?: boolean
  compact?: boolean
  autoPlay?: boolean
  closeLabel?: string
  onToggleVoice?: () => void
  onClose?: () => void
  onLaunchRescue?: (rescueId: string) => void
  className?: string
}

export function WalkthroughPlayer({
  spec,
  theme: themeOverride,
  soundOn = true,
  voiceOn = true,
  promptMode: controlledPromptMode,
  defaultPromptMode = 'callout',
  onPromptModeChange,
  companionShape = 'jenson',
  companionTail = 'jenson',
  initialLensIndex = 0,
  initialStepIndex = 0,
  inline = false,
  compact = false,
  autoPlay = true,
  closeLabel = 'Got it, let me try',
  onToggleVoice,
  onClose,
  onLaunchRescue,
  className = '',
}: WalkthroughPlayerProps) {
  const theme = useDocumentTheme(themeOverride)

  const [lensIndex, setLensIndex] = useState(() =>
    Math.max(0, Math.min(Math.max(0, spec.lenses.length - 1), initialLensIndex)),
  )
  const [stepIndex, setStepIndex] = useState(initialStepIndex)
  const [showRescue, setShowRescue] = useState(false)
  const [showFallbackView, setShowFallbackView] = useState(false)
  const [internalPromptMode, setInternalPromptMode] =
    useState<CompanionPromptDisplayMode>(defaultPromptMode)
  const [companionTrack, setCompanionTrack] = useState<CompanionTrack | null>(null)
  const [hoverRatio, setHoverRatio] = useState<number | null>(null)
  const [draggingScrubber, setDraggingScrubber] = useState(false)

  const stageContainerRef = useRef<HTMLDivElement | null>(null)
  const scrubberRef = useRef<HTMLDivElement | null>(null)

  const promptMode = controlledPromptMode ?? internalPromptMode

  // Reset indices when spec changes
  useEffect(() => {
    const safeLensIdx = Math.max(0, Math.min(Math.max(0, spec.lenses.length - 1), initialLensIndex))
    const startLens = spec.lenses[safeLensIdx] ?? spec.lenses[0]
    const maxStep = Math.max(0, (startLens?.steps.length ?? 1) - 1)
    setLensIndex(safeLensIdx)
    setStepIndex(Math.max(0, Math.min(maxStep, initialStepIndex)))
    setShowRescue(false)
    setShowFallbackView(false)
  }, [spec.id, initialLensIndex, initialStepIndex, spec.lenses])

  const lens = spec.lenses[lensIndex] ?? spec.lenses[0]
  const steps = lens?.steps ?? []
  const safeStepIndex = Math.max(0, Math.min(Math.max(0, steps.length - 1), stepIndex))
  const step = steps[safeStepIndex]

  const mediaSource = step?.media ?? lens?.video ?? null
  const resolvedVideoSrc = useMemo(() => {
    if (!mediaSource) return null
    return theme === 'dark'
      ? (mediaSource.dark ?? mediaSource.light ?? null)
      : (mediaSource.light ?? mediaSource.dark ?? null)
  }, [mediaSource, theme])

  // Build chapter map when using a shared lens video with per-step chapter timestamps
  const chapters = useMemo(() => {
    if (step?.media || !lens?.video) return []
    return steps
      .map((s, index) =>
        s.chapter && Number.isFinite(s.chapter.start) && Number.isFinite(s.chapter.end)
          ? { index, start: s.chapter.start, end: s.chapter.end, label: s.chapter.label ?? s.label }
          : null,
      )
      .filter((x): x is { index: number; start: number; end: number; label: string } => x !== null)
  }, [step?.media, lens?.video, steps])

  const mediaKey = `${spec.id}::${lens?.id ?? '0'}::${step?.media ? (step.id ?? safeStepIndex) : 'shared'}`
  const voiceActive = soundOn && voiceOn

  const playback = useVideoPlayback({
    src: showFallbackView ? null : resolvedVideoSrc,
    mediaKey,
    chapter: step?.media ? null : (step?.chapter ?? null),
    chapters,
    voiceActive,
    autoPlay,
    containerRef: stageContainerRef,
    onUserMuteToggle: nextMuted => {
      const shouldBeMuted = !voiceActive
      if (nextMuted !== shouldBeMuted) {
        onToggleVoice?.()
      }
    },
    onChapterIndexChange: nextIdx => {
      setStepIndex(nextIdx)
    },
  })

  // Load & strictly validate companion track (inline object or fetched URL with bounded LRU cache)
  const rawTrackSource = mediaSource?.companionTrack ?? null
  useEffect(() => {
    if (!rawTrackSource) {
      setCompanionTrack(null)
      return
    }
    if (typeof rawTrackSource !== 'string') {
      setCompanionTrack(parseCompanionTrack(rawTrackSource))
      return
    }
    const cached = getCachedCompanionTrack(rawTrackSource)
    if (cached) {
      setCompanionTrack(cached)
      return
    }
    const controller = new AbortController()
    setCompanionTrack(null)
    loadCompanionTrack(rawTrackSource, controller.signal).then(parsed => {
      if (!controller.signal.aborted) {
        setCompanionTrack(parsed)
      }
    })
    return () => controller.abort()
  }, [rawTrackSource])

  const cyclePromptMode = useCallback(() => {
    const idx = PROMPT_MODES.findIndex(m => m.id === promptMode)
    const next = PROMPT_MODES[(idx + 1) % PROMPT_MODES.length]!.id
    setInternalPromptMode(next)
    onPromptModeChange?.(next)
  }, [promptMode, onPromptModeChange])

  const selectStep = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(Math.max(0, steps.length - 1), nextIdx))
      setStepIndex(clamped)
      setShowFallbackView(false)
    },
    [steps.length],
  )

  const switchLens = useCallback(
    (nextLensIdx: number) => {
      const nextLens = spec.lenses[nextLensIdx]
      if (!nextLens) return
      setLensIndex(nextLensIdx)
      setStepIndex(prev => Math.min(prev, Math.max(0, nextLens.steps.length - 1)))
      setShowFallbackView(false)
    },
    [spec.lenses],
  )

  if (!lens || !step) return null

  const totalSteps = steps.length
  const canPrev = safeStepIndex > 0
  const canNext = safeStepIndex < totalSteps - 1
  const hasVideo = Boolean(resolvedVideoSrc) && !showFallbackView
  const currentPromptSpec = PROMPT_MODES.find(m => m.id === promptMode) ?? PROMPT_MODES[0]!
  const progressPct =
    playback.duration > 0 ? Math.min(100, Math.max(0, (playback.currentTime / playback.duration) * 100)) : 0
  const bufferedPct =
    playback.duration > 0 ? Math.min(100, Math.max(0, (playback.bufferedEnd / playback.duration) * 100)) : 0

  const seekFromPointer = (clientX: number) => {
    const el = scrubberRef.current
    if (!el || playback.duration <= 0) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    setHoverRatio(ratio)
    playback.seekTo(ratio * playback.duration)
  }

  // Focus-scoped keyboard shortcuts (NEVER hijacks global window outside this player!)
  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target?.isContentEditable
    ) {
      return
    }
    // Let focused buttons handle Enter/Space natively
    const isInteractiveControl =
      target instanceof HTMLButtonElement ||
      target?.getAttribute('role') === 'slider' ||
      target?.getAttribute('role') === 'tab'

    if ((e.key === ' ' || e.key === 'k' || e.key === 'K') && !(e.key === ' ' && isInteractiveControl)) {
      if (!hasVideo) return
      e.preventDefault()
      playback.togglePlay()
    } else if (e.key === 'm' || e.key === 'M') {
      if (!hasVideo) return
      e.preventDefault()
      playback.toggleMute()
    } else if (e.key === 'f' || e.key === 'F') {
      if (!hasVideo) return
      e.preventDefault()
      playback.toggleFullscreen()
    } else if (e.key === 'c' || e.key === 'C') {
      if (!hasVideo) return
      e.preventDefault()
      cyclePromptMode()
    } else if (e.shiftKey && e.key === 'ArrowLeft') {
      if (!canPrev) return
      e.preventDefault()
      selectStep(safeStepIndex - 1)
    } else if (e.shiftKey && e.key === 'ArrowRight') {
      if (!canNext) return
      e.preventDefault()
      selectStep(safeStepIndex + 1)
    } else if (!e.shiftKey && e.key === 'ArrowLeft' && !isInteractiveControl) {
      if (!hasVideo) return
      e.preventDefault()
      playback.seekBy(-3)
    } else if (!e.shiftKey && e.key === 'ArrowRight' && !isInteractiveControl) {
      if (!hasVideo) return
      e.preventDefault()
      playback.seekBy(3)
    }
  }

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement | null)?.closest('button, [role="slider"]')) return
    // Touch devices tap stage to toggle controls cleanly; mouse pointers toggle play/pause
    const isCoarse =
      typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
    if (isCoarse) {
      playback.toggleControls()
    } else {
      playback.togglePlay()
    }
  }

  return (
    <div
      className={[
        'sx-wt-shell',
        inline ? 'is-inline' : '',
        compact ? 'is-compact' : '',
        playback.playing ? 'is-playing' : '',
        playback.controlsVisible ? 'is-controls-visible' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      tabIndex={-1}
      data-syntax-ui="walkthrough-player"
      onKeyDown={handleContainerKeyDown}
    >
      <div className="sx-wt-header-row">
        <div className="sx-wt-header-left">
          <span className="sx-wt-step-badge">
            Step {safeStepIndex + 1} of {totalSteps}
          </span>
          <span className="sx-wt-step-label" title={step.label}>
            {step.label}
          </span>
        </div>

        <div className="sx-wt-toolbar">
          {spec.lenses.length > 1 && (
            <div
              className="sx-wt-lens-tabs"
              role="tablist"
              aria-label="Walkthrough view"
              onKeyDown={e => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                e.preventDefault()
                const dir = e.key === 'ArrowRight' ? 1 : -1
                const nextIdx = (lensIndex + dir + spec.lenses.length) % spec.lenses.length
                switchLens(nextIdx)
                const tabs = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                tabs[nextIdx]?.focus()
              }}
            >
              {spec.lenses.map((l, idx) => {
                const active = idx === lensIndex
                return (
                  <button
                    key={l.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    className={`sx-wt-lens-tab${active ? ' is-active' : ''}`}
                    onClick={() => switchLens(idx)}
                  >
                    {l.label}
                  </button>
                )
              })}
            </div>
          )}

          {hasVideo && (
            <button
              type="button"
              className="sx-wt-mini-btn"
              title={currentPromptSpec.title}
              aria-label={`Companion overlay mode: ${currentPromptSpec.label}`}
              onClick={cyclePromptMode}
            >
              {currentPromptSpec.label}
            </button>
          )}

          {resolvedVideoSrc && (step.fallbackVisual || step.fallbackLines || step.caption) && (
            <button
              type="button"
              className={`sx-wt-mini-btn${showFallbackView ? ' is-active' : ''}`}
              aria-pressed={showFallbackView}
              onClick={() => setShowFallbackView(v => !v)}
            >
              {showFallbackView ? 'Video' : 'Summary'}
            </button>
          )}

          {spec.rescue && (
            <button
              type="button"
              className={`sx-wt-rescue-btn${showRescue ? ' is-open' : ''}`}
              aria-expanded={showRescue}
              onClick={() => setShowRescue(v => !v)}
            >
              <span>Need a refresher?</span>
              <svg
                className="sx-wt-chevron"
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              className="sx-wt-icon-btn"
              aria-label="Close walkthrough"
              title="Close walkthrough"
              onClick={onClose}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {showRescue && spec.rescue && (
        <div className="sx-wt-rescue-card">
          <div className="sx-wt-rescue-copy">
            <strong>{spec.rescue.title}</strong>
            {spec.rescue.message && <p>{spec.rescue.message}</p>}
          </div>
          {onLaunchRescue && (
            <button
              type="button"
              className="sx-wt-rescue-launch"
              onClick={() => onLaunchRescue(spec.rescue!.id)}
            >
              {spec.rescue.ctaLabel ?? 'Open refresher →'}
            </button>
          )}
        </div>
      )}

      <div className={`sx-wt-stage-carousel${totalSteps > 1 ? ' has-arrows' : ''}`}>
        {totalSteps > 1 && (
          <button
            type="button"
            className="sx-wt-side-arrow is-prev"
            disabled={!canPrev}
            aria-label="Previous step"
            title="Previous step (Shift+Left)"
            onClick={() => selectStep(safeStepIndex - 1)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        )}

        <div className={`sx-wt-stage-frame${hasVideo ? ' is-video' : ''}`}>
          {hasVideo ? (
            <div
              ref={stageContainerRef}
              className={`sx-wt-video-stage${playback.controlsVisible || playback.paused ? ' is-controls-shown' : ''}`}
              onMouseMove={() => playback.revealControls(true)}
              onClick={handleStageClick}
            >
              <video
                ref={playback.attachVideo}
                className="sx-wt-video-el"
                playsInline
                preload="auto"
                poster={mediaSource?.poster}
                muted={playback.muted}
              >
                {mediaSource?.captionsVtt && (
                  <track
                    kind="captions"
                    src={mediaSource.captionsVtt}
                    srcLang={mediaSource.captionsLang ?? 'en'}
                    label={mediaSource.captionsLabel ?? 'English'}
                    default={promptMode === 'subtitle' || promptMode === 'all'}
                  />
                )}
              </video>

              <CompanionStageOverlay
                track={companionTrack}
                videoRef={playback.videoRef}
                playing={playback.playing}
                voiceOn={!playback.muted}
                displayMode={promptMode}
                theme={theme}
                companionShape={companionShape}
                companionTail={companionTail}
                fallbackCaption={step.caption}
              />

              {playback.autoMuted && playback.playing && !playback.error && (
                <button
                  type="button"
                  className="sx-wt-automute-chip"
                  onClick={e => {
                    e.stopPropagation()
                    playback.unmuteFromAutoplay()
                  }}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                  <span>Muted — tap for sound</span>
                </button>
              )}

              {playback.buffering && !playback.error && (
                <div className="sx-wt-buffering" role="status" aria-label="Buffering video">
                  <span className="sx-wt-spinner" />
                </div>
              )}

              {playback.paused && !playback.error && (
                <button
                  type="button"
                  className="sx-wt-center-play"
                  aria-label={playback.ended ? 'Replay video' : 'Play video'}
                  onClick={e => {
                    e.stopPropagation()
                    playback.togglePlay()
                  }}
                >
                  {playback.ended ? (
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                      <path d="M3 3v5h5" />
                    </svg>
                  ) : (
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <polygon points="7,4 20,12 7,20" />
                    </svg>
                  )}
                </button>
              )}

              {playback.error && (
                <div className="sx-wt-error-overlay" role="alert">
                  <p className="sx-wt-error-msg">{playback.error}</p>
                  <div className="sx-wt-error-actions">
                    <button
                      type="button"
                      className="sx-wt-error-btn is-primary"
                      onClick={e => {
                        e.stopPropagation()
                        playback.retry()
                      }}
                    >
                      Retry video
                    </button>
                    <button
                      type="button"
                      className="sx-wt-error-btn"
                      onClick={e => {
                        e.stopPropagation()
                        setShowFallbackView(true)
                      }}
                    >
                      View step summary
                    </button>
                  </div>
                </div>
              )}

              <div className="sx-wt-controls-backdrop" aria-hidden="true" />
              <div className="sx-wt-controls" onClick={e => e.stopPropagation()}>
                <div
                  ref={scrubberRef}
                  className={`sx-wt-scrubber${draggingScrubber ? ' is-dragging' : ''}`}
                  role="slider"
                  tabIndex={0}
                  aria-label="Seek timeline"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(playback.duration)}
                  aria-valuenow={Math.round(playback.currentTime)}
                  aria-valuetext={`${formatMediaTime(playback.currentTime)} of ${formatMediaTime(playback.duration)}`}
                  onPointerDown={e => {
                    if (e.button !== 0) return
                    e.currentTarget.setPointerCapture(e.pointerId)
                    setDraggingScrubber(true)
                    seekFromPointer(e.clientX)
                  }}
                  onPointerMove={e => {
                    const rect = e.currentTarget.getBoundingClientRect()
                    if (rect.width > 0) {
                      setHoverRatio(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)))
                    }
                    if (draggingScrubber) {
                      seekFromPointer(e.clientX)
                    }
                  }}
                  onPointerUp={e => {
                    if (!draggingScrubber) return
                    setDraggingScrubber(false)
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId)
                    } catch {
                      // ignore
                    }
                  }}
                  onPointerCancel={() => setDraggingScrubber(false)}
                  onPointerLeave={() => {
                    if (!draggingScrubber) setHoverRatio(null)
                  }}
                  onKeyDown={e => {
                    if (e.key === 'ArrowLeft') {
                      e.preventDefault()
                      playback.seekBy(-3)
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault()
                      playback.seekBy(3)
                    } else if (e.key === 'Home') {
                      e.preventDefault()
                      playback.seekTo(0)
                    } else if (e.key === 'End') {
                      e.preventDefault()
                      playback.seekTo(playback.duration)
                    }
                  }}
                >
                  <div className="sx-wt-track">
                    <div className="sx-wt-buffer" style={{ width: `${bufferedPct}%` }} />
                    <div className="sx-wt-fill" style={{ width: `${progressPct}%` }} />
                    {chapters.length > 1 &&
                      playback.duration > 0 &&
                      chapters.slice(1).map(ch => (
                        <span
                          key={ch.index}
                          className="sx-wt-chapter-divider"
                          style={{ left: `${(ch.start / playback.duration) * 100}%` }}
                          aria-hidden="true"
                        />
                      ))}
                  </div>
                  <div className="sx-wt-thumb" style={{ left: `${progressPct}%` }} />
                  {hoverRatio !== null && playback.duration > 0 && (
                    <div
                      className="sx-wt-preview"
                      style={{ left: `${Math.max(6, Math.min(94, hoverRatio * 100))}%` }}
                    >
                      {formatMediaTime(hoverRatio * playback.duration)}
                    </div>
                  )}
                </div>

                <div className="sx-wt-bar">
                  <div className="sx-wt-group">
                    <button
                      type="button"
                      className="sx-wt-ctrl-btn"
                      aria-label={playback.ended ? 'Replay' : playback.paused ? 'Play' : 'Pause'}
                      onClick={playback.togglePlay}
                    >
                      {playback.ended ? (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                          <path d="M3 3v5h5" />
                        </svg>
                      ) : playback.paused ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <polygon points="6,4 20,12 6,20" />
                        </svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <rect x="6" y="4" width="4.5" height="16" rx="1" />
                          <rect x="13.5" y="4" width="4.5" height="16" rx="1" />
                        </svg>
                      )}
                    </button>

                    <span className="sx-wt-time">
                      <span>{formatMediaTime(playback.currentTime)}</span>
                      <span className="sx-wt-time-sep">/</span>
                      <span>{formatMediaTime(playback.duration)}</span>
                    </span>
                  </div>

                  <div className="sx-wt-group">
                    <button
                      type="button"
                      className="sx-wt-ctrl-btn is-rate"
                      aria-label={`Playback speed ${playback.playbackRate}x`}
                      onClick={playback.cyclePlaybackRate}
                    >
                      {playback.playbackRate}x
                    </button>

                    <button
                      type="button"
                      className="sx-wt-ctrl-btn"
                      aria-label={playback.muted ? 'Unmute' : 'Mute'}
                      onClick={playback.toggleMute}
                    >
                      {playback.muted ? (
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                          <line x1="23" y1="9" x2="17" y2="15" />
                          <line x1="17" y1="9" x2="23" y2="15" />
                        </svg>
                      ) : (
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                        </svg>
                      )}
                    </button>

                    <button
                      type="button"
                      className="sx-wt-ctrl-btn"
                      aria-label={playback.isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                      onClick={playback.toggleFullscreen}
                    >
                      {playback.isFullscreen ? (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                        </svg>
                      ) : (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="sx-wt-fallback">
              <div className="sx-wt-fallback-head">
                <strong className="sx-wt-fallback-title">{step.title ?? step.label}</strong>
                {step.summary && <div className="sx-wt-fallback-summary">{step.summary}</div>}
              </div>
              {step.fallbackVisual && (
                <div className="sx-wt-fallback-visual">{step.fallbackVisual}</div>
              )}
              <div className="sx-wt-fallback-lines">
                {(step.fallbackLines ?? (step.caption ? [step.caption] : [])).map((line, i) => (
                  <div key={i} className="sx-wt-fallback-line">
                    {line}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {totalSteps > 1 && (
          <button
            type="button"
            className="sx-wt-side-arrow is-next"
            disabled={!canNext}
            aria-label="Next step"
            title="Next step (Shift+Right)"
            onClick={() => selectStep(safeStepIndex + 1)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        )}
      </div>

      {onClose && (
        <footer className="sx-wt-footer">
          <button type="button" className="sx-wt-primary-btn" onClick={onClose}>
            {closeLabel}
          </button>
        </footer>
      )}
    </div>
  )
}
