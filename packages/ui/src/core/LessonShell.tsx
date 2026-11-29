import { useEffect, type ReactNode } from 'react'
import { Sema, type SemaState } from '../sema/Sema'
import { Badge, Button, Card, ProgressBar } from './Primitives'
import { SYNTAX_UI_VERSION, shouldIgnoreShortcut, type EvaluationState } from './types'

function ArrowIcon({ right = false }: { right?: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      style={{ transform: `rotate(${right ? 90 : -90}deg)` }}
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M1.89614 8.94751L0.474304 7.52568L8 -1.55877e-05L15.5257 7.52568L14.1039 8.94751L9.00541 3.84905L9.00541 16L6.99464 16L6.99463 3.84902L1.89614 8.94751Z"
      />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8.00006 6.58577L3.05027 1.63599L1.63606 3.0502L6.58585 7.99999L1.63605 12.9498L3.05026 14.364L8.00006 9.4142L12.9498 14.3639L14.364 12.9497L9.41427 7.99999L14.364 3.05029L12.9498 1.63608L8.00006 6.58577Z"
      />
    </svg>
  )
}

export interface LessonHeaderProps {
  title: string
  subtitle?: string
  stepIndex: number
  stepCount: number
  furthestStep?: number
  onBack?: () => void
  backLabel?: string
  onNavigate?: (offset: -1 | 1) => void
  checkStates?: readonly EvaluationState[]
  activeCheckIndex?: number
  rightSlot?: ReactNode
  className?: string
}

export function LessonHeader({
  title,
  subtitle,
  stepIndex,
  stepCount,
  furthestStep,
  onBack,
  backLabel = 'Back',
  onNavigate,
  checkStates,
  activeCheckIndex,
  rightSlot,
  className = '',
}: LessonHeaderProps) {
  const safeCount = Math.max(1, stepCount)
  const safeIndex = Math.max(0, Math.min(safeCount - 1, stepIndex))
  const safeStep = safeIndex + 1
  const maxReachable = furthestStep ?? safeCount - 1

  return (
    <header
      className={['sx-ui-lesson-header', className].filter(Boolean).join(' ')}
      data-syntax-ui="lesson-header"
    >
      <div className="sx-ui-lesson-header-top">
        <div className="sx-ui-lesson-header-left">
          {onBack && (
            <Button
              variant="ghost"
              size="sm"
              className="sx-ui-lesson-back-btn"
              onClick={onBack}
              aria-label={backLabel}
            >
              <CloseIcon />
              <span>{backLabel}</span>
            </Button>
          )}
          <div className="sx-ui-lesson-title-group">
            <h1 className="sx-ui-lesson-title">{title}</h1>
            {subtitle && <p className="sx-ui-lesson-subtitle">{subtitle}</p>}
          </div>
        </div>
        <div className="sx-ui-lesson-header-right">
          {rightSlot}
          <Badge tone="neutral">
            Step {safeStep} of {safeCount}
          </Badge>
        </div>
      </div>

      <div className="sx-ui-lesson-progress-row">
        {onNavigate && (
          <button
            type="button"
            className="sx-ui-lesson-nav-arrow"
            aria-label="Previous step"
            disabled={safeIndex <= 0}
            onClick={() => onNavigate(-1)}
          >
            <ArrowIcon />
          </button>
        )}

        <ProgressBar value={safeStep} max={safeCount} label={`${title} progress`} />

        {checkStates && checkStates.length > 0 && (
          <div
            className="sx-ui-lesson-check-dots"
            aria-label={
              activeCheckIndex !== undefined
                ? `Check ${activeCheckIndex + 1} of ${checkStates.length}`
                : `${checkStates.length} checks`
            }
          >
            {checkStates.map((evalState, idx) => (
              <span
                key={idx}
                className="sx-ui-lesson-check-dot"
                data-current={activeCheckIndex === idx ? 'true' : undefined}
                data-evaluation={evalState}
              />
            ))}
          </div>
        )}

        {onNavigate && (
          <button
            type="button"
            className="sx-ui-lesson-nav-arrow"
            aria-label="Next step"
            disabled={safeIndex >= maxReachable || safeIndex >= safeCount - 1}
            onClick={() => onNavigate(1)}
          >
            <ArrowIcon right />
          </button>
        )}
      </div>
    </header>
  )
}

