import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Button, Card } from './Primitives'
import { CIRCLED_NUMERALS } from './StepLedger'

export interface WorkedStepItem {
  heading: ReactNode
  summary?: ReactNode
  body?: ReactNode
  /** Optional individual worked lines rendered as clean rows. */
  lines?: readonly ReactNode[]
  /** Primary visual slot for this step. */
  visual?: ReactNode
  /** Optional "given setup" visual shown prior to opening the solution visual lightbox. */
  preVisual?: ReactNode
  /** Optional full solution visual unlocked once this step is revealed. */
  solutionVisual?: ReactNode
  note?: ReactNode
}

export interface WorkedStepsProps {
  steps: readonly WorkedStepItem[]
  /** Changing resetKey resets revealed state and active step. */
  resetKey?: string | number
  activeStep?: number
  onStepChange?: (index: number) => void
  onAllRevealed?: () => void
  /** When true (default), learners click to reveal each step's body. */
  requireReveal?: boolean
  revealPrompt?: ReactNode
  revealButtonLabel?: string
  solutionVisualLabel?: string
  solutionVisualHintLocked?: ReactNode
  solutionVisualHintUnlocked?: ReactNode
  /** Optional shared pre-visual fallback used when a step has no step-level `preVisual`. */
  preVisual?: ReactNode
  showPriorLedger?: boolean
  className?: string
}

