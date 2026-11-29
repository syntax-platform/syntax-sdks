import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Switch } from '@base-ui/react/switch'
import { SYNTAX_UI_VERSION } from './types'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  fullWidth?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', fullWidth = false, className = '', type = 'button', ...rest },
  ref,
) {
  const classes = [
    'sx-ui-btn',
    `is-${variant}`,
    `is-${size}`,
    fullWidth ? 'is-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      data-syntax-ui="button"
      data-syntax-ui-version={SYNTAX_UI_VERSION}
      {...rest}
    />
  )
})

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: 'sm' | 'md' | 'lg'
  tone?: 'surface' | 'secondary'
}

export function Card({
  padding = 'md',
  tone = 'surface',
  className = '',
  ...rest
}: CardProps) {
  const classes = ['sx-ui-card', `is-pad-${padding}`, `is-${tone}`, className]
    .filter(Boolean)
    .join(' ')
  return <div className={classes} data-syntax-ui="card" {...rest} />
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
}

export function Badge({ tone = 'neutral', className = '', ...rest }: BadgeProps) {
  const classes = ['sx-ui-badge', `is-${tone}`, className].filter(Boolean).join(' ')
  return <span className={classes} data-syntax-ui="badge" {...rest} />
}

export interface ProgressBarProps {
  value: number
  max: number
  label?: string
  showCount?: boolean
  className?: string
}

export function ProgressBar({
  value,
  max,
  label,
  showCount = false,
  className = '',
}: ProgressBarProps) {
  const safeMax = Math.max(1, max)
  const clamped = Math.max(0, Math.min(safeMax, value))
  const pct = Math.round((clamped / safeMax) * 100)

  return (
    <div
      className={['sx-ui-progress-wrap', className].filter(Boolean).join(' ')}
      data-syntax-ui="progress"
    >
      {(label || showCount) && (
        <div className="sx-ui-progress-meta">
          {label && <span className="sx-ui-progress-label">{label}</span>}
          {showCount && (
            <span className="sx-ui-progress-count">
              {clamped} / {safeMax}
            </span>
          )}
        </div>
      )}
      <div
        className="sx-ui-progress-track"
        role="progressbar"
        aria-label={label ?? 'Progress'}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
      >
        <div className="sx-ui-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export interface SpinnerProps {
  label?: string
  size?: 'sm' | 'md'
  className?: string
}

export function Spinner({ label = 'Loading', size = 'sm', className = '' }: SpinnerProps) {
  return (
    <span
      className={['sx-ui-spinner', `is-${size}`, className].filter(Boolean).join(' ')}
      role="status"
      aria-label={label}
      data-syntax-ui="spinner"
    />
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  ariaLabel?: string
}

export interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: readonly SegmentedOption<T>[]
  onChange: (value: T) => void
  disabled?: boolean
  loading?: boolean
  className?: string
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  loading,
  className = '',
}: SegmentedProps<T>) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      disabled={disabled || loading}
      className={['sx-ui-segmented', className].filter(Boolean).join(' ')}
      data-syntax-ui="segmented"
      onValueChange={next => {
        const option = options.find(opt => opt.value === next)
        if (option) onChange(option.value)
      }}
    >
      {options.map(option => {
        const isCurrentLoading = Boolean(loading && option.value === value)
        const optAriaLabel =
          option.ariaLabel ?? (typeof option.label === 'string' ? option.label : undefined)
        return (
          <Radio.Root
            key={option.value}
            value={option.value}
            render={<span />}
            className="sx-ui-segment"
            aria-label={optAriaLabel}
          >
            <span className={`sx-ui-segment-label${isCurrentLoading ? ' is-invisible' : ''}`}>
              {option.label}
            </span>
            {isCurrentLoading && (
              <span className="sx-ui-segment-loader">
                <Spinner label="Saving" />
              </span>
            )}
          </Radio.Root>
        )
      })}
    </RadioGroup>
  )
}

export interface ToggleProps {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
  loading?: boolean
  className?: string
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled,
  loading,
  className = '',
}: ToggleProps) {
  return (
    <span
      className={['sx-ui-toggle-space', className].filter(Boolean).join(' ')}
      aria-busy={loading || undefined}
      data-syntax-ui="toggle"
    >
      <Switch.Root
        aria-label={label}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled || loading}
        className={`sx-ui-switch${loading ? ' is-invisible' : ''}`}
      >
        <Switch.Thumb className="sx-ui-switch-thumb" />
      </Switch.Root>
      {loading && <Spinner label="Saving" />}
    </span>
  )
}

export interface InlineNoteProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: 'neutral' | 'info' | 'hint' | 'warning' | 'correct' | 'danger'
  title?: ReactNode
  children: ReactNode
}

export function InlineNote({
  tone = 'neutral',
  title,
  children,
  className = '',
  ...rest
}: InlineNoteProps) {
  return (
    <div
      className={['sx-ui-inline-note', `is-${tone}`, className].filter(Boolean).join(' ')}
      data-syntax-ui="inline-note"
      data-tone={tone}
      {...rest}
    >
      {title && <div className="sx-ui-inline-note-title">{title}</div>}
      <div className="sx-ui-inline-note-body">{children}</div>
    </div>
  )
}

export interface StatChipProps extends HTMLAttributes<HTMLDivElement> {
  label: ReactNode
  value: ReactNode
  tone?: 'neutral' | 'blue' | 'teal' | 'amber' | 'green' | 'violet' | 'danger'
}

export function StatChip({
  label,
  value,
  tone = 'neutral',
  className = '',
  ...rest
}: StatChipProps) {
  return (
    <div
      className={['sx-ui-stat-chip', `is-${tone}`, className].filter(Boolean).join(' ')}
      data-syntax-ui="stat-chip"
      {...rest}
    >
      <span className="sx-ui-stat-chip-label">{label}</span>
      <strong className="sx-ui-stat-chip-value">{value}</strong>
    </div>
  )
}

export interface StatChipBarProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode
}

export function StatChipBar({ children, className = '', ...rest }: StatChipBarProps) {
  return (
    <div
      className={['sx-ui-stat-chip-bar', className].filter(Boolean).join(' ')}
      data-syntax-ui="stat-chip-bar"
      {...rest}
    >
      {children}
    </div>
  )
}
