import { useEffect, useState, type ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { shouldIgnoreShortcut } from './types'

export interface ExplanationStep {
  id?: string
  title?: ReactNode
  visual?: ReactNode
  body: ReactNode
  detail?: ReactNode
}

export interface ExplanationContentProps {
  steps: readonly ExplanationStep[]
  title?: string
  inline?: boolean
  isLast?: boolean
  canContinue?: boolean
  continueLabel?: string
  doneLabel?: string
  initialStep?: number
  onClose: () => void
  onContinue?: () => void
  className?: string
}

export interface ExplanationModalProps {
  steps: readonly ExplanationStep[]
  open: boolean
  title?: string
  isLast?: boolean
  canContinue?: boolean
  continueLabel?: string
  doneLabel?: string
  initialStep?: number
  onClose: () => void
  onContinue?: () => void
  className?: string
}

function CaretIcon({ direction }: { direction: 'left' | 'right' | 'down' }) {
  const deg = direction === 'down' ? 180 : direction === 'left' ? -90 : 90
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 12 8"
      aria-hidden="true"
      style={{ transform: `rotate(${deg}deg)` }}
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M11.7071 6.14644L10.2929 7.56065L6.00001 3.26776L1.70712 7.56065L0.292908 6.14644L6.00001 0.439331L11.7071 6.14644Z"
      />
    </svg>
  )
}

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

export function ExplanationContent({
  steps,
  title = 'Explanation',
  inline = false,
  isLast = false,
  canContinue = true,
  continueLabel,
  doneLabel = 'Done',
  initialStep = 0,
  onClose,
  onContinue,
  className = '',
}: ExplanationContentProps) {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(Math.max(0, steps.length - 1), initialStep)),
  )

  useEffect(() => {
    setIndex(Math.max(0, Math.min(Math.max(0, steps.length - 1), initialStep)))
  }, [steps, initialStep])

  useEffect(() => {
    if (steps.length === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (shouldIgnoreShortcut(e.target, { allowInsideDialog: !inline })) return

      if (e.key === 'ArrowRight') {
        e.preventDefault()
        setIndex(i => Math.min(steps.length - 1, i + 1))
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setIndex(i => Math.max(0, i - 1))
      } else if (e.key === 'Home') {
        e.preventDefault()
        setIndex(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        setIndex(steps.length - 1)
      } else if (e.key === 'Escape' && inline) {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [steps.length, inline, onClose])

  if (steps.length === 0) return null

  const safeIndex = Math.min(index, steps.length - 1)
  const step = steps[safeIndex]!
  const last = safeIndex === steps.length - 1
  const advanceLabel = !canContinue
    ? doneLabel
    : continueLabel ?? (isLast ? 'Finish' : 'Continue')

  return (
    <div
      className={['sx-ui-exp-shell', inline ? 'is-inline' : '', className].filter(Boolean).join(' ')}
      data-syntax-ui="explanation-content"
    >
      <header className="sx-ui-exp-header">
        {inline ? (
          <h2 className="sx-ui-exp-title">{title}</h2>
        ) : (
          <Dialog.Title className="sx-ui-exp-title">{title}</Dialog.Title>
        )}

        {inline ? (
          <button
            type="button"
            className="sx-ui-exp-close"
            aria-label="Close explanation"
            onClick={onClose}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        ) : (
          <Dialog.Close className="sx-ui-exp-close" aria-label="Close explanation">
            <span className="sx-ui-exp-desktop-icon">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </span>
            <span className="sx-ui-exp-mobile-icon">
              <CaretIcon direction="down" />
            </span>
          </Dialog.Close>
        )}
      </header>

      <div className="sx-ui-exp-body">
        {step.visual && <div className="sx-ui-exp-visual">{step.visual}</div>}
        <div className="sx-ui-exp-copy" aria-live="polite">
          {step.title && <h3 className="sx-ui-exp-step-title">{step.title}</h3>}
          <div className="sx-ui-exp-step-body">{step.body}</div>
          {step.detail && <div className="sx-ui-exp-step-detail">{step.detail}</div>}
        </div>
      </div>

      <footer className="sx-ui-exp-footer" data-last={last ? 'true' : undefined}>
        <div className="sx-ui-exp-prev-wrap">
          <button
            type="button"
            className="sx-ui-exp-step-btn"
            aria-label="Previous step"
            disabled={safeIndex === 0}
            onClick={() => setIndex(Math.max(0, safeIndex - 1))}
          >
            <span className="sx-ui-exp-desktop-icon">
              <CaretIcon direction="left" />
            </span>
            <span className="sx-ui-exp-mobile-icon">
              <ArrowIcon />
            </span>
          </button>
        </div>

        <div
          className="sx-ui-exp-dots"
          role="group"
          aria-label={`Explanation steps, step ${safeIndex + 1} of ${steps.length}`}
        >
          {steps.map((s, idx) => {
            const isCurrent = idx === safeIndex
            return (
              <button
                key={s.id ?? idx}
                type="button"
                className={`sx-ui-exp-dot-btn${isCurrent ? ' is-current' : ''}`}
                aria-label={`Go to step ${idx + 1} of ${steps.length}`}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => setIndex(idx)}
              >
                <span className="sx-ui-exp-dot" aria-hidden="true" />
              </button>
            )
          })}
        </div>

        <div className="sx-ui-exp-next-wrap">
          <button
            type="button"
            className="sx-ui-exp-step-btn sx-ui-exp-next-btn"
            aria-label="Next step"
            disabled={last}
            onClick={() => setIndex(Math.min(steps.length - 1, safeIndex + 1))}
          >
            <span className="sx-ui-exp-desktop-icon">
              <CaretIcon direction="right" />
            </span>
            <span className="sx-ui-exp-mobile-icon">
              <ArrowIcon right />
            </span>
          </button>
        </div>

        {last && (
          <button
            type="button"
            className="sx-ui-lesson-action is-primary sx-ui-exp-advance"
            onClick={() => {
              onClose()
              if (canContinue) onContinue?.()
            }}
          >
            <span>{advanceLabel}</span>
          </button>
        )}
      </footer>
    </div>
  )
}

export function ExplanationModal({
  steps,
  open,
  title = 'Explanation',
  isLast = false,
  canContinue = true,
  continueLabel,
  doneLabel,
  initialStep = 0,
  onClose,
  onContinue,
  className = '',
}: ExplanationModalProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="sx-ui-dialog-backdrop sx-ui-exp-backdrop" />
        <Dialog.Popup
          className={['sx-ui-exp-popup', className].filter(Boolean).join(' ')}
          data-syntax-ui="explanation-modal"
        >
          {open && (
            <ExplanationContent
              steps={steps}
              title={title}
              isLast={isLast}
              canContinue={canContinue}
              continueLabel={continueLabel}
              doneLabel={doneLabel}
              initialStep={initialStep}
              onClose={onClose}
              onContinue={onContinue}
            />
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
