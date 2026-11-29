import { useCallback, useEffect, useRef, useState } from 'react'
import type { WalkthroughChapter } from './types'

export const DEFAULT_PLAYBACK_RATES = [0.75, 1, 1.25, 1.5] as const

export interface UseVideoPlaybackOptions {
  /** Resolved active media URL (light or dark). */
  src: string | null
  /** Identifies the logical lens+step; changing `src` with the same `mediaKey` is a theme swap! */
  mediaKey: string
  /** Optional chapter start/end if playing a chaptered single video. */
  chapter?: WalkthroughChapter | null
  /** All chapters in the current video (used to auto-sync active step during chaptered playback). */
  chapters?: readonly { index: number; start: number; end: number }[]
  /** External desired voice/audio active flag. */
  voiceActive: boolean
  /** Auto-start playback when media becomes ready. */
  autoPlay?: boolean
  /** Called when the user explicitly toggles mute from inside the player. */
  onUserMuteToggle?: (nextMuted: boolean) => void
  /** Called when chaptered playback crosses into a new step chapter. */
  onChapterIndexChange?: (stepIndex: number) => void
  /** Container ref used for fullscreen toggle. */
  containerRef: React.RefObject<HTMLElement | null>
}

export interface VideoPlaybackState {
  videoRef: React.RefObject<HTMLVideoElement | null>
  attachVideo: (element: HTMLVideoElement | null) => void
  playing: boolean
  paused: boolean
  ended: boolean
  buffering: boolean
  currentTime: number
  duration: number
  bufferedEnd: number
  muted: boolean
  autoMuted: boolean
  playbackRate: number
  isFullscreen: boolean
  error: string | null
  controlsVisible: boolean
  togglePlay: () => void
  play: () => void
  pause: () => void
  seekTo: (seconds: number) => void
  seekBy: (deltaSeconds: number) => void
  toggleMute: () => void
  unmuteFromAutoplay: () => void
  cyclePlaybackRate: () => void
  setPlaybackRate: (rate: number) => void
  toggleFullscreen: () => void
  retry: () => void
  revealControls: (autoHide?: boolean) => void
  toggleControls: () => void
}

interface PendingRestore {
  time: number
  rate: number
  wasPaused: boolean
}

