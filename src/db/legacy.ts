import { createEmptyCard } from 'ts-fsrs'
import type { Card, Note, ReviewLog, StoredFsrsCard } from './types'
import { newId } from '../lib/ids'
import { fromFsrsCard } from '../lib/srs/fsrs'
import { isFsrsCard } from './backup'

/**
 * Phase-1 data (DB versions 1–2, backup format 1) to the front/back model (spec §5.1). Shared by the
 * Dexie v3 upgrade and the restore of a version-1 backup, so both give the same result. Every function
 * here is total: a malformed row gives empty strings, never an exception (an upgrade must not fail).
 */

/** A phase-1 note as stored; nothing is trusted beyond `id`. */
export interface LegacyNote {
  id: string
  deckId?: unknown
  word?: unknown
  reading?: unknown
  readingDotted?: unknown
  meaning?: unknown
  hanviet?: unknown
  pos?: unknown
  jlpt?: unknown
  tags?: unknown
  examples?: unknown
  mnemonic?: unknown
  soundAlike?: unknown
  image?: unknown
  pitch?: unknown
  createdAt?: unknown
  updatedAt?: unknown
}

/** A phase-1 card: one per enabled kind (recognize, recall, kanjiReadings…) of a note. */
export interface LegacyCard {
  id: string
  noteId: string
  kind?: string
  fsrs: StoredFsrsCard
  suspended?: boolean
  buriedUntil?: number
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const reps = (c: LegacyCard): number => num((c.fsrs as Partial<StoredFsrsCard> | undefined)?.reps)

/** `jp (reading) — vi`, leaving out the empty parts. */
function exampleLine(e: unknown): string {
  if (typeof e !== 'object' || e === null) return ''
  const { jp, reading, vi } = e as Record<string, unknown>
  let line = str(jp)
  if (str(reading) !== '') line += ` (${str(reading)})`
  if (str(vi) !== '') line += ` — ${str(vi)}`
  return line.trim()
}

export function legacyToFlash(n: LegacyNote): Note {
  const word = str(n.word)
  const reading = str(n.reading)
  const lines = [
    reading === word ? '' : reading,
    str(n.hanviet),
    str(n.meaning),
    ...(Array.isArray(n.examples) ? n.examples.map(exampleLine) : []),
    str(n.mnemonic) === '' ? '' : `Mẹo: ${str(n.mnemonic)}`,
    str(n.soundAlike) === '' ? '' : `Âm giống: ${str(n.soundAlike)}`,
  ]
  const tags = Array.isArray(n.tags) ? n.tags.filter((t): t is string => typeof t === 'string') : []
  const jlpt = str(n.jlpt)
  if (jlpt !== '' && !tags.includes(jlpt)) tags.push(jlpt)
  const note: Note = {
    id: n.id,
    deckId: typeof n.deckId === 'string' ? n.deckId : '',
    front: word,
    back: lines.filter((l) => l !== '').join('\n'),
    tags,
    createdAt: num(n.createdAt),
    updatedAt: num(n.updatedAt),
  }
  if (typeof n.image === 'string' && n.image !== '') note.image = n.image
  return note
}

/**
 * The card a note keeps: `recognize` once it has been studied; otherwise the card with the most reps,
 * `recognize` winning a tie (so with nothing studied, `recognize`). `cards` is not empty.
 */
export function pickKeptCard(cards: LegacyCard[]): LegacyCard {
  const recognize = cards.find((c) => c.kind === 'recognize')
  if (recognize && reps(recognize) > 0) return recognize
  let best = recognize ?? cards[0]
  for (const c of cards) if (reps(c) > reps(best)) best = c
  return best
}

/** The kept card; a malformed `fsrs` (which would throw in the queue on every load) becomes a New card. */
function toCard(c: LegacyCard, noteCreatedAt: number): Card {
  const fsrs = isFsrsCard(c.fsrs) ? c.fsrs : fromFsrsCard(createEmptyCard(new Date(noteCreatedAt)))
  const card: Card = { id: c.id, noteId: c.noteId, fsrs, suspended: c.suspended === true }
  if (typeof c.buriedUntil === 'number') card.buriedUntil = c.buriedUntil
  return card
}

/**
 * Every note converted, one card per note (a card-less note gets a New card), cards of missing notes
 * dropped, and the logs of dropped sibling cards moved to the kept card, so deleting a note still deletes
 * its whole history. Logs keep their count; one whose card is unknown stays as it was.
 */
export function migrateLegacy(
  notes: LegacyNote[],
  cards: LegacyCard[],
  logs: ReviewLog[],
): { notes: Note[]; cards: Card[]; logs: ReviewLog[] } {
  const cardsByNote = new Map<string, LegacyCard[]>()
  for (const c of cards) {
    const list = cardsByNote.get(c.noteId)
    if (list) list.push(c)
    else cardsByNote.set(c.noteId, [c])
  }
  const outNotes: Note[] = []
  const outCards: Card[] = []
  const keptId = new Map<string, string>()
  for (const raw of notes) {
    const note = legacyToFlash(raw)
    outNotes.push(note)
    const own = cardsByNote.get(note.id)
    if (!own || own.length === 0) {
      outCards.push({ id: newId(), noteId: note.id, fsrs: fromFsrsCard(createEmptyCard(new Date(note.createdAt))), suspended: false })
      continue
    }
    const kept = pickKeptCard(own)
    outCards.push(toCard(kept, note.createdAt))
    for (const c of own) keptId.set(c.id, kept.id)
  }
  const outLogs = logs.map((l) => {
    const to = keptId.get(l.cardId)
    return to === undefined || to === l.cardId ? l : { ...l, cardId: to }
  })
  return { notes: outNotes, cards: outCards, logs: outLogs }
}