export function WorkedSteps({
  steps,
  resetKey,
  activeStep: controlledStep,
  onStepChange,
  onAllRevealed,
  requireReveal = true,
  revealPrompt = 'Try this step on your own first',
  revealButtonLabel = 'Reveal step',
  solutionVisualLabel = 'Show solution visual',
  solutionVisualHintLocked = 'Given setup shown above. Reveal this step to unlock the full visual.',
  solutionVisualHintUnlocked = 'Given setup shown above. Open the full solution visual when ready.',
  preVisual: sharedPreVisual,
  showPriorLedger = true,
  className = '',
}: WorkedStepsProps) {
  const [internalStep, setInternalStep] = useState(0)
  const [revealed, setRevealed] = useState<Record<number, boolean>>({})
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const allNotifiedRef = useRef(false)

  useEffect(() => {
    setInternalStep(0)
    setRevealed({})
    setLightboxOpen(false)
    allNotifiedRef.current = false
  }, [resetKey])

  const stepIdx = Math.max(0, Math.min(controlledStep ?? internalStep, Math.max(0, steps.length - 1)))

  useEffect(() => {
    setLightboxOpen(false)
  }, [stepIdx])

  useEffect(() => {
    if (allNotifiedRef.current || steps.length === 0) return
    if (!requireReveal || Object.keys(revealed).length >= steps.length) {
      allNotifiedRef.current = true
      onAllRevealed?.()
    }
  }, [revealed, requireReveal, steps.length, onAllRevealed])

  const current = steps[stepIdx]
  if (!current) return null

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(steps.length - 1, next))
    setInternalStep(clamped)
    onStepChange?.(clamped)
  }

  const revealCurrent = () => {
    setRevealed(prev => (prev[stepIdx] ? prev : { ...prev, [stepIdx]: true }))
    requestAnimationFrame(() => bodyRef.current?.focus())
  }

  const isRevealed = !requireReveal || Boolean(revealed[stepIdx])
  const effectivePreVisual = current.preVisual ?? sharedPreVisual
  const effectiveSolutionVisual = current.solutionVisual ?? (effectivePreVisual ? current.visual : undefined)
  const primaryVisual = effectivePreVisual ?? current.visual
  const hasSolutionLightbox = Boolean(effectivePreVisual && effectiveSolutionVisual)

  const revealedPrior = showPriorLedger
    ? steps
        .slice(0, stepIdx)
        .map((item, idx) => ({ item, idx }))
        .filter(({ idx }) => !requireReveal || Boolean(revealed[idx]))
    : []

  return (
    <Card
      className={['sx-ui-worked', className].filter(Boolean).join(' ')}
      data-syntax-ui="worked-steps"
    >
      {primaryVisual && <div className="sx-ui-worked-visual">{primaryVisual}</div>}

      {hasSolutionLightbox && (
        <div className="sx-ui-worked-visual-bar">
          <span className="sx-ui-worked-visual-hint">
            {isRevealed ? solutionVisualHintUnlocked : solutionVisualHintLocked}
          </span>
          {isRevealed && (
            <Button variant="secondary" size="sm" onClick={() => setLightboxOpen(true)}>
              {solutionVisualLabel}
            </Button>
          )}
        </div>
      )}

      {revealedPrior.length > 0 && (
        <div className="sx-ui-worked-prior" role="navigation" aria-label="Revealed previous steps">
          {revealedPrior.map(({ item, idx }) => (
            <button
              key={idx}
              type="button"
              className="sx-ui-worked-prior-row"
              onClick={() => goTo(idx)}
            >
              <span className="sx-ui-worked-prior-num" aria-hidden="true">
                {CIRCLED_NUMERALS[idx] ?? `${idx + 1}.`}
              </span>
              <span className="sx-ui-worked-prior-val">
                {item.summary ?? item.heading}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="sx-ui-worked-step-card">
        <div className="sx-ui-worked-head">
          <div className="sx-ui-worked-heading">
            <span className="sx-ui-worked-circled" aria-hidden="true">
              {CIRCLED_NUMERALS[stepIdx] ?? `${stepIdx + 1}.`}
            </span>
            <strong className="sx-ui-worked-title">{current.heading}</strong>
          </div>
          <div className="sx-ui-worked-stepper">
            <button
              type="button"
              className="sx-ui-worked-nav-btn"
              aria-label="Previous step"
              disabled={stepIdx === 0}
              onClick={() => goTo(stepIdx - 1)}
            >
              ←
            </button>
            <span className="sx-ui-worked-count" aria-live="polite">
              {stepIdx + 1}/{steps.length}
            </span>
            <button
              type="button"
              className="sx-ui-worked-nav-btn"
              aria-label="Next step"
              disabled={stepIdx >= steps.length - 1}
              onClick={() => goTo(stepIdx + 1)}
            >
              →
            </button>
          </div>
        </div>

        {isRevealed ? (
          <div
            ref={bodyRef}
            tabIndex={-1}
            aria-live="polite"
            className="sx-ui-worked-body"
          >
            {current.lines && current.lines.length > 0 && (
              <div className="sx-ui-worked-lines">
                {current.lines.map((line, i) => (
                  <div key={i} className="sx-ui-worked-line">
                    {line}
                  </div>
                ))}
              </div>
            )}
            {current.body && <div className="sx-ui-worked-content">{current.body}</div>}
            {current.note && <div className="sx-ui-worked-note">{current.note}</div>}
          </div>
        ) : (
          <div className="sx-ui-worked-gate">
            <span className="sx-ui-worked-gate-prompt">{revealPrompt}</span>
            <Button variant="secondary" size="sm" onClick={revealCurrent}>
              {revealButtonLabel}
            </Button>
          </div>
        )}
      </div>

      {hasSolutionLightbox && (
        <Dialog.Root open={lightboxOpen} onOpenChange={setLightboxOpen}>
          <Dialog.Portal>
            <Dialog.Backdrop className="sx-ui-dialog-backdrop" />
            <Dialog.Popup className="sx-ui-dialog-popup sx-ui-worked-lightbox">
              <header className="sx-ui-dialog-header">
                <div className="sx-ui-dialog-title-group">
                  <span className="sx-ui-dialog-eyebrow">Step {stepIdx + 1}</span>
                  <Dialog.Title className="sx-ui-dialog-title">{current.heading}</Dialog.Title>
                </div>
                <Dialog.Close className="sx-ui-dialog-close" aria-label="Close solution visual">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </Dialog.Close>
              </header>
              <div className="sx-ui-worked-lightbox-body">{effectiveSolutionVisual}</div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </Card>
  )
}