export interface LessonFooterProps {
  evaluation?: EvaluationState
  isProblem?: boolean
  isLast?: boolean
  canCheck?: boolean
  onCheck?: () => void
  onRetry?: () => void
  onContinue?: () => void
  onSkip?: () => void
  onExplain?: () => void
  explanationSeen?: boolean
  allowWhyOnRetry?: boolean
  primaryLabel?: string
  explainLabel?: string
  skipLabel?: string
  feedbackTitle?: ReactNode
  feedbackDetail?: ReactNode
  leftSlot?: ReactNode
  className?: string
}

export function LessonFooter({
  evaluation = 'idle',
  isProblem = false,
  isLast = false,
  canCheck = true,
  onCheck,
  onRetry,
  onContinue,
  onSkip,
  onExplain,
  explanationSeen = false,
  allowWhyOnRetry = false,
  primaryLabel,
  explainLabel = 'Why?',
  skipLabel = 'Skip',
  feedbackTitle,
  feedbackDetail,
  leftSlot,
  className = '',
}: LessonFooterProps) {
  const feedback = isProblem && evaluation !== 'idle'
  const isRetry = feedback && evaluation === 'incorrect-retry'
  const emphasizeWhy = Boolean(onExplain && evaluation === 'incorrect' && !explanationSeen)

  const resolvedPrimaryLabel =
    primaryLabel ??
    (isRetry
      ? 'Try again'
      : isProblem && !feedback
        ? 'Check'
        : isLast
          ? 'Finish'
          : 'Continue')

  const handlePrimary = () => {
    if (isRetry) onRetry?.()
    else if (isProblem && !feedback) onCheck?.()
    else onContinue?.()
  }

  const primaryDisabled = isProblem && !feedback && !canCheck

  const statusAnnouncement = feedback
    ? evaluation === 'correct'
      ? 'Correct.'
      : isRetry
        ? 'Not quite. Try again.'
        : 'Incorrect.'
    : ''

  return (
    <footer
      className={['sx-ui-lesson-footer-bar', className].filter(Boolean).join(' ')}
      data-syntax-ui="lesson-footer"
      data-feedback={feedback ? 'true' : undefined}
      data-evaluation={evaluation}
    >
      <span className="sx-ui-sr-only" role="status" aria-live="polite">
        {statusAnnouncement}
      </span>

      {(leftSlot || feedbackTitle || feedbackDetail) && (
        <div className="sx-ui-lesson-footer-lead">
          {leftSlot}
          {(feedbackTitle || feedbackDetail) && (
            <div className="sx-ui-lesson-footer-copy">
              {feedbackTitle && (
                <div className="sx-ui-lesson-footer-title">{feedbackTitle}</div>
              )}
              {feedbackDetail && (
                <div className="sx-ui-lesson-footer-detail">{feedbackDetail}</div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="sx-ui-lesson-footer-actions">
        {feedback && onExplain && (!isRetry || allowWhyOnRetry) && (
          <button
            type="button"
            className={`sx-ui-lesson-action is-why${emphasizeWhy ? '' : ' is-muted'}`}
            onClick={onExplain}
          >
            <span>{explainLabel}</span>
          </button>
        )}

        <button
          type="button"
          className={`sx-ui-lesson-action is-primary${emphasizeWhy ? ' is-muted' : ''}`}
          disabled={primaryDisabled}
          onClick={handlePrimary}
        >
          <span>{resolvedPrimaryLabel}</span>
        </button>

        {isProblem && (!feedback || isRetry) && onSkip && (
          <button type="button" className="sx-ui-lesson-skip" onClick={onSkip}>
            {skipLabel}
          </button>
        )}
      </div>
    </footer>
  )
}

export interface LessonShellProps {
  header?: ReactNode
  footer?: ReactNode
  children: ReactNode
  maxWidth?: number
  evaluation?: EvaluationState
  className?: string
}

export function LessonShell({
  header,
  footer,
  children,
  maxWidth = 820,
  evaluation = 'idle',
  className = '',
}: LessonShellProps) {
  return (
    <div
      className={['sx-ui-lesson-shell', className].filter(Boolean).join(' ')}
      style={{ maxWidth: `${maxWidth}px` }}
      data-syntax-ui="lesson-shell"
      data-syntax-ui-version={SYNTAX_UI_VERSION}
      data-evaluation={evaluation !== 'idle' ? evaluation : undefined}
    >
      {header}
      <div className="sx-ui-lesson-body">{children}</div>
      {footer && <div className="sx-ui-lesson-footer">{footer}</div>}
    </div>
  )
}

export interface CheckBarProps {
  status?: 'idle' | 'correct' | 'incorrect' | 'incorrect-retry' | 'info'
  feedback?: ReactNode
  hint?: ReactNode
  primaryLabel: string
  primaryDisabled?: boolean
  onPrimary: () => void
  secondaryLabel?: string
  onSecondary?: () => void
  semaState?: SemaState
  /** Custom mascot slot; pass `null` to hide, omit for default `<Sema />`. */
  mascot?: ReactNode
  className?: string
}

export function CheckBar({
  status = 'idle',
  feedback,
  hint,
  primaryLabel,
  primaryDisabled = false,
  onPrimary,
  secondaryLabel,
  onSecondary,
  semaState,
  mascot,
  className = '',
}: CheckBarProps) {
  const resolvedSema: SemaState =
    semaState ??
    (status === 'correct'
      ? 'celebrate'
      : status === 'incorrect' || status === 'incorrect-retry'
        ? 'guiding'
        : 'idle')

  const renderedMascot =
    mascot === undefined ? <Sema state={resolvedSema} size={34} /> : mascot

  return (
    <div
      className={['sx-ui-checkbar', `is-${status}`, className].filter(Boolean).join(' ')}
      data-syntax-ui="check-bar"
    >
      <div className="sx-ui-checkbar-copy">
        {renderedMascot !== null && (
          <div className="sx-ui-checkbar-sema" aria-hidden="true">
            {renderedMascot}
          </div>
        )}
        <div className="sx-ui-checkbar-text" role="status" aria-live="polite">
          {feedback && <div className="sx-ui-checkbar-feedback">{feedback}</div>}
          {hint && <div className="sx-ui-checkbar-hint">{hint}</div>}
        </div>
      </div>
      <div className="sx-ui-checkbar-actions">
        {secondaryLabel && onSecondary && (
          <Button variant="secondary" onClick={onSecondary}>
            {secondaryLabel}
          </Button>
        )}
        <Button variant="primary" disabled={primaryDisabled} onClick={onPrimary}>
          {primaryLabel}
        </Button>
      </div>
    </div>
  )
}

export interface CompletionStat {
  label: string
  value: ReactNode
}

export interface CompletionCardProps {
  title: string
  subtitle?: ReactNode
  score?: { correct: number; total: number; label?: string }
  stats?: readonly CompletionStat[]
  primaryLabel?: string
  onPrimary?: () => void
  secondaryLabel?: string
  onSecondary?: () => void
  /** Custom mascot slot; pass `null` to hide, omit for default celebrating `<Sema />`. */
  mascot?: ReactNode
  /** Press Enter anywhere outside inputs/dialogs to trigger `onPrimary` (default `true`). */
  enterToContinue?: boolean
  className?: string
}

export function CompletionCard({
  title,
  subtitle,
  score,
  stats,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  mascot,
  enterToContinue = true,
  className = '',
}: CompletionCardProps) {
  useEffect(() => {
    if (!enterToContinue || !onPrimary) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (shouldIgnoreShortcut(e.target)) return
      if (
        e.target instanceof HTMLButtonElement ||
        e.target instanceof HTMLAnchorElement
      ) {
        return
      }
      e.preventDefault()
      onPrimary()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enterToContinue, onPrimary])

  const renderedMascot =
    mascot === undefined ? <Sema state="celebrate" size={64} /> : mascot

  const mergedStats: CompletionStat[] = [
    ...(score
      ? [
          {
            label: score.label ?? 'Score',
            value: `${score.correct} / ${score.total}`,
          },
        ]
      : []),
    ...(stats ?? []),
  ]

  return (
    <Card
      padding="lg"
      className={['sx-ui-completion', className].filter(Boolean).join(' ')}
      data-syntax-ui="completion-card"
    >
      {renderedMascot !== null && (
        <div className="sx-ui-completion-sema" aria-hidden="true">
          {renderedMascot}
        </div>
      )}
      <h2 className="sx-ui-completion-title">{title}</h2>
      {subtitle && <p className="sx-ui-completion-subtitle">{subtitle}</p>}
      {mergedStats.length > 0 && (
        <dl className="sx-ui-completion-stats">
          {mergedStats.map(stat => (
            <div key={stat.label} className="sx-ui-completion-stat">
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="sx-ui-completion-actions">
        {secondaryLabel && onSecondary && (
          <Button variant="secondary" onClick={onSecondary}>
            {secondaryLabel}
          </Button>
        )}
        {primaryLabel && onPrimary && (
          <Button variant="primary" onClick={onPrimary}>
            {primaryLabel}
          </Button>
        )}
      </div>
    </Card>
  )
}
