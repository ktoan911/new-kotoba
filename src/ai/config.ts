import { getAccount, useAccount } from '../account/account'
import { AI_MODEL } from '../account/protocol'
import type { AiConfig } from './types'

/**
 * Whether this device can use the AI (spec 2026-12-15 accounts §5.3): AI calls go through our server with the
 * owner's DeepInfra key, so the AI is ready exactly when an account is signed in. No key is kept on the device.
 */

/** Where an older version kept the key the learner pasted; removed when seen. */
export const AI_CONFIG_KEY = 'kotoba.ai'

/** Deletes the key an older version stored on this device. Nothing else to clear: there is no AI setting. */
export function clearAiConfig(): void {
  try {
    localStorage.removeItem(AI_CONFIG_KEY)
  } catch {
    // nothing stored
  }
}

clearAiConfig()

/** The provider and model when an account is signed in, else null. */
export function readAiConfig(): AiConfig | null {
  return getAccount() ? { providerId: 'deepinfra', modelId: AI_MODEL } : null
}

/** Whether the AI can be used: an account is signed in; follows sign-in and sign-out here and in other tabs. */
export function useAiReady(): boolean {
  return useAccount() !== null
}
