import { useEffect, useId, useRef } from 'react'
import { formatMathPreview, type StepAnswerSpec } from './mathParser'
import { MathText } from './MathText'

export type MathInputEvaluation =
  | 'idle'
  | 'incorrect-retry'
  | 'incorrect'
  | 'correct'

/** Accepts `'unsubmitted'` as a backwards-compatible alias for `'idle'` */
export type MathInputEvaluationInput = MathInputEvaluation | 'unsubmitted'

export type MathInputChip = {
  label: string
  token: string
  /** Number of characters to move the caret backwards after insertion */
  back?: number
  /** Accessible button label for screen readers */
  ariaLabel?: string
}

export type MathInputProps = {
  id?: string
  label?: string
  value: string
  spec: Exclude<StepAnswerSpec, { kind: 'choice' }>
  placeholder?: string
  evaluation?: MathInputEvaluationInput
  feedback?: string
  /** Diagnostic hint that stays visible while editing after an incorrect-retry */
  pinnedHint?: string
  active?: boolean
  chips?: readonly MathInputChip[]
  className?: string
  onChange: (next: string) => void
  onSubmit: () => void
}

function defaultChipsForKind(
  kind: Exclude<StepAnswerSpec, { kind: 'choice' }>['kind'],
): readonly MathInputChip[] {
  if (kind === 'number') {
    return [
      { label: '√', token: 'sqrt()', back: 1, ariaLabel: 'Insert square root' },
      { label: '/', token: '/', ariaLabel: 'Insert fraction slash' },
      { label: '−', token: '-', ariaLabel: 'Insert minus sign' },
    ]
  }
  if (kind === 'circle') {
    return [
      { label: 'x²', token: 'x^2', ariaLabel: 'Insert x squared' },
      { label: 'y²', token: 'y^2', ariaLabel: 'Insert y squared' },
      { label: '( )²', token: '()^2', back: 3, ariaLabel: 'Insert squared parentheses' },
      { label: '=', token: ' = ', ariaLabel: 'Insert equals sign' },
    ]
  }
  if (kind === 'line') {
    return [
      { label: 'y =', token: 'y = ', ariaLabel: 'Insert y equals' },
      { label: 'x =', token: 'x = ', ariaLabel: 'Insert x equals' },
      { label: '/', token: '/', ariaLabel: 'Insert fraction slash' },
      { label: '−', token: '-', ariaLabel: 'Insert minus sign' },
    ]
  }
  return [
    {
      label: '( , )',
      token: '(, )',
      back: 3,
      ariaLabel: 'Insert coordinate pair parentheses',
    },
    { label: '/', token: '/', ariaLabel: 'Insert fraction slash' },
    { label: '−', token: '-', ariaLabel: 'Insert minus sign' },
  ]
}

