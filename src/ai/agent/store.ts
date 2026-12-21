import { useSyncExternalStore } from 'react'
import { getDb } from '../../db/db'
import { AiError, errorMessage } from '../types'
import { cardContextText, type CardContext } from './cardContext'
import { abandon, resolve, send, type AgentSession, type Outcome, type Pending, type RunOptions } from './loop'

/**
 * The Trợ lý chat, kept in memory for the app's lifetime: it survives moving between screens (open_screen
 * moves away) and is gone on reload. Never stored, backed up or synced.
 */

export type ChatItem =
  | { kind: 'user'; text: string; images?: string[]; about?: { noteId: string; word: string } }
  | { kind: 'assistant'; text: string | null; done: string[]; navigate?: string }
  | { kind: 'confirm'; summary: string; status: 'pending' | 'approved' | 'cancelled' }
  | { kind: 'error'; text: string }

export interface AgentState {
  items: ChatItem[]
  busy: boolean
  /** ms the loop is waiting out a short rate limit (0 when not waiting) */
  waitMs: number
  /** a screen to open, taken by the Trợ lý page once the reply is on screen */
  navigateTo?: string
}

let state: AgentState = { items: [], busy: false, waitMs: 0 }
let session: AgentSession | undefined
let pending: Pending | undefined
let ctrl: AbortController | undefined
/** Trợ lý pages on screen: open_screen moves only while the learner is looking at the chat. */
let attached = 0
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
  set({ items, navigateTo: out.pending || attached === 0 ? undefined : out.navigate })
}

async function run(work: (opts: RunOptions) => Promise<Outcome>): Promise<void> {
  const c = new AbortController()
  ctrl = c
  set({ busy: true })
  try {
    const out = await work({ signal: c.signal, onWait: (ms) => ctrl === c && set({ waitMs: ms }) })
    if (!c.signal.aborted) show(out)
    else if (out.pending && session) abandon(session, out.pending)
  } catch (e) {
    if (!c.signal.aborted) {
      const text = e instanceof AiError && e.kind === 'too_long' ? 'Cuộc trò chuyện đã quá dài. Bấm Cuộc mới để bắt đầu lại.' : errorMessage(e)
      set({ items: [...state.items, { kind: 'error', text }] })
    }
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
  /**
   * A learner message: text, pictures (`data:` URLs from `prepareImage`), or both; `about` is the card they
   * pressed "Hỏi AI" on, told to the model before the message.
   */
  send(text: string, images: string[] = [], about?: CardContext): Promise<void> {
    const t = text.trim()
    if ((!t && images.length === 0) || state.busy) return Promise.resolve()
    const s = sessionNow()
    // Writing something else instead of answering the card cancels it.
    const open = closePending('cancelled')
    if (open) abandon(s, open)
    const item: Extract<ChatItem, { kind: 'user' }> = { kind: 'user', text: t }
    if (images.length) item.images = images
    if (about) item.about = { noteId: about.noteId, word: about.word }
    set({ items: [...state.items, item] })
    const forModel = about ? `${cardContextText(about)}\n${t}` : t
    return run((o) => send(s, forModel, o, images))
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
  /**
   * Dừng: the model call in flight is dropped and tools not run yet are cancelled; work already done stays
   * done. The chat stays busy until the loop has actually stopped, so a new message never lands mid-turn.
   */
  stop(): void {
    ctrl?.abort()
  },
  /** The Trợ lý page calls this while it is on screen; returns the detach function. */
  attach(): () => void {
    attached++
    return () => {
      attached--
    }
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
