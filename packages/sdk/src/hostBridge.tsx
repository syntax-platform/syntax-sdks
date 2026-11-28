import { Fragment, type ReactElement, type ReactNode, useSyncExternalStore } from 'react'
import type { ModSlotContribution, ServiceHandle, SyntaxSoundCue, SyntaxTheme } from './types'

export interface RegisteredSlotEntry {
  ownerId: string
  revision: string
  contribution: ModSlotContribution<Record<string, unknown>>
}

export interface SyntaxSdkHostBridge {
  subscribe(listener: () => void): () => void
  getTheme(): SyntaxTheme
  playSound(cue: SyntaxSoundCue): void
  getService<T extends Record<string, unknown>>(serviceId: string): ServiceHandle<T>
  getSlotEntries(slotName: string): readonly RegisteredSlotEntry[]
  renderSlotEntry?: (entry: RegisteredSlotEntry, context: Record<string, unknown>) => ReactNode
}

const EMPTY_SLOTS: readonly RegisteredSlotEntry[] = Object.freeze([])
const UNAVAILABLE_SERVICE: ServiceHandle<Record<string, unknown>> = Object.freeze({ available: false })

function readDocumentTheme(): SyntaxTheme {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
    return 'dark'
  }
  return 'light'
}

let activeBridge: SyntaxSdkHostBridge | null = null
const bridgeListeners = new Set<() => void>()

export function bindSyntaxSdkHost(bridge: SyntaxSdkHostBridge | null): void {
  activeBridge = bridge
  for (const listener of bridgeListeners) {
    listener()
  }
}

function subscribeBridge(listener: () => void): () => void {
  bridgeListeners.add(listener)
  let unsubHost = activeBridge ? activeBridge.subscribe(listener) : undefined
  const onBridgeSwap = () => {
    unsubHost?.()
    unsubHost = activeBridge ? activeBridge.subscribe(listener) : undefined
    listener()
  }
  bridgeListeners.add(onBridgeSwap)
  return () => {
    bridgeListeners.delete(listener)
    bridgeListeners.delete(onBridgeSwap)
    unsubHost?.()
  }
}

export function useSyntaxTheme(): SyntaxTheme {
  return useSyncExternalStore(
    listener => {
      const unsub = subscribeBridge(listener)
      if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return unsub
      const observer = new MutationObserver(() => listener())
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      })
      return () => {
        observer.disconnect()
        unsub()
      }
    },
    () => (activeBridge ? activeBridge.getTheme() : readDocumentTheme()),
    () => 'light',
  )
}

export function playSyntaxSound(cue: SyntaxSoundCue): void {
  activeBridge?.playSound(cue)
}

export function useService<T extends Record<string, unknown>>(serviceId: string): ServiceHandle<T> {
  return useSyncExternalStore(
    subscribeBridge,
    () => (activeBridge ? activeBridge.getService<T>(serviceId) : (UNAVAILABLE_SERVICE as ServiceHandle<T>)),
    () => UNAVAILABLE_SERVICE as ServiceHandle<T>,
  )
}

export interface SyntaxSlotProps<TContext extends Record<string, unknown> = Record<string, unknown>> {
  name: string
  context?: TContext
  maxItems?: number
  className?: string
  fallback?: ReactNode
}

export function SyntaxSlot<TContext extends Record<string, unknown> = Record<string, unknown>>({
  name,
  context,
  maxItems,
  className,
  fallback = null,
}: SyntaxSlotProps<TContext>): ReactElement | null {
  const entries = useSyncExternalStore(
    subscribeBridge,
    () => (activeBridge ? activeBridge.getSlotEntries(name) : EMPTY_SLOTS),
    () => EMPTY_SLOTS,
  )

  const ctxObj = (context ?? {}) as Record<string, unknown>
  const matching = entries.filter(entry => {
    const predicate = entry.contribution.when
    if (!predicate) return true
    try {
      return Boolean(predicate(ctxObj))
    } catch {
      return false
    }
  })

  const limited = typeof maxItems === 'number' ? matching.slice(0, maxItems) : matching
  if (limited.length === 0) {
    return fallback ? <>{fallback}</> : null
  }

  const content = limited.map(entry => {
    const key = `${entry.ownerId}:${entry.contribution.id}:${entry.revision}`
    if (activeBridge?.renderSlotEntry) {
      return <Fragment key={key}>{activeBridge.renderSlotEntry(entry, ctxObj)}</Fragment>
    }
    const Comp = entry.contribution.component
    return (
      <div key={key} data-syntax-mod-root={entry.ownerId}>
        <Comp context={ctxObj} ownerId={entry.ownerId} slot={name} />
      </div>
    )
  })

  if (className) {
    return <div className={className} data-syntax-slot={name}>{content}</div>
  }
  return <>{content}</>
}
