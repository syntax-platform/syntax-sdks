import type { DrawTheme, InkColor, SemanticInkColor } from '../types'

export const SEMANTIC_COLORS: readonly SemanticInkColor[] = [
  'ink',
  'blue',
  'teal',
  'amber',
  'green',
  'violet',
  'red',
]

export const SEMANTIC_COLOR_LABELS: Readonly<Record<SemanticInkColor, string>> = {
  ink: 'Ink',
  blue: 'Blue',
  teal: 'Teal',
  amber: 'Amber',
  green: 'Green',
  violet: 'Violet',
  red: 'Red',
}

/**
 * Semantic ink palette tuned for WCAG AA contrast on:
 * - Light paper: #FFFFFF
 * - Warm-charcoal dark paper: #141414 and elevated surface #1C1C1C
 */
export const SEMANTIC_PALETTE: Readonly<
  Record<DrawTheme, Readonly<Record<SemanticInkColor, string>>>
> = {
  light: {
    ink: '#141414',
    blue: '#2563EB',
    teal: '#0D7A6F',
    amber: '#B45309',
    green: '#15803D',
    violet: '#6D28D9',
    red: '#DC2626',
  },
  dark: {
    ink: '#F2F2F2',
    blue: '#60A5FA',
    teal: '#2DD4BF',
    amber: '#FBBF24',
    green: '#4ADE80',
    violet: '#A78BFA',
    red: '#F87171',
  },
}

export const PAPER_SURFACES: Readonly<
  Record<DrawTheme, { readonly bg: string; readonly elevated: string; readonly pattern: string; readonly patternMajor: string }>
> = {
  light: {
    bg: '#FFFFFF',
    elevated: '#F7F7F8',
    pattern: 'rgba(20, 20, 20, 0.14)',
    patternMajor: 'rgba(20, 20, 20, 0.22)',
  },
  dark: {
    bg: '#141414',
    elevated: '#1C1C1C',
    pattern: 'rgba(242, 242, 242, 0.13)',
    patternMajor: 'rgba(242, 242, 242, 0.2)',
  },
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

export function isSemanticColor(color: string): color is SemanticInkColor {
  return color in SEMANTIC_PALETTE.light
}

export function resolveInkColor(color: InkColor, theme: DrawTheme = 'light'): string {
  if (isSemanticColor(color)) {
    return SEMANTIC_PALETTE[theme][color]
  }
  if (typeof color === 'string' && HEX_COLOR_RE.test(color)) {
    return color
  }
  return SEMANTIC_PALETTE[theme].ink
}
