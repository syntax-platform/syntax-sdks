import type { ComponentType } from 'react'

export type SyntaxTheme = 'light' | 'dark'

export type SyntaxSoundCue =
  | 'click'
  | 'correct'
  | 'incorrect'
  | 'hint'
  | 'continue'
  | 'complete'
  | 'drag-started'
  | 'drag-released'

export const STANDARD_SLOTS = {
  SHELL_HEADER_ACTIONS: 'shell.header.actions',
  SHELL_HOME_WIDGETS: 'shell.home.widgets',
  LESSON_HEADER_ACTIONS: 'lesson.header.actions',
  LESSON_BODY_ABOVE: 'lesson.body.above',
  LESSON_BODY_BELOW: 'lesson.body.below',
  LESSON_WORKSPACE_SPLIT: 'lesson.workspace.split',
  LESSON_COMPLETION_ACTIONS: 'lesson.completion.actions',
} as const

export interface CourseProgress {
  completed: number
  total: number
  label?: string
  /** Optional resume target so courses can reopen the student's current lesson */
  resumeLessonId?: string
}

export interface ModScreen {
  id: string
  title: string
  kind?: 'course' | 'tool'
  summary?: string
  component: ComponentType<{ ctx: ModContext }>
}

export interface ModCommand {
  id: string
  title: string
  keywords?: readonly string[]
  run: () => void | Promise<void>
}

export interface ModSlotContribution<TContext = Record<string, unknown>> {
  id: string
  slot: string
  order?: number
  when?: (context: TContext) => boolean
  component: ComponentType<{
    context: TContext
    ownerId: string
    slot: string
  }>
}

export interface ModServiceRegistration<T extends Record<string, unknown> = Record<string, unknown>> {
  id: string
  version: string
  api: T
}

export interface ServiceHandle<T extends Record<string, unknown> = Record<string, unknown>> {
  available: boolean
  version?: string
  ownerId?: string
  api?: T
}

export interface ModStorage {
  get<T = unknown>(key?: string): Promise<T | undefined>
  set<T = unknown>(value: T, key?: string): Promise<void>
  delete(key?: string): Promise<void>
  clear(): Promise<void>
}

export interface ModProgressStore {
  get(): Promise<CourseProgress | undefined>
  set(progress: CourseProgress | null): Promise<void>
  clear(): Promise<void>
}

export interface ModToast {
  info(message: string): void
  success(message: string): void
  error(message: string): void
}

export interface ModContext {
  readonly id: string
  readonly version: string
  readonly signal: AbortSignal
  /** Ephemeral in-memory state preserved across `syntax dev` live hot-swaps */
  readonly devState: Record<string, unknown>

  registerScreen(screen: ModScreen): () => void
  registerCommand(command: ModCommand): () => void
  registerSlot<TContext = Record<string, unknown>>(contribution: ModSlotContribution<TContext>): () => void
  registerService<T extends Record<string, unknown>>(service: ModServiceRegistration<T>): () => void
  getService<T extends Record<string, unknown>>(serviceId: string): T | undefined

  /** Tracked DOM/event/timer helpers automatically cleaned up on disable or hot-reload */
  registerEvent<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    listener: (ev: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): () => void
  registerEvent<K extends keyof DocumentEventMap>(
    target: Document,
    type: K,
    listener: (ev: DocumentEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): () => void
  registerEvent(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions,
  ): () => void
  registerInterval(fn: () => void, ms: number): () => void
  registerTimeout(fn: () => void, ms: number): () => void
  addStyle(css: string, id?: string): () => void
  onDispose(cleanup: () => void | Promise<void>): void

  /** Namespaced persistent storage & course progress (isolated per mod and channel) */
  readonly storage: ModStorage
  readonly progress: ModProgressStore

  /** Resolves a bundled asset path to a live URL across SW VFS, Blob fallback, and `syntax dev` */
  assetUrl(relativePath: string): string
  navigate(path: string): void
  openScreen(screenId: string): void
  playSound(cue: SyntaxSoundCue): void
  readonly toast: ModToast
}

export interface SyntaxMod {
  activate(ctx: ModContext): void | Promise<void>
}

export function defineMod(mod: SyntaxMod): SyntaxMod {
  return mod
}
