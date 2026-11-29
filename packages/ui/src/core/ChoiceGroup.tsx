import { useEffect, useState, type ReactNode } from 'react'
import { shouldIgnoreShortcut, type EvaluationState } from './types'

export interface ChoiceOption {
  id: string
  label: ReactNode
  detail?: ReactNode
  /** Optional plain-text fallback used for compact auto-grid sizing & screen-reader hints. */
  plainText?: string
}

export interface ChoiceGroupProps {
  options: readonly ChoiceOption[]
  selected: readonly string[]
  multiple?: boolean
  layout?: 'auto' | 'column' | 'grid' | 'steps'
  evaluation?: EvaluationState
  correctIds?: readonly string[]
  disabled?: boolean
  /** Enables global 1-9 number key shortcuts when true (default true). */
  active?: boolean
  label?: string
  /** Optional caption shown above the list; pass `null` to suppress default captions. */
  caption?: ReactNode
  showShortcutIndex?: boolean
  onToggle: (id: string) => void
  className?: string
}

function CheckIcon() {
  return (
    <svg width="13" height="11" viewBox="0 0 13 11" fill="none" aria-hidden="true">
      <path
        d="M1.5 5.6L4.8 9L11.5 1.8"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CrossIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path
        d="M2 2L9 9M9 2L2 9"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function estimateOptionLength(opt: ChoiceOption): number {
  if (opt.detail) return 40
  if (typeof opt.plainText === 'string') return opt.plainText.length
  if (typeof opt.label === 'string') return opt.label.length
  if (typeof opt.label === 'number') return String(opt.label).length
  return 24
}

export function ChoiceGroup({
  options,
  selected,
  multiple = false,
  layout = 'auto',
  evaluation = 'idle',
  correctIds = [],
  disabled = false,
  active = true,
  label,
  caption,
  showShortcutIndex = false,
  onToggle,
  className = '',
}: ChoiceGroupProps) {
  const locked = disabled || evaluation !== 'idle'
  const [focusedIdx, setFocusedIdx] = useState<number>(-1)

  const isSteps = layout === 'steps'
  const maxLen = options.length > 0 ? Math.max(...options.map(estimateOptionLength)) : 0
  const isCompactGrid =
    layout === 'grid' ||
    (layout === 'auto' && !multiple && maxLen <= 14 && options.length >= 3 && options.length <= 4)

  const resolvedLayoutClass = isSteps
    ? 'is-steps'
    : isCompactGrid
      ? 'is-grid'
      : 'is-column'

  const resolvedCaption =
    caption !== undefined
      ? caption
      : multiple
        ? 'Select all that apply'
        : isSteps
          ? 'Choose the step with the issue'
          : null

  const resolvedAriaLabel =
    label ?? (multiple ? 'Answer choices (select all that apply)' : 'Answer choices')

  useEffect(() => {
    if (!active || locked || options.length === 0) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || shouldIgnoreShortcut(e.target)) {
        return
      }
      const idx = Number(e.key) - 1
      if (Number.isInteger(idx) && idx >= 0 && idx < options.length) {
        e.preventDefault()
        const targetOpt = options[idx]
        if (targetOpt) onToggle(targetOpt.id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, locked, options, onToggle])

  const selectedFirstIdx = options.findIndex(opt => selected.includes(opt.id))
  const rovingTargetIdx =
    focusedIdx >= 0 && focusedIdx < options.length
      ? focusedIdx
      : selectedFirstIdx >= 0
        ? selectedFirstIdx
        : 0

  return (
    <div
      className={['sx-ui-choice-wrap', className].filter(Boolean).join(' ')}
      data-syntax-ui="choice-group"
    >
      {resolvedCaption !== null && (
        <div className="sx-ui-choice-caption">{resolvedCaption}</div>
      )}

      <div
        className={`sx-ui-choice-list ${resolvedLayoutClass}`}
        role={multiple ? 'group' : 'radiogroup'}
        aria-label={resolvedAriaLabel}
        onKeyDown={e => {
          if (locked || options.length === 0) return
          const isNext = e.key === 'ArrowDown' || e.key === 'ArrowRight'
          const isPrev = e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          const isHome = e.key === 'Home'
          const isEnd = e.key === 'End'
          if (!isNext && !isPrev && !isHome && !isEnd) return

          e.preventDefault()
          const buttons = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-choice-option]'),
          )
          const activeEl = document.activeElement as HTMLButtonElement | null
          const activeBtnIdx = activeEl ? buttons.indexOf(activeEl) : -1
          const curIdx = activeBtnIdx >= 0 ? activeBtnIdx : rovingTargetIdx

          let nextIdx = curIdx
          if (isHome) nextIdx = 0
          else if (isEnd) nextIdx = options.length - 1
          else nextIdx = (curIdx + (isNext ? 1 : -1) + options.length) % options.length

          setFocusedIdx(nextIdx)
          buttons[nextIdx]?.focus()
          if (!multiple) {
            const nextOpt = options[nextIdx]
            if (nextOpt && !selected.includes(nextOpt.id)) {
              onToggle(nextOpt.id)
            }
          }
        }}
      >
        {options.map((opt, idx) => {
          const isSelected = selected.includes(opt.id)
          const isRight = correctIds.includes(opt.id)
          let state: 'idle' | 'selected' | 'correct' | 'wrong' | 'missed' = 'idle'
          if (evaluation !== 'idle') {
            if (isSelected && isRight) state = 'correct'
            else if (isSelected && !isRight) state = 'wrong'
            else if (!isSelected && isRight && evaluation === 'incorrect') state = 'missed'
          } else if (isSelected) {
            state = 'selected'
          }

          const tabIndex = locked
            ? -1
            : multiple
              ? 0
              : idx === rovingTargetIdx
                ? 0
                : -1

          return (
            <button
              key={opt.id}
              type="button"
              role={multiple ? 'checkbox' : 'radio'}
              aria-checked={isSelected}
              tabIndex={tabIndex}
              disabled={locked}
              data-choice-option={opt.id}
              data-selected={isSelected ? 'true' : undefined}
              data-state={state}
              className={`sx-ui-choice-btn${isCompactGrid ? ' is-compact' : ''}${isSteps ? ' is-step-row' : ''}`}
              onFocus={() => setFocusedIdx(idx)}
              onClick={() => !locked && onToggle(opt.id)}
            >
              {isSteps && (
                <span className="sx-ui-choice-step-num" aria-hidden="true">
                  {idx + 1}
                </span>
              )}

              {!isSteps && showShortcutIndex && (
                <span className="sx-ui-choice-index" aria-hidden="true">
                  {idx + 1}
                </span>
              )}

              {!isSteps && multiple && (
                <span
                  className="sx-ui-choice-checkbox"
                  data-checked={isSelected ? 'true' : undefined}
                  aria-hidden="true"
                >
                  {isSelected && <CheckIcon />}
                </span>
              )}

              {!isSteps && !multiple && !isCompactGrid && (
                <span
                  className="sx-ui-choice-radio"
                  data-checked={isSelected ? 'true' : undefined}
                  aria-hidden="true"
                >
                  <i />
                </span>
              )}

              <span className="sx-ui-choice-copy">
                <span className="sx-ui-choice-label">{opt.label}</span>
                {opt.detail && <span className="sx-ui-choice-detail">{opt.detail}</span>}
              </span>

              {evaluation !== 'idle' &&
                (state === 'correct' || state === 'wrong' || state === 'missed') && (
                  <span className={`sx-ui-choice-badge is-${state}`} aria-hidden="true">
                    {state === 'wrong' ? <CrossIcon /> : <CheckIcon />}
                  </span>
                )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
