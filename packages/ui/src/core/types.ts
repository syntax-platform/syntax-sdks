import { useEffect, useState } from 'react'

export const SYNTAX_UI_VERSION = '0.1.0'

export type EvaluationState = 'idle' | 'incorrect-retry' | 'incorrect' | 'correct'

/**
 * Returns true when a global keyboard shortcut should be ignored because focus
 * is inside a text input, editable area, shortcut-exempt subtree, or modal/menu.
 */
export function shouldIgnoreShortcut(
  target: EventTarget | null,
  options?: { allowInsideDialog?: boolean },
): boolean {
  const el = target instanceof HTMLElement ? target : null
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    el?.isContentEditable ||
    Boolean(el?.closest('[data-syntax-ignore-shortcuts]'))
  ) {
    return true
  }
  if (
    !options?.allowInsideDialog &&
    typeof document !== 'undefined' &&
    Boolean(document.querySelector('[role="dialog"], [role="menu"]'))
  ) {
    return true
  }
  return false
}

export function readDocumentTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.getAttribute('data-theme') === 'dark' ||
    document.body?.getAttribute('data-theme') === 'dark'
    ? 'dark'
    : 'light'
}

export function useDocumentTheme(override?: 'light' | 'dark'): 'light' | 'dark' {
  const [detected, setDetected] = useState<'light' | 'dark'>(readDocumentTheme)

  useEffect(() => {
    if (override) return
    const update = () => setDetected(readDocumentTheme())
    update()
    const obs = new MutationObserver(update)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    if (document.body) {
      obs.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] })
    }
    return () => obs.disconnect()
  }, [override])

  return override ?? detected
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    const attrReduced = document.documentElement.getAttribute('data-reduced-motion') === 'true'
    const mediaReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    return attrReduced || mediaReduced
  })

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const check = () => {
      const attrReduced = document.documentElement.getAttribute('data-reduced-motion') === 'true'
      setReduced(attrReduced || Boolean(mq?.matches))
    }
    check()
    mq?.addEventListener?.('change', check)
    const obs = new MutationObserver(check)
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-reduced-motion'],
    })
    return () => {
      mq?.removeEventListener?.('change', check)
      obs.disconnect()
    }
  }, [])

  return reduced
}
