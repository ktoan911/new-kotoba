import { useSyncExternalStore } from 'react'
import { getDb } from '../../db/db'
import { errorMessage } from '../types'
import { abandon, resolve, send, type AgentSession, type Outcome, type Pending, type RunOptions } from './loop'

/**
 * The Trợ lý chat, kept in memory for the app's lifetime: it survives moving between screens (open_screen
 * moves away) and is gone on reload. Never stored, backed up or synced.
 */

export type ChatItem =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string | null; done: string[]; navigate?: string }
  | { kind: 'confirm'; summary: string; status: 'pending' | 'approved' | 'cancelled' }
  | { kind: 'error'; text: string }

export interface AgentState {
  items: ChatItem[]
  busy: boolean
  /** ms the loop is waiting out Groq's per-minute limit (0 when not waiting) */
  waitMs: number
  /** a screen to open, taken by the Trợ lý page once the reply is on screen */
  navigateTo?: string
}

let state: AgentState = { items: [], busy: false, waitMs: 0 }
let session: AgentSession | undefined
let pending: Pending | undefined
let ctrl: AbortController | undefined
const listeners = new Set<() => void>()

function set(next: Partial<AgentState>): void {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

const sessionNow = (): AgentSession => (session ??= { d: getDb(), messages: [] })

/** Puts an outcome on screen: the changes and answer, and a confirmation card when work waits for one. */
function show(out: Outcome): void {
  const items = [...state.items]
  if (out.done.length || out.text || out.navigate) items.push({ kind: 'assistant', text: out.text, done: out.done, navigate: out.navigate })
  pending = out.pending
  if (out.pending) items.push({ kind: 'confirm', summary: out.pending.summary, status: 'pending' })
  set({ items, navigateTo: out.pending ? undefined : out.navigate })
}

async function run(work: (opts: RunOptions) => Promise<Outcome>): Promise<void> {
  const c = new AbortController()
  ctrl = c
  set({ busy: true })
  try {
    const out = await work({ signal: c.signal, onWait: (ms) => ctrl === c && set({ waitMs: ms }) })
    if (!c.signal.aborted) show(out)
  } catch (e) {
    if (!c.signal.aborted) set({ items: [...state.items, { kind: 'error', text: errorMessage(e) }] })
  } finally {
    if (ctrl === c) {
      ctrl = undefined
      set({ busy: false, waitMs: 0 })
    }
  }
}

function closePending(status: 'approved' | 'cancelled'): Pending | undefined {
  const p = pending
  pending = undefined
  const items = [...state.items]
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]
    if (it.kind === 'confirm' && it.status === 'pending') {
      items[i] = { ...it, status }
      break
    }
  }
  set({ items })
  return p
}

export const agent = {
  send(text: string): Promise<void> {
    const t = text.trim()
    if (!t || state.busy) return Promise.resolve()
    const s = sessionNow()
    // Writing something else instead of answering the card cancels it.
    const open = closePending('cancelled')
    if (open) abandon(s, open)
    set({ items: [...state.items, { kind: 'user', text: t }] })
    return run((o) => send(s, t, o))
  },
  approve(): Promise<void> {
    if (state.busy || !pending) return Promise.resolve()
    const p = closePending('approved')!
    return run((o) => resolve(sessionNow(), p, true, o))
  },
  cancel(): Promise<void> {
    if (state.busy || !pending) return Promise.resolve()
    const p = closePending('cancelled')!
    return run((o) => resolve(sessionNow(), p, false, o))
  },
  /** Dừng: the model call in flight is dropped; work already done stays done. */
  stop(): void {
    ctrl?.abort()
    ctrl = undefined
    set({ busy: false, waitMs: 0 })
  },
  /** Cuộc mới */
  reset(): void {
    ctrl?.abort()
    ctrl = undefined
    session = undefined
    pending = undefined
    state = { items: [], busy: false, waitMs: 0 }
    for (const l of listeners) l()
  },
  tookNavigation(): void {
    if (state.navigateTo) set({ navigateTo: undefined })
  },
  get state(): AgentState {
    return state
  },
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

export function useAgent(): AgentState {
  return useSyncExternalStore(subscribe, () => state, () => state)
}
