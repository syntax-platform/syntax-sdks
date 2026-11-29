/**
 * Bounded immutable undo/redo history stack with transaction batching.
 */
export class HistoryStack<T> {
  #past: T[] = []
  #future: T[] = []
  #_present: T
  readonly #maxHistory: number
  #txBase: T | null = null
  #txActive = false

  constructor(initial: T, maxHistory = 100) {
    this.#_present = initial
    this.#maxHistory = Math.max(1, maxHistory)
  }

  get present(): T {
    return this.#_present
  }

  get canUndo(): boolean {
    return this.#past.length > 0
  }

  get canRedo(): boolean {
    return this.#future.length > 0
  }

  get undoCount(): number {
    return this.#past.length
  }

  get redoCount(): number {
    return this.#future.length
  }

  get inTransaction(): boolean {
    return this.#txActive
  }

  /**
   * Pushes a new immutable state onto the stack and clears redo history.
   */
  push(next: T): void {
    if (Object.is(next, this.#_present)) return
    if (this.#txActive) {
      this.#_present = next
      return
    }
    this.#past.push(this.#_present)
    if (this.#past.length > this.#maxHistory) {
      this.#past.splice(0, this.#past.length - this.#maxHistory)
    }
    this.#_present = next
    this.#future = []
  }

  /**
   * Replaces the present state without creating a history entry.
   */
  replace(next: T): void {
    this.#_present = next
  }

  /**
   * Starts a batched transaction (e.g. a multi-frame drag erase).
   * Intermediate updates mutate `present` live; `commitTransaction()` records a
   * single undo step from the pre-transaction state to the final state.
   */
  beginTransaction(): void {
    if (this.#txActive) return
    this.#txActive = true
    this.#txBase = this.#_present
  }

  updateTransaction(next: T): void {
    if (!this.#txActive) {
      this.push(next)
      return
    }
    this.#_present = next
  }

  commitTransaction(): boolean {
    if (!this.#txActive) return false
    const base = this.#txBase as T
    this.#txActive = false
    this.#txBase = null

    if (Object.is(base, this.#_present)) {
      return false
    }

    this.#past.push(base)
    if (this.#past.length > this.#maxHistory) {
      this.#past.splice(0, this.#past.length - this.#maxHistory)
    }
    this.#future = []
    return true
  }

  cancelTransaction(): boolean {
    if (!this.#txActive) return false
    const base = this.#txBase as T
    this.#txActive = false
    this.#txBase = null
    this.#_present = base
    return true
  }

  undo(): T | null {
    if (this.#txActive) {
      this.commitTransaction()
    }
    if (this.#past.length === 0) return null
    const prev = this.#past.pop() as T
    this.#future.push(this.#_present)
    this.#_present = prev
    return prev
  }

  redo(): T | null {
    if (this.#txActive) {
      this.commitTransaction()
    }
    if (this.#future.length === 0) return null
    const next = this.#future.pop() as T
    this.#past.push(this.#_present)
    if (this.#past.length > this.#maxHistory) {
      this.#past.splice(0, this.#past.length - this.#maxHistory)
    }
    this.#_present = next
    return next
  }

  reset(initial: T): void {
    this.#past = []
    this.#future = []
    this.#txActive = false
    this.#txBase = null
    this.#_present = initial
  }
}
