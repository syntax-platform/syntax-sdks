import {
  isValidExpressionName,
  isValidShapeName,
  type SemaExpressionName,
  type SemaShapeName,
  type SemaState,
} from '../sema/Sema'
import type {
  CompanionAccentToken,
  CompanionKeyframe,
  CompanionPromptCue,
  CompanionPromptSide,
  CompanionTrack,
  CompanionWordTiming,
} from './types'

const VALID_STATES = new Set<string>([
  'idle',
  'checkbox',
  'notify',
  'thinking',
  'wink',
  'wide',
  'alert',
  'exclaim',
  'sleep',
  'egg',
  'hexagon',
  'play',
  'orbit',
  'swirl',
  'burst',
  'comet',
  'speaking',
  'guiding',
  'nodding',
  'bobbing',
  'nudge',
  'celebrate',
  'focus',
  'spinner',
])

const VALID_ACCENTS = new Set<CompanionAccentToken>([
  'blue',
  'teal',
  'amber',
  'green',
  'red',
  'violet',
  'ink',
])

const VALID_SIDES = new Set<CompanionPromptSide>(['auto', 'left', 'right', 'top', 'bottom'])

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function finiteNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function asOptionalString(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const trimmed = v.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Strictly validates and normalizes an untrusted companion track JSON payload.
 * Returns `null` if the payload is malformed rather than throwing.
 */
export function parseCompanionTrack(raw: unknown): CompanionTrack | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>

  if (!Array.isArray(obj.keyframes)) return null

  const version = finiteNumber(obj.version) ?? 1
  const fps = clamp(finiteNumber(obj.fps) ?? 30, 1, 240)
  const aspectRatio = clamp(finiteNumber(obj.aspectRatio) ?? 16 / 9, 0.25, 4)
  const rawDuration = finiteNumber(obj.duration)

  const keyframes: CompanionKeyframe[] = []
  for (const item of obj.keyframes) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const kf = item as Record<string, unknown>
    const t = finiteNumber(kf.t)
    const x = finiteNumber(kf.x)
    const y = finiteNumber(kf.y)
    if (t === null || x === null || y === null || t < 0) return null

    const lookX = clamp(finiteNumber(kf.lookX) ?? 0, -1, 1)
    const lookY = clamp(finiteNumber(kf.lookY) ?? 0, -1, 1)
    const rawState = typeof kf.state === 'string' && VALID_STATES.has(kf.state) ? kf.state : 'idle'
    const expression: SemaExpressionName | null = isValidExpressionName(kf.expression)
      ? kf.expression
      : null
    const shape: SemaShapeName | null = isValidShapeName(kf.shape) ? kf.shape : null
    const scale = clamp(finiteNumber(kf.scale) ?? 1, 0.25, 3)

    keyframes.push({
      t,
      x: clamp(x, 0, 1),
      y: clamp(y, 0, 1),
      lookX,
      lookY,
      state: rawState as SemaState,
      expression,
      shape,
      scale,
      speaking: typeof kf.speaking === 'boolean' ? kf.speaking : undefined,
    })
  }
  keyframes.sort((a, b) => a.t - b.t)

  const prompts: CompanionPromptCue[] = []
  if (obj.prompts !== undefined) {
    if (!Array.isArray(obj.prompts)) return null
    for (const item of obj.prompts) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const p = item as Record<string, unknown>
      const start = finiteNumber(p.start)
      const end = finiteNumber(p.end)
      if (start === null || end === null || start < 0 || end < start) continue
      const accent =
        typeof p.accent === 'string' && VALID_ACCENTS.has(p.accent as CompanionAccentToken)
          ? (p.accent as CompanionAccentToken)
          : undefined
      const side =
        typeof p.side === 'string' && VALID_SIDES.has(p.side as CompanionPromptSide)
          ? (p.side as CompanionPromptSide)
          : undefined

      prompts.push({
        start,
        end,
        callout: asOptionalString(p.callout),
        say: asOptionalString(p.say),
        subtitle: asOptionalString(p.subtitle),
        mode: asOptionalString(p.mode) ?? undefined,
        accent,
        side,
      })
    }
    prompts.sort((a, b) => a.start - b.start)
  }

  const words: CompanionWordTiming[] = []
  if (obj.words !== undefined) {
    if (!Array.isArray(obj.words)) return null
    for (const item of obj.words) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const w = item as Record<string, unknown>
      const text = asOptionalString(w.text)
      const start = finiteNumber(w.start)
      const end = finiteNumber(w.end)
      if (!text || start === null || end === null || start < 0 || end < start) continue
      words.push({ text, start, end })
    }
    words.sort((a, b) => a.start - b.start)
  }

  const derivedDuration = Math.max(
    rawDuration !== null && rawDuration >= 0 ? rawDuration : 0,
    keyframes.length > 0 ? keyframes[keyframes.length - 1]!.t : 0,
    prompts.length > 0 ? prompts[prompts.length - 1]!.end : 0,
    words.length > 0 ? words[words.length - 1]!.end : 0,
  )

  return {
    version,
    voice: typeof obj.voice === 'string' ? obj.voice : undefined,
    fps,
    duration: derivedDuration,
    aspectRatio,
    keyframes,
    prompts,
    words,
  }
}

