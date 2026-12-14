import { useSyncExternalStore } from 'react'
import type { AiConfig } from './types'

/**
 * The AI key of this device. It lives in localStorage under its own key, like the Turso token: not in the
 * `meta` table, which goes into backups, and not in sync.
 */

export const AI_CONFIG_KEY = 'kotoba.ai'
export const GROQ_MODEL = 'qwen/qwen3.8-27b'

const listeners = new Set<() => void>()

function rawConfig(): string | null {
  try {
    return localStorage.getItem(AI_CONFIG_KEY)
  } catch {
    return null
  }
}

function parse(raw: string | null): AiConfig | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<AiConfig> | null
    if (v?.providerId !== 'groq' || typeof v.apiKey !== 'string' || !v.apiKey) return null
    return { providerId: 'groq', modelId: typeof v.modelId === 'string' && v.modelId ? v.modelId : GROQ_MODEL, apiKey: v.apiKey }
  } catch {
    return null
  }
}

export function readAiConfig(): AiConfig | null {
  return parse(rawConfig())
}

function notify(): void {
  for (const l of listeners) l()
}

/** Saves the config; throws when the browser refuses to store it (private mode, quota). */
export function saveAiConfig(cfg: AiConfig): void {
  localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(cfg))
  if (localStorage.getItem(AI_CONFIG_KEY) === null) throw new Error('Trình duyệt không cho lưu khóa.')
  notify()
}

export function clearAiConfig(): void {
  try {
    localStorage.removeItem(AI_CONFIG_KEY)
  } catch {
    // nothing stored
  }
  notify()
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  const onStorage = (e: StorageEvent) => {
    if (e.key === AI_CONFIG_KEY || e.key === null) onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** Whether this device has an AI key; follows saves here and in other tabs. */
export function useAiReady(): boolean {
  return useSyncExternalStore(subscribe, () => readAiConfig() !== null, () => false)
}

/** The model of the saved config (never the key), for Cài đặt. */
export function useAiModel(): string | null {
  return useSyncExternalStore(subscribe, () => readAiConfig()?.modelId ?? null, () => null)
}
