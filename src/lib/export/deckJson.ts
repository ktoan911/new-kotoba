import type { Note } from '../../db/types'

/** Deck export as the JSON import format (§4): `{deck, words}`, each word with only the fields that have a value. */

type JsonWord = Record<string, unknown>

/** The dotted readings of a readings-block note, the same list `addNote` stores in `KanjiNote.readings`. */
export function blockReadings(n: Note): string[] {
  return (n.readingDotted ?? n.reading)
    .split('、')
    .map((r) => r.trim())
    .filter((r) => r !== '')
}

/** §4 fields after word, reading and meaning; `soundAlike`, `image` and `pitch` are not part of the format. */
function extraFields(n: Note): JsonWord {
  const out: JsonWord = {}
  if (n.hanviet) out.hanviet = n.hanviet
  if (n.pos) out.pos = n.pos
  if (n.jlpt) out.jlpt = n.jlpt
  if (n.tags.length > 0) out.tags = [...n.tags]
  if (n.examples.length > 0) {
    out.examples = n.examples.map((e) => {
      const ex: JsonWord = { jp: e.jp }
      if (e.reading) ex.reading = e.reading
      if (e.vi) ex.vi = e.vi
      return ex
    })
  }
  if (n.mnemonic) out.mnemonic = n.mnemonic
  return out
}

function wordJson(n: Note): JsonWord {
  const out: JsonWord = { word: n.word }
  // A dotted reading ("た.べる") is read back into reading + readingDotted by `normalizeJson`.
  const reading = n.readingDotted ?? n.reading
  if (reading) out.reading = reading
  if (n.meaning) out.meaning = n.meaning
  return { ...out, ...extraFields(n) }
}

/** A readings block has no meaning of its own: it is always "Cách đọc: " + the readings. */
function blockJson(n: Note): JsonWord {
  return { kind: 'kanjiReadings', word: n.word, readings: blockReadings(n), ...extraFields(n) }
}

/** `blockNoteIds`: notes that are readings blocks (they have a `kanjiReadings` card). */
export function exportDeckJson(deckPath: string, notes: Note[], blockNoteIds?: Set<string>): string {
  const words = notes.map((n) => (blockNoteIds?.has(n.id) ? blockJson(n) : wordJson(n)))
  return JSON.stringify({ deck: deckPath, words }, null, 2)
}