export const MAX_COMPANION_TRACK_CACHE = 24

/**
 * Bounded LRU cache (max 24 entries by default) for fetched & parsed companion tracks.
 */
export class CompanionTrackCache {
  private readonly maxEntries: number
  private readonly map = new Map<string, CompanionTrack>()

  constructor(maxEntries = MAX_COMPANION_TRACK_CACHE) {
    this.maxEntries = Math.max(1, maxEntries)
  }

  get size(): number {
    return this.map.size
  }

  get(key: string): CompanionTrack | undefined {
    const val = this.map.get(key)
    if (val === undefined) return undefined
    // Refresh recency
    this.map.delete(key)
    this.map.set(key, val)
    return val
  }

  set(key: string, value: CompanionTrack): void {
    if (this.map.has(key)) {
      this.map.delete(key)
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey)
      }
    }
    this.map.set(key, value)
  }

  has(key: string): boolean {
    return this.map.has(key)
  }

  clear(): void {
    this.map.clear()
  }
}

const sharedTrackCache = new CompanionTrackCache(MAX_COMPANION_TRACK_CACHE)

export function getCachedCompanionTrack(url: string): CompanionTrack | undefined {
  return sharedTrackCache.get(url)
}

export function clearCompanionTrackCache(): void {
  sharedTrackCache.clear()
}

export async function loadCompanionTrack(
  url: string,
  signal?: AbortSignal,
): Promise<CompanionTrack | null> {
  const cached = sharedTrackCache.get(url)
  if (cached) return cached
  try {
    const response = await fetch(url, { signal })
    if (!response.ok) return null
    const raw: unknown = await response.json()
    const parsed = parseCompanionTrack(raw)
    if (!parsed) return null
    sharedTrackCache.set(url, parsed)
    return parsed
  } catch {
    return null
  }
}

const DEFAULT_KEYFRAME: CompanionKeyframe = {
  t: 0,
  x: 0.16,
  y: 0.22,
  lookX: 0.5,
  lookY: 0.3,
  state: 'speaking',
  expression: 'attentive',
  shape: 'jenson',
  scale: 1,
  speaking: true,
}

