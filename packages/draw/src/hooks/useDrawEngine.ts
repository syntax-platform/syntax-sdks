import { useEffect, useRef, useSyncExternalStore } from 'react'
import { DrawEngine } from '../engine/DrawEngine'
import type {
  DrawDocument,
  DrawEngineOptions,
  DrawEngineSnapshot,
} from '../types'

export interface UseDrawEngineOptions
  extends Omit<DrawEngineOptions, 'initialDocument'> {
  /** Controlled document value. When provided, changes sync into the engine. */
  readonly value?: DrawDocument
  /** Uncontrolled initial document value. */
  readonly defaultValue?: DrawDocument
}

export interface UseDrawEngineResult {
  readonly engine: DrawEngine
  readonly state: DrawEngineSnapshot
}

/**
 * React binding for `DrawEngine` supporting both controlled (`value` + `onChange`)
 * and uncontrolled (`defaultValue`) usage with tearing-free `useSyncExternalStore`.
 */
export function useDrawEngine(
  options: UseDrawEngineOptions = {},
): UseDrawEngineResult {
  const { value, defaultValue, onChange, onSound, palmRejection, ...rest } =
    options

  const engineRef = useRef<DrawEngine | null>(null)
  if (engineRef.current === null) {
    engineRef.current = new DrawEngine({
      ...rest,
      initialDocument: value ?? defaultValue,
      palmRejection,
      onChange,
      onSound,
    })
  }
  const engine = engineRef.current

  useEffect(() => {
    engine.setCallbacks({ onChange, onSound })
  }, [engine, onChange, onSound])

  useEffect(() => {
    if (palmRejection !== undefined) {
      engine.setPalmRejection(palmRejection)
    }
  }, [engine, palmRejection])

  useEffect(() => {
    if (value !== undefined && value !== engine.getDocument()) {
      engine.setDocument(value, { silent: true })
    }
  }, [engine, value])

  const state = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  )

  return { engine, state }
}
