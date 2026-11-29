import type { ReactNode } from 'react'

export const CIRCLED_NUMERALS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'] as const

export interface StepLedgerItem {
  id?: string
  label: ReactNode
  detail?: ReactNode
  status?: 'default' | 'active' | 'done'
}

export interface StepLedgerProps {
  items: readonly StepLedgerItem[]
  activeIndex?: number
  onSelect?: (index: number) => void
  ariaLabel?: string
  className?: string
}

export function StepLedger({
  items,
  activeIndex,
  onSelect,
  ariaLabel = 'Step ledger',
  className = '',
}: StepLedgerProps) {
  return (
    <ol
      className={['sx-ui-step-ledger', className].filter(Boolean).join(' ')}
      aria-label={ariaLabel}
      data-syntax-ui="step-ledger"
    >
      {items.map((item, idx) => {
        const isCurrent = activeIndex === idx || item.status === 'active'
        const isDone = item.status === 'done'
        const numeral = CIRCLED_NUMERALS[idx] ?? `${idx + 1}.`
        const content = (
          <>
            <span className="sx-ui-step-ledger-num" aria-hidden="true">
              {numeral}
            </span>
            <span className="sx-ui-step-ledger-copy">
              <span className="sx-ui-step-ledger-label">{item.label}</span>
              {item.detail && <span className="sx-ui-step-ledger-detail">{item.detail}</span>}
            </span>
          </>
        )

        return (
          <li
            key={item.id ?? idx}
            className={`sx-ui-step-ledger-item${isCurrent ? ' is-current' : ''}${isDone ? ' is-done' : ''}`}
          >
            {onSelect ? (
              <button
                type="button"
                className="sx-ui-step-ledger-btn"
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onSelect(idx)}
              >
                {content}
              </button>
            ) : (
              <div className="sx-ui-step-ledger-row" aria-current={isCurrent ? 'step' : undefined}>
                {content}
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export interface StepInspectorItem {
  id?: string
  label: ReactNode
  detail?: ReactNode
}

export interface StepInspectorProps {
  steps: readonly StepInspectorItem[]
  activeIndex: number
  onSelect: (index: number) => void
  ariaLabel?: string
  className?: string
}

export function StepInspector({
  steps,
  activeIndex,
  onSelect,
  ariaLabel = 'Inspect steps',
  className = '',
}: StepInspectorProps) {
  return (
    <div
      className={['sx-ui-step-inspector', className].filter(Boolean).join(' ')}
      role="list"
      aria-label={ariaLabel}
      data-syntax-ui="step-inspector"
      onKeyDown={e => {
        if (steps.length === 0) return
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
        e.preventDefault()
        const buttons = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-inspector-step]'),
        )
        const curIdx = buttons.indexOf(document.activeElement as HTMLButtonElement)
        const baseIdx = curIdx >= 0 ? curIdx : Math.max(0, activeIndex)
        let nextIdx = baseIdx
        if (e.key === 'Home') nextIdx = 0
        else if (e.key === 'End') nextIdx = steps.length - 1
        else nextIdx = (baseIdx + (e.key === 'ArrowDown' ? 1 : -1) + steps.length) % steps.length
        onSelect(nextIdx)
        buttons[nextIdx]?.focus()
      }}
    >
      {steps.map((step, idx) => {
        const isCurrent = idx === activeIndex
        return (
          <button
            key={step.id ?? idx}
            type="button"
            role="listitem"
            data-inspector-step={idx}
            aria-current={isCurrent ? 'step' : undefined}
            className={`sx-ui-step-inspector-row${isCurrent ? ' is-current' : ''}`}
            onClick={() => onSelect(idx)}
          >
            <span className="sx-ui-step-inspector-num" aria-hidden="true">
              {idx + 1}
            </span>
            <span className="sx-ui-step-inspector-copy">
              <span className="sx-ui-step-inspector-label">{step.label}</span>
              {step.detail && <span className="sx-ui-step-inspector-detail">{step.detail}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}