export function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`
}

export function useVideoPlayback({
  src,
  mediaKey,
  chapter = null,
  chapters = [],
  voiceActive,
  autoPlay = true,
  onUserMuteToggle,
  onChapterIndexChange,
  containerRef,
}: UseVideoPlaybackOptions): VideoPlaybackState {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null)
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element
    setVideoElement(element)
  }, [])

  const [paused, setPaused] = useState(true)
  const [ended, setEnded] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [bufferedEnd, setBufferedEnd] = useState(0)
  const [muted, setMuted] = useState(!voiceActive)
  const [autoMuted, setAutoMuted] = useState(false)
  const [playbackRate, setPlaybackRateState] = useState<number>(1)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [controlsVisible, setControlsVisible] = useState(true)

  // Live mirrors so we can synchronously capture playback state before any src swap
  const liveRef = useRef({
    mediaKey: '',
    time: 0,
    rate: 1,
    wasPaused: true,
    voiceActive,
    autoPlay,
    chapters,
    lastReportedChapter: -1,
  })
  liveRef.current.voiceActive = voiceActive
  liveRef.current.autoPlay = autoPlay
  liveRef.current.chapters = chapters

  const pendingRestoreRef = useRef<PendingRestore | null>(null)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onChapterRef = useRef(onChapterIndexChange)
  onChapterRef.current = onChapterIndexChange

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  const revealControls = useCallback(
    (autoHide = true) => {
      setControlsVisible(true)
      clearHideTimer()
      if (autoHide) {
        hideTimerRef.current = setTimeout(() => {
          const v = videoRef.current
          if (v && !v.paused && !v.ended) {
            setControlsVisible(false)
          }
        }, 2800)
      }
    },
    [clearHideTimer],
  )

  const toggleControls = useCallback(() => {
    setControlsVisible(prev => {
      const next = !prev
      clearHideTimer()
      if (next) {
        hideTimerRef.current = setTimeout(() => {
          const v = videoRef.current
          if (v && !v.paused && !v.ended) {
            setControlsVisible(false)
          }
        }, 2800)
      }
      return next
    })
  }, [clearHideTimer])

  const attemptPlay = useCallback((video: HTMLVideoElement) => {
    const promise = video.play()
    if (!promise || typeof promise.catch !== 'function') return
    const srcAtPlay = video.getAttribute('src')
    promise.catch((error: unknown) => {
      if (
        videoRef.current !== video ||
        video.getAttribute('src') !== srcAtPlay ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) return
      // Browser blocked unmuted autoplay -> fall back to muted playback & show unmute chip
      if (!video.muted) {
        video.muted = true
        setMuted(true)
        setAutoMuted(true)
        video.play().catch(() => {
          setPaused(true)
        })
      } else {
        setPaused(true)
      }
    })
  }, [])

  // Imperative src / chapter management: captures { time, rate, wasPaused } synchronously
  // BEFORE assigning video.src so theme swaps NEVER lose playback position or pause state,
  // and chapter switches NEVER reload or remount the <video> element!
  useEffect(() => {
    const video = videoElement
    if (!video) return

    const prevSrc = video.getAttribute('src')
    const prevKey = liveRef.current.mediaKey

    if (!src) {
      liveRef.current.mediaKey = mediaKey
      video.pause()
      video.removeAttribute('src')
      video.load()
      setPaused(true)
      setEnded(false)
      setBuffering(false)
      setError(null)
      setCurrentTime(0)
      setDuration(0)
      return
    }

    const isSameSrc = prevSrc === src
    const isThemeSwap = !isSameSrc && prevSrc !== null && prevKey === mediaKey

    if (isSameSrc) {
      // Chaptered single-video step change: seek smoothly without reloading <video>
      liveRef.current.mediaKey = mediaKey
      if (chapter && Number.isFinite(chapter.start)) {
        const current = video.currentTime
        const outsideChapter =
          current < chapter.start - 0.15 ||
          (Number.isFinite(chapter.end) && chapter.end > chapter.start && current > chapter.end - 0.05)
        if (outsideChapter) {
          try {
            video.currentTime = chapter.start
            setCurrentTime(chapter.start)
          } catch {
            // ignore seek before metadata
          }
        }
      }
      return
    }

    // Capture exact live playback state synchronously BEFORE resetting src
    if (isThemeSwap) {
      const capturedTime =
        Number.isFinite(video.currentTime) && video.currentTime > 0
          ? video.currentTime
          : liveRef.current.time
      pendingRestoreRef.current = {
        time: capturedTime,
        rate: video.playbackRate || liveRef.current.rate || 1,
        wasPaused: video.paused,
      }
    } else {
      pendingRestoreRef.current = {
        time: chapter && Number.isFinite(chapter.start) ? chapter.start : 0,
        rate: liveRef.current.rate || 1,
        wasPaused: !liveRef.current.autoPlay,
      }
      setAutoMuted(false)
    }

    liveRef.current.mediaKey = mediaKey
    setError(null)
    setBuffering(true)
    setEnded(false)

    if (!isThemeSwap) video.muted = !liveRef.current.voiceActive
    setMuted(video.muted)
    video.src = src
    video.load()
  }, [videoElement, src, mediaKey, chapter])

  // Sync external voiceActive prop into video element
  useEffect(() => {
    const video = videoElement
    if (!video) return
    if (voiceActive && autoMuted) return
    const shouldBeMuted = !voiceActive
    if (video.muted !== shouldBeMuted) {
      video.muted = shouldBeMuted
      setMuted(shouldBeMuted)
    }
  }, [videoElement, voiceActive, autoMuted])

  // Native HTML5 video event bindings (single source of truth)
  useEffect(() => {
    const video = videoElement
    if (!video) return

    const updateBuffered = () => {
      if (video.buffered.length > 0) {
        setBufferedEnd(video.buffered.end(video.buffered.length - 1))
      } else {
        setBufferedEnd(0)
      }
    }

    const onLoadedMetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0
      setDuration(dur)
      setError(null)

      const pending = pendingRestoreRef.current
      pendingRestoreRef.current = null

      if (pending) {
        const clampedTime =
          dur > 0 ? Math.min(pending.time, Math.max(0, dur - 0.08)) : Math.max(0, pending.time)
        try {
          if (clampedTime > 0) {
            video.currentTime = clampedTime
          }
          video.playbackRate = pending.rate
          setPlaybackRateState(pending.rate)
          liveRef.current.rate = pending.rate
          setCurrentTime(clampedTime)
        } catch {
          // ignore seek errors on unready streams
        }
        if (pending.wasPaused) {
          setPaused(true)
          setBuffering(false)
          return
        }
      }

      if (pending || liveRef.current.autoPlay) {
        attemptPlay(video)
      }
    }

    const onTimeUpdate = () => {
      const t = video.currentTime
      liveRef.current.time = t
      setCurrentTime(t)
      updateBuffered()

      const chList = liveRef.current.chapters
      if (chList.length > 1) {
        for (let i = chList.length - 1; i >= 0; i--) {
          const ch = chList[i]!
          if (t >= ch.start - 0.05 && t < ch.end) {
            if (liveRef.current.lastReportedChapter !== ch.index) {
              liveRef.current.lastReportedChapter = ch.index
              onChapterRef.current?.(ch.index)
            }
            break
          }
        }
      }
    }

    const onPlay = () => {
      liveRef.current.wasPaused = false
      setPaused(false)
      setEnded(false)
      setBuffering(false)
      revealControls(true)
    }

    const onPause = () => {
      liveRef.current.wasPaused = true
      setPaused(true)
      setBuffering(false)
      revealControls(false)
    }

    const onEnded = () => {
      liveRef.current.wasPaused = true
      setPaused(true)
      setEnded(true)
      setBuffering(false)
      revealControls(false)
    }

    const onWaiting = () => setBuffering(true)
    const onCanPlay = () => setBuffering(false)
    const onPlaying = () => {
      setBuffering(false)
      setPaused(false)
      setEnded(false)
    }

    const onRateChange = () => {
      const r = video.playbackRate || 1
      liveRef.current.rate = r
      setPlaybackRateState(r)
    }

    const onVolumeChange = () => {
      setMuted(video.muted || video.volume === 0)
    }

    const onError = () => {
      setBuffering(false)
      setPaused(true)
      setError('Unable to load walkthrough video.')
      revealControls(false)
    }

    video.addEventListener('loadedmetadata', onLoadedMetadata)
    video.addEventListener('timeupdate', onTimeUpdate)
    video.addEventListener('progress', updateBuffered)
    video.addEventListener('play', onPlay)
    video.addEventListener('playing', onPlaying)
    video.addEventListener('pause', onPause)
    video.addEventListener('ended', onEnded)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('canplay', onCanPlay)
    video.addEventListener('ratechange', onRateChange)
    video.addEventListener('volumechange', onVolumeChange)
    video.addEventListener('error', onError)

    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata)
      video.removeEventListener('timeupdate', onTimeUpdate)
      video.removeEventListener('progress', updateBuffered)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('ended', onEnded)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('canplay', onCanPlay)
      video.removeEventListener('ratechange', onRateChange)
      video.removeEventListener('volumechange', onVolumeChange)
      video.removeEventListener('error', onError)
    }
  }, [videoElement, attemptPlay, revealControls])

  // Track fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      const el = containerRef.current
      setIsFullscreen(Boolean(el && document.fullscreenElement === el))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [containerRef])

  useEffect(() => clearHideTimer, [clearHideTimer])

  const play = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    if (v.ended) v.currentTime = 0
    attemptPlay(v)
  }, [attemptPlay])

  const pause = useCallback(() => {
    videoRef.current?.pause()
  }, [])

  const togglePlay = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0
      attemptPlay(v)
    } else {
      v.pause()
    }
  }, [attemptPlay])

  const seekTo = useCallback((seconds: number) => {
    const v = videoRef.current
    if (!v) return
    const dur = Number.isFinite(v.duration) ? v.duration : 0
    const next = Math.max(0, dur > 0 ? Math.min(dur, seconds) : seconds)
    try {
      v.currentTime = next
      liveRef.current.time = next
      setCurrentTime(next)
      if (v.ended && next < dur - 0.1) setEnded(false)
    } catch {
      // ignore seek failure before metadata
    }
  }, [])

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const v = videoRef.current
      if (!v) return
      seekTo((v.currentTime || 0) + deltaSeconds)
    },
    [seekTo],
  )

  const toggleMute = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    const nextMuted = !v.muted
    v.muted = nextMuted
    setMuted(nextMuted)
    if (!nextMuted) setAutoMuted(false)
    onUserMuteToggle?.(nextMuted)
  }, [onUserMuteToggle])

  const unmuteFromAutoplay = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    v.muted = false
    setMuted(false)
    setAutoMuted(false)
  }, [])

  const setPlaybackRate = useCallback((rate: number) => {
    const v = videoRef.current
    const safeRate = Math.max(0.25, Math.min(4, rate))
    liveRef.current.rate = safeRate
    setPlaybackRateState(safeRate)
    if (v) v.playbackRate = safeRate
  }, [])

  const cyclePlaybackRate = useCallback(() => {
    const idx = DEFAULT_PLAYBACK_RATES.indexOf(
      playbackRate as (typeof DEFAULT_PLAYBACK_RATES)[number],
    )
    const next = DEFAULT_PLAYBACK_RATES[(idx + 1) % DEFAULT_PLAYBACK_RATES.length]!
    setPlaybackRate(next)
  }, [playbackRate, setPlaybackRate])

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    if (document.fullscreenElement === el) {
      document.exitFullscreen?.().catch(() => {})
    } else {
      el.requestFullscreen?.().catch(() => {})
    }
  }, [containerRef])

  const retry = useCallback(() => {
    const v = videoRef.current
    if (!v || !src) return
    setError(null)
    setBuffering(true)
    pendingRestoreRef.current = {
      time: liveRef.current.time,
      rate: liveRef.current.rate,
      wasPaused: false,
    }
    v.src = src
    v.load()
  }, [src])

  return {
    videoRef,
    attachVideo,
    playing: !paused && !ended,
    paused,
    ended,
    buffering,
    currentTime,
    duration,
    bufferedEnd,
    muted,
    autoMuted,
    playbackRate,
    isFullscreen,
    error,
    controlsVisible,
    togglePlay,
    play,
    pause,
    seekTo,
    seekBy,
    toggleMute,
    unmuteFromAutoplay,
    cyclePlaybackRate,
    setPlaybackRate,
    toggleFullscreen,
    retry,
    revealControls,
    toggleControls,
  }
}
