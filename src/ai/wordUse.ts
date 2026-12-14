/**
 * Whether the learner's own sentence used a card's word, checked on the device (the model also counted
 * words only the character said). Card faces are free text, so the word is the first Japanese token of the
 * front (or of the back for a reversed card), matched by its stem so conjugated forms count:
 * 温かい → 温か (温かく, 温かかった), 食べる → 食べ (食べます), 行く → 行 (行きます), 準備 → 準備.
 */

const KANJI = /[㐀-䶿一-鿿豈-﫿々]/
const JAPANESE = /[぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ々]/
/** Kana a dictionary-form verb ends with (u-row), and the i-adjective ending. */
const VERB_END = /[うくぐすつぬぶむる]$/

/** The word of a card: the first run of Japanese on the first face line that has any. */
export function cardWord(front: string, back: string): string | null {
  for (const face of [front, back]) {
    for (const line of face.split('\n')) {
      const m = /[぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ々ー]+/.exec(line)
      if (m && JAPANESE.test(m[0])) return m[0]
    }
  }
  return null
}

/** The part of `word` that stays the same when it is conjugated. */
export function wordStem(word: string): string {
  if (word.length >= 2 && word.endsWith('い')) return word.slice(0, -1)
  if (word.length >= 2 && VERB_END.test(word)) return word.slice(0, -1)
  return word
}

export function usesWord(sentence: string, front: string, back: string): boolean {
  const word = cardWord(front, back)
  if (!word) return false
  const text = sentence.normalize('NFC')
  if (text.includes(word)) return true
  const stem = wordStem(word)
  // A kana-only stem of one character (する → す) would match almost anything.
  if (!KANJI.test(stem) && stem.length < 2) return false
  return text.includes(stem)
}
