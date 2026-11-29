import type { ReactNode } from 'react'
import type { SemaExpressionName, SemaShapeName, SemaState } from '../sema/Sema'

export type CompanionPromptDisplayMode = 'callout' | 'bubble' | 'subtitle' | 'all' | 'off'

export type CompanionAccentToken =
  | 'blue'
  | 'teal'
  | 'amber'
  | 'green'
  | 'red'
  | 'violet'
  | 'ink'

export type CompanionPromptSide = 'auto' | 'left' | 'right' | 'top' | 'bottom'

export interface CompanionKeyframe {
  t: number
  /** Normalized 0..1 stage X coordinate */
  x: number
  /** Normalized 0..1 stage Y coordinate */
  y: number
  /** Normalized -1..1 horizontal eye gaze */
  lookX: number
  /** Normalized -1..1 vertical eye gaze */
  lookY: number
  state: SemaState
  expression?: SemaExpressionName | null
  shape?: SemaShapeName | null
  scale?: number
  speaking?: boolean
}

export interface CompanionPromptCue {
  start: number
  end: number
  callout?: string | null
  say?: string | null
  subtitle?: string | null
  mode?: string
  accent?: CompanionAccentToken
  side?: CompanionPromptSide
}

export interface CompanionWordTiming {
  text: string
  start: number
  end: number
}

export interface CompanionTrack {
  version: number
  voice?: string
  fps: number
  duration: number
  aspectRatio: number
  keyframes: CompanionKeyframe[]
  prompts: CompanionPromptCue[]
  words: CompanionWordTiming[]
}

export interface WalkthroughMediaSource {
  light?: string
  dark?: string
  poster?: string
  /** Optional WebVTT URL for native `<track kind="captions" />` accessibility. */
  captionsVtt?: string
  captionsLabel?: string
  captionsLang?: string
  /** Inline companion track object or URL to fetch & validate. */
  companionTrack?: CompanionTrack | string | null
}

export interface WalkthroughChapter {
  start: number
  end: number
  label?: string
}

export interface WalkthroughStep {
  id: string
  label: string
  title?: ReactNode
  summary?: ReactNode
  caption?: string
  /** Per-step dedicated video source (per-step mode). */
  media?: WalkthroughMediaSource
  /** Chapter time range inside `lens.video` (chaptered single-video mode). */
  chapter?: WalkthroughChapter
  /** Static visual fallback when video is unavailable or user toggles fallback view. */
  fallbackVisual?: ReactNode
  /** Static fallback summary lines. */
  fallbackLines?: readonly ReactNode[]
}

export interface WalkthroughLens {
  id: string
  label: string
  /** Optional shared video source when steps are chapters inside one video. */
  video?: WalkthroughMediaSource
  steps: readonly WalkthroughStep[]
}

export interface WalkthroughRescue {
  id: string
  title: string
  message?: ReactNode
  ctaLabel?: string
}

export interface WalkthroughSpec {
  id: string
  title?: string
  lenses: readonly WalkthroughLens[]
  rescue?: WalkthroughRescue
}
