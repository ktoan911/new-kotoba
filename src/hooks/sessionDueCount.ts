import { useSyncExternalStore } from 'react'

/**
 * Cards left today as the open study session counts them, or undefined when Học is not open. While it
 * is open the nav badge shows this number instead of building the queue a second time on every grade.
 */
let value: number | undefined
const listeners = new Set<() => void>()

export function setSessionDueCount(n: number | undefined): void {
  if (value === n) return
  value = n
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSessionDueCount(): number | undefined {
  return useSyncExternalStore(subscribe, () => value)
}
