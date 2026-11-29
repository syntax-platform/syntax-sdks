import type { ReactNode } from 'react'

export type MathTextProps = {
  text: string
  stackedFractions?: boolean
  className?: string
}

export type FracProps = {
  num: ReactNode
  den: ReactNode
  className?: string
  ariaLabel?: string
}

export type SqrtProps = {
  children: ReactNode
  className?: string
  ariaLabel?: string
}

/**
 * Clean typographic renderer for inline and display math notation:
 * - **bold** and *italic* spans
 * - Stacked fractions like 3/4, -4/3, −24/7 when `stackedFractions` is enabled
 * - Subscripts: m_AB, m_BC, m_⊥, m⊥, x_1, y_2
 * - Superscripts: ^2, ^12, ^-1
 *
 * Uses `.sx-sr-only` + `aria-hidden="true"` visual spans for screen-reader
 * accuracy instead of ignored `aria-label` on generic `<span>` elements.
 */
function renderMathTokens(
  text: string,
  stackedFractions: boolean,
  keyPrefix: string,
): ReactNode[] {
  const pattern = stackedFractions
    ? /((?:^|(?<=[\s(=,:]))[−-]?(?<![.\d/])\d+\/\d+(?![.\d/]))|(?<![.\d/])(\d+\/\d+)(?![.\d/])|(m_[A-Za-z⊥]+)|(m⊥)|(?<![A-Za-z])([A-Za-z])_([A-Za-z0-9⊥]+)|(\^-?\d+)/g
    : /(m_[A-Za-z⊥]+)|(m⊥)|(?<![A-Za-z])([A-Za-z])_([A-Za-z0-9⊥]+)|(\^-?\d+)/g

  const out: ReactNode[] = []
  let last = 0
  let idx = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) {
      out.push(text.slice(last, match.index))
    }
    const full = match[0]
    const k = `${keyPrefix}-${idx++}`

    const fracMatch = stackedFractions ? (match[1] ?? match[2]) : undefined
    const beforeSlice = text.slice(0, match.index)
    const afterSlice = text.slice(match.index + full.length)
    const skipNonMathSlash =
      /(?:grade|level|lesson|page|unit|step|part|section)\s+$/i.test(beforeSlice) ||
      /^\s*(?:checks|lessons|pages|questions|items|correct)\b/i.test(afterSlice)

    if (fracMatch && !skipNonMathSlash) {
      const neg = full.startsWith('-') || full.startsWith('−')
      const clean = neg ? full.slice(1) : full
      const [num, den] = clean.split('/')
      const spoken = `${neg ? 'negative ' : ''}${num} over ${den}`
      out.push(
        <span key={k} className="sx-math-frac-wrap">
          <span className="sx-sr-only">{spoken}</span>
          <span className="sx-math-frac-visual" aria-hidden="true">
            {neg && <span className="sx-math-sign">−</span>}
            <span className="sx-math-frac">
              <span className="sx-math-num">{num}</span>
              <span className="sx-math-den">{den}</span>
            </span>
          </span>
        </span>,
      )
    } else if (full === 'm⊥') {
      out.push(
        <span key={k} className="sx-math-sym">
          <span className="sx-sr-only">m perpendicular</span>
          <span aria-hidden="true">
            <em>m</em>
            <sub>⊥</sub>
          </span>
        </span>,
      )
    } else if (full.includes('_')) {
      const [base, sub] = full.split('_')
      out.push(
        <span key={k} className="sx-math-sym">
          <em>{base}</em>
          <sub>{sub}</sub>
        </span>,
      )
    } else if (full.startsWith('^')) {
      out.push(<sup key={k}>{full.slice(1)}</sup>)
    } else {
      out.push(full)
    }

    last = match.index + full.length
  }

  if (last < text.length) {
    out.push(text.slice(last))
  }
  return out
}

export function MathText({
  text,
  stackedFractions = true,
  className,
}: MathTextProps) {
  const parts = text.split(
    /(\*\*[\s\S]*?\*\*|(?<![A-Za-z0-9])\*[^\s*\n](?:[^*\n]*[^\s*\n])?\*(?![A-Za-z0-9]))/g,
  )
  const content = parts.map((part, i) => {
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i}>
          {renderMathTokens(part.slice(2, -2), stackedFractions, `b${i}`)}
        </strong>
      )
    }
    if (
      part.length > 2 &&
      part.startsWith('*') &&
      part.endsWith('*') &&
      !part.startsWith('**')
    ) {
      return (
        <em key={i}>
          {renderMathTokens(part.slice(1, -1), stackedFractions, `i${i}`)}
        </em>
      )
    }
    return (
      <span key={i}>
        {renderMathTokens(part, stackedFractions, `t${i}`)}
      </span>
    )
  })

  if (className) {
    return <span className={`sx-math-text ${className}`}>{content}</span>
  }
  return <>{content}</>
}

/** Stacked fraction component for textbook equations and formula sheets */
export function Frac({ num, den, className, ariaLabel }: FracProps) {
  const classes = ['sx-math-frac', 'sx-math-frac-lg', className]
    .filter(Boolean)
    .join(' ')
  const primitiveSpoken =
    ariaLabel ??
    ((typeof num === 'string' || typeof num === 'number') &&
    (typeof den === 'string' || typeof den === 'number')
      ? `${num} over ${den}`
      : undefined)

  if (primitiveSpoken) {
    return (
      <span className="sx-math-frac-wrap">
        <span className="sx-sr-only">{primitiveSpoken}</span>
        <span className={classes} aria-hidden="true">
          <span className="sx-math-num">{num}</span>
          <span className="sx-math-den">{den}</span>
        </span>
      </span>
    )
  }

  return (
    <span className={classes}>
      <span className="sx-math-num">{num}</span>
      <span className="sx-sr-only"> over </span>
      <span className="sx-math-den">{den}</span>
    </span>
  )
}

/** True radical with crisp horizontal overbar */
export function Sqrt({ children, className, ariaLabel }: SqrtProps) {
  const classes = ['sx-math-sqrt', className].filter(Boolean).join(' ')

  if (ariaLabel) {
    return (
      <span className={classes}>
        <span className="sx-sr-only">{ariaLabel}</span>
        <span className="sx-math-sqrt-visual" aria-hidden="true">
          <span className="sx-math-sqrt-sign">√</span>
          <span className="sx-math-sqrt-body">{children}</span>
        </span>
      </span>
    )
  }

  return (
    <span className={classes}>
      <span className="sx-sr-only">square root of </span>
      <span className="sx-math-sqrt-sign" aria-hidden="true">
        √
      </span>
      <span className="sx-math-sqrt-body">{children}</span>
    </span>
  )
}