export function MathInput({
  id,
  label,
  value,
  spec,
  placeholder,
  evaluation = 'idle',
  feedback,
  pinnedHint,
  active = false,
  chips: customChips,
  className,
  onChange,
  onSubmit,
}: MathInputProps) {
  const autoId = useId()
  const inputId = id ?? `sx-math-input-${autoId}`
  const feedbackId = `${inputId}-feedback`
  const answerId = `${inputId}-answer`

  const inputRef = useRef<HTMLInputElement>(null)
  const insertRafRef = useRef<number>(0)
  const lastSelectionRef = useRef<{ start: number; end: number } | null>(null)

  const normalizedEval: MathInputEvaluation =
    evaluation === 'unsubmitted' ? 'idle' : evaluation

  // Keep editable on incorrect-retry so the learner never has to click "Try again" just to fix a sign
  const locked =
    normalizedEval === 'correct' || normalizedEval === 'incorrect'

  useEffect(() => {
    return () => {
      if (insertRafRef.current) cancelAnimationFrame(insertRafRef.current)
    }
  }, [])

  useEffect(() => {
    if (active && !locked) {
      const rafId = requestAnimationFrame(() => inputRef.current?.focus())
      return () => cancelAnimationFrame(rafId)
    }
    return undefined
  }, [active, locked])

  const rememberSelection = () => {
    const el = inputRef.current
    if (!el) return
    lastSelectionRef.current = {
      start: el.selectionStart ?? value.length,
      end: el.selectionEnd ?? value.length,
    }
  }

  const insertToken = (token: string, cursorBack = 0) => {
    const el = inputRef.current
    if (!el) {
      onChange(value + token)
      return
    }
    const focused = document.activeElement === el
    const saved = lastSelectionRef.current
    const start = focused
      ? (el.selectionStart ?? value.length)
      : saved
        ? Math.min(saved.start, value.length)
        : value.length
    const end = focused
      ? (el.selectionEnd ?? value.length)
      : saved
        ? Math.min(saved.end, value.length)
        : value.length

    const selectedText = value.slice(start, end)
    let inserted = token
    let caretOffset = token.length - cursorBack
    if (
      selectedText.length > 0 &&
      cursorBack > 0 &&
      cursorBack < token.length
    ) {
      const prefix = token.slice(0, token.length - cursorBack)
      const suffix = token.slice(token.length - cursorBack)
      inserted = prefix + selectedText + suffix
      caretOffset = prefix.length + selectedText.length
    }

    const next = value.slice(0, start) + inserted + value.slice(end)
    const nextPos = start + caretOffset
    lastSelectionRef.current = { start: nextPos, end: nextPos }
    onChange(next)

    if (insertRafRef.current) cancelAnimationFrame(insertRafRef.current)
    insertRafRef.current = requestAnimationFrame(() => {
      insertRafRef.current = 0
      el.focus()
      el.setSelectionRange(nextPos, nextPos)
    })
  }

  const chips = customChips ?? defaultChipsForKind(spec.kind)
  const preview = formatMathPreview(value)
  const showPreview = value.trim().length > 0 && preview !== value.trim()
  const activeHint =
    normalizedEval !== 'correct'
      ? feedback ?? (normalizedEval === 'idle' ? pinnedHint : undefined)
      : undefined
  const showAnswer =
    normalizedEval === 'correct' || normalizedEval === 'incorrect'

  const describedByIds: string[] = []
  if (activeHint) describedByIds.push(feedbackId)
  if (showAnswer) describedByIds.push(answerId)

  const wrapClasses = ['sx-math-input-wrap', className]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={wrapClasses}>
      {label && (
        <label htmlFor={inputId} className="sx-math-input-label">
          {label}
        </label>
      )}

      <div className="sx-math-input-box" data-evaluation={normalizedEval}>
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          className="sx-math-input-field"
          value={value}
          disabled={locked}
          placeholder={placeholder ?? 'Type your answer'}
          aria-label={label ? undefined : (placeholder ?? 'Math answer')}
          aria-invalid={
            normalizedEval === 'incorrect' ||
            normalizedEval === 'incorrect-retry' ||
            undefined
          }
          aria-describedby={
            describedByIds.length > 0 ? describedByIds.join(' ') : undefined
          }
          onChange={e => {
            rememberSelection()
            onChange(e.target.value)
          }}
          onSelect={rememberSelection}
          onKeyUp={rememberSelection}
          onMouseUp={rememberSelection}
          onBlur={rememberSelection}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (normalizedEval === 'idle' && value.trim().length === 0) return
              onSubmit()
            }
          }}
          autoComplete="off"
          spellCheck={false}
        />
        {showPreview && (
          <span className="sx-math-input-preview" aria-hidden="true">
            {preview}
          </span>
        )}
      </div>

      {!locked && chips.length > 0 && (
        <div
          className="sx-math-chips"
          role="group"
          aria-label="Math symbols"
        >
          {chips.map(c => (
            <button
              key={`${c.label}-${c.token}`}
              type="button"
              className="sx-math-chip"
              aria-label={c.ariaLabel ?? `Insert ${c.label}`}
              onMouseDown={e => e.preventDefault()}
              onClick={() => insertToken(c.token, c.back ?? 0)}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {showAnswer && (
        <div
          id={answerId}
          className={`sx-math-inline-note ${normalizedEval === 'correct' ? 'is-correct' : 'is-hint'}`}
        >
          Answer:{' '}
          <strong>
            <MathText text={spec.display} />
          </strong>
        </div>
      )}

      {activeHint && (
        <div
          id={feedbackId}
          role="status"
          aria-live="polite"
          className="sx-math-inline-note is-hint"
        >
          <MathText text={activeHint} />
        </div>
      )}
    </div>
  )
}

export const BrilliantMathInput = MathInput
export type BrilliantMathInputProps = MathInputProps