export function sampleCompanionTrack(track: CompanionTrack, t: number): CompanionKeyframe {
  const kfs = track.keyframes
  if (kfs.length === 0) return { ...DEFAULT_KEYFRAME, t: Number.isFinite(t) ? Math.max(0, t) : 0 }

  const time = Number.isFinite(t) ? t : 0
  if (time <= kfs[0]!.t) return kfs[0]!
  if (time >= kfs[kfs.length - 1]!.t) return kfs[kfs.length - 1]!

  let lo = 0
  let hi = kfs.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (kfs[mid]!.t <= time) lo = mid
    else hi = mid
  }

  const a = kfs[lo]!
  const b = kfs[hi]!
  const span = Math.max(1e-5, b.t - a.t)
  const u = clamp((time - a.t) / span, 0, 1)
  const s = u * u * (3 - 2 * u)

  return {
    t: time,
    x: clamp(a.x + (b.x - a.x) * s, 0, 1),
    y: clamp(a.y + (b.y - a.y) * s, 0, 1),
    lookX: clamp(a.lookX + (b.lookX - a.lookX) * s, -1, 1),
    lookY: clamp(a.lookY + (b.lookY - a.lookY) * s, -1, 1),
    state: u < 0.85 ? a.state : b.state,
    expression: u < 0.85 ? a.expression : b.expression,
    shape: u < 0.85 ? a.shape : b.shape,
    scale: clamp((a.scale ?? 1) + ((b.scale ?? 1) - (a.scale ?? 1)) * s, 0.25, 3),
    speaking: u < 0.85 ? a.speaking : b.speaking,
  }
}

/**
 * Finds the active prompt cue at timestamp `t` strictly within cue bounds
 * (with small lead/trail tolerance for smooth reading). Returns `null` outside bounds.
 */
export function findActivePrompt(
  track: CompanionTrack | null,
  t: number,
): CompanionPromptCue | null {
  if (!track || track.prompts.length === 0 || !Number.isFinite(t)) return null
  const prompts = track.prompts
  for (let i = prompts.length - 1; i >= 0; i--) {
    const p = prompts[i]!
    if (t >= p.start - 0.04 && t <= p.end + 0.08) {
      return p
    }
  }
  return null
}

/**
 * Binary-search word timing lookup.
 * Returns the index of the currently spoken word (or the most recently spoken
 * word between pauses), or `-1` before the first word starts.
 */
export function findActiveWordIndex(
  words: readonly CompanionWordTiming[],
  t: number,
): number {
  const n = words.length
  if (n === 0 || !Number.isFinite(t)) return -1
  if (t < words[0]!.start - 0.03) return -1

  // Binary search for the last word with word.start - 0.03 <= t
  let lo = 0
  let hi = n - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (words[mid]!.start - 0.03 <= t) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }

  // Check if the candidate (or its immediate neighbor) actively spans t
  const candidate = words[lo]!
  if (t >= candidate.start - 0.03 && t <= candidate.end + 0.08) {
    return lo
  }
  if (lo > 0) {
    const prev = words[lo - 1]!
    if (t >= prev.start - 0.03 && t <= prev.end + 0.08) {
      return lo - 1
    }
  }
  // Between words after speech has started: keep highlighting the most recent spoken word
  return candidate.start <= t ? lo : lo - 1
}

export interface CaptionClauseWindow {
  words: readonly CompanionWordTiming[]
  activeLocalIdx: number
}

const CLAUSE_BREAK_RE = /[.!?;:,]$/

/**
 * Groups timed words into natural clause-aware caption windows up to `maxWords`,
 * breaking preferentially on sentence/clause punctuation instead of mid-phrase.
 */
export function buildClauseCaptionWindow(
  words: readonly CompanionWordTiming[],
  activeIdx: number,
  maxWords = 10,
): CaptionClauseWindow | null {
  if (words.length === 0) return null
  const safeMax = Math.max(3, maxWords)

  // Partition into clause chunks
  const chunks: { start: number; end: number }[] = []
  let chunkStart = 0
  for (let i = 0; i < words.length; i++) {
    const len = i - chunkStart + 1
    const isPunctBreak = CLAUSE_BREAK_RE.test(words[i]!.text) && len >= 3
    const isFull = len >= safeMax
    if (isPunctBreak || isFull || i === words.length - 1) {
      chunks.push({ start: chunkStart, end: i + 1 })
      chunkStart = i + 1
    }
  }

  const targetIdx = activeIdx >= 0 ? Math.min(words.length - 1, activeIdx) : 0
  const chunk =
    chunks.find(c => targetIdx >= c.start && targetIdx < c.end) ?? chunks[0]!

  return {
    words: words.slice(chunk.start, chunk.end),
    activeLocalIdx: activeIdx >= 0 ? activeIdx - chunk.start : -1,
  }
}
