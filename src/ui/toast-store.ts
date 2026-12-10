export interface ToastOptions {
  message: string
  actionLabel?: string
  onAction?: () => void
  /**
   * Default 8000 ms, 15 000 ms with an action; `Infinity` keeps the toast until the user acts or closes
   * it. The time stops while the pointer is over the toast or focus is inside it (WCAG 2.2.1).
   */
  durationMs?: number
  /**
   * Move focus to the action button when the toast appears. For an action that removed the element
   * that had focus (bulk delete: the bulk bar goes with the selection), so "Hoàn tác" is one key away.
   */
  focusAction?: boolean
}

export interface ToastItem extends ToastOptions {
  id: number
}

const DEFAULT_DURATION_MS = 8000
const ACTION_DURATION_MS = 15_000
/** After a pause, at least this long is left to read or reach the toast again. */
const MIN_AFTER_PAUSE_MS = 3000

interface Countdown {
  remaining: number
  startedAt: number
  timer?: ReturnType<typeof setTimeout>
}

let items: readonly ToastItem[] = []
let nextId = 1
const countdowns = new Map<number, Countdown>()
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

function run(id: number, c: Countdown): void {
  c.startedAt = Date.now()
  c.timer = setTimeout(() => dismiss(id), c.remaining)
}

function dismiss(id: number): void {
  const c = countdowns.get(id)
  if (c?.timer !== undefined) clearTimeout(c.timer)
  countdowns.delete(id)
  if (!items.some((t) => t.id === id)) return
  items = items.filter((t) => t.id !== id)
  emit()
}

/** App-wide toast queue; render `<Toaster />` once (in the layout) to show it. */
export const toast = {
  show(opts: ToastOptions): number {
    const id = nextId++
    items = [...items, { ...opts, id }]
    const duration = opts.durationMs ?? (opts.actionLabel ? ACTION_DURATION_MS : DEFAULT_DURATION_MS)
    // setTimeout treats Infinity as 0, so sticky toasts must not get a timer at all.
    if (Number.isFinite(duration)) {
      const c: Countdown = { remaining: duration, startedAt: 0 }
      countdowns.set(id, c)
      run(id, c)
    }
    emit()
    return id
  },
  dismiss,
  /** Stops the toast's countdown (pointer over it, or focus inside it). */
  pause(id: number): void {
    const c = countdowns.get(id)
    if (c?.timer === undefined) return
    clearTimeout(c.timer)
    c.timer = undefined
    c.remaining = Math.max(MIN_AFTER_PAUSE_MS, c.remaining - (Date.now() - c.startedAt))
  },
  /** Continues a paused countdown with the time that was left. */
  resume(id: number): void {
    const c = countdowns.get(id)
    if (!c || c.timer !== undefined) return
    run(id, c)
  },
  clear(): void {
    for (const c of countdowns.values()) if (c.timer !== undefined) clearTimeout(c.timer)
    countdowns.clear()
    items = []
    emit()
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  getSnapshot(): readonly ToastItem[] {
    return items
  },
}
