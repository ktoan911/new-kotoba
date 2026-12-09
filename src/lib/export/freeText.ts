import type { Note } from '../../db/types'
import { isKanaString } from '../kana/detect'
import { blockReadings } from './deckJson'

/** Deck export as the free-text import format (§4), read back by `parseFreeText`. */

const oneLine = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

/** `word,reading meaning HÁN VIỆT`; a kana-only word has no reading part (the parser takes the word as its reading). */
function wordLine(n: Note): string {
  const reading = isKanaString(n.word) ? '' : oneLine(n.readingDotted ?? n.reading)
  const rest = [reading, oneLine(n.meaning), oneLine(n.hanviet)].filter((p) => p !== '').join(' ')
  return `${n.word},${rest}`
}

/** `blockNoteIds`: notes that are readings blocks, written as the kanji line then one dotted reading per line. */
export function exportFreeText(notes: Note[], blockNoteIds?: Set<string>): string {
  const lines = notes.flatMap((n) => (blockNoteIds?.has(n.id) ? [n.word, ...blockReadings(n)] : [wordLine(n)]))
  return lines.map((l) => `${l}\n`).join('')
}
