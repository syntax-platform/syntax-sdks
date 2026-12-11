import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { BuiltinToolIcon } from './RadialMenu'

export interface DrawWorkspaceToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly openLabel?: string
  readonly closeLabel?: string
  readonly children?: ReactNode
}

export function DrawWorkspaceToggle({
  open, onOpenChange, openLabel = 'Open drawing workspace', closeLabel = 'Close drawing workspace',
  children, className, ...props
}: DrawWorkspaceToggleProps) {
  const label = open ? closeLabel : openLabel
  return (
    <button type="button" title={label} aria-label={label} {...props}
      className={['sx-draw-toggle', className].filter(Boolean).join(' ')}
      aria-expanded={open} onClick={() => onOpenChange(!open)}>
      {children ?? <BuiltinToolIcon id="pen" />}
    </button>
  )
}
