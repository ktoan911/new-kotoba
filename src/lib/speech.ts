/** Pronunciation through the Web Speech API (TK §9). No voice for a language = the button is hidden. */

export type SpeechLang = 'ja-JP' | 'vi-VN'

function synth(): SpeechSynthesis | undefined {
  return 'speechSynthesis' in globalThis ? globalThis.speechSynthesis : undefined
}

// Some engines report `ja_JP` or lower case.
const normLang = (lang: string) => lang.replace('_', '-').toLowerCase()

export function getVoice(lang: SpeechLang): SpeechSynthesisVoice | null {
  const voices = synth()?.getVoices() ?? []
  return voices.find((v) => normLang(v.lang) === normLang(lang)) ?? null
}

export function speak(text: string, lang: SpeechLang, rate: number): void {
  const s = synth()
  const voice = getVoice(lang)
  if (!s || !voice || !('SpeechSynthesisUtterance' in globalThis)) return
  s.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang
  u.voice = voice
  u.rate = rate
  s.speak(u)
}

/** Calls `onChange` when the voice list changes; returns the unsubscribe function. */
export function subscribeVoices(onChange: () => void): () => void {
  const s = synth()
  // Voices load asynchronously in Chrome; `voiceschanged` fires when the list is ready or changes.
  s?.addEventListener?.('voiceschanged', onChange)
  return () => s?.removeEventListener?.('voiceschanged', onChange)
}

// Kana (hiragana, katakana, half-width katakana) and CJK ideographs.
const JAPANESE = /[぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ]/

/** The lines of `text` that contain Japanese, for a ja-JP voice to read ('' when there are none). */
export function japaneseLines(text: string): string {
  return text
    .split('\n')
    .filter((line) => JAPANESE.test(line))
    .join('\n')
}
