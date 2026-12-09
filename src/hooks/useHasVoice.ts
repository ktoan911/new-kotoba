import { useSyncExternalStore } from 'react'
import { getVoice, subscribeVoices, type SpeechLang } from '../lib/speech'

/** Whether a voice for `lang` exists; updates on `voiceschanged` (voices load late in Chrome). */
export function useHasVoice(lang: SpeechLang): boolean {
  return useSyncExternalStore(
    subscribeVoices,
    () => getVoice(lang) !== null,
    () => false,
  )
}
