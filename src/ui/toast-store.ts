export interface ToastOptions {
  message: string
  actionLabel?: string
  onAction?: () => void
  /** Default 8000 ms; `Infinity` keeps the toast until the user acts or closes it. */
  durationMs?: number
}

export interface ToastItem extends ToastOptions {
  id: number
}

const DEFAULT_DURATION_MS = 8000

let items: readonly ToastItem[] = []
let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

function dismiss(id: number): void {
  const timer = timers.get(id)
  if (timer !== undefined) clearTimeout(timer)
  timers.delete(id)
  if (!items.some((t) => t.id === id)) return
  items = items.filter((t) => t.id !== id)
  emit()
}

/** App-wide toast queue; render `<Toaster />` once (in the layout) to show it. */
export const toast = {
  show(opts: ToastOptions): number {
    const id = nextId++
    items = [...items, { ...opts, id }]
    const duration = opts.durationMs ?? DEFAULT_DURATION_MS
    // setTimeout treats Infinity as 0, so sticky toasts must not get a timer at all.
    if (Number.isFinite(duration)) timers.set(id, setTimeout(() => dismiss(id), duration))
    emit()
    return id
  },
  dismiss,
  clear(): void {
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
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
