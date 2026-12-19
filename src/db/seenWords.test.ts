import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '../lib/ids'
import { createDb, setDb, type KotobaDB } from './db'
import { addNote } from './notes'
import { seenWords, seenWordsText } from './seenWords'

let d: KotobaDB

const cardOf = async (noteId: string) => (await d.cards.where('noteId').equals(noteId).first())!

/** A grading of the note's card at `at` (Học or Thẻ ghi nhớ). */
async function graded(noteId: string, at: number, mode: 'srs' | 'practice' = 'srs') {
  const card = await cardOf(noteId)
  await d.reviewLogs.add({
    id: newId(), cardId: card.id, rating: 3, reviewedAt: at, durationMs: 1000, mode, deckId: 'n5',
    fsrsLog: { rating: 3, state: 0, due: 0, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: at },
  })
  if (mode === 'srs') await d.cards.update(card.id, { fsrs: { ...card.fsrs, state: 2, reps: card.fsrs.reps + 1, last_review: at } })
}

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.bulkAdd([
    { id: 'n5', name: 'N5', archived: false, createdAt: 0 },
    { id: 'b1', name: 'Bài 1', parentId: 'n5', archived: false, createdAt: 0 },
    { id: 'old', name: 'Cũ', parentId: 'n5', archived: true, createdAt: 0 },
    { id: 'other', name: 'Khác', archived: false, createdAt: 0 },
  ])
})

describe('seenWords', () => {
  it('keeps the words met in Học or Thẻ ghi nhớ, from the deck and its active subdecks, in the order first met', async () => {
    const eki = await addNote(d, 'n5', { front: '駅', back: 'えき\nnhà ga' })
    const mizu = await addNote(d, 'b1', { front: '水', back: 'みず · nước' })
    await addNote(d, 'n5', { front: '山', back: 'やま · núi' }) // never studied
    const neko = await addNote(d, 'n5', { front: '猫', back: 'ねこ · mèo' })
    const old = await addNote(d, 'old', { front: '古', back: 'cũ' }) // archived subdeck: not in the tree
    const elsewhere = await addNote(d, 'other', { front: '犬', back: 'chó' })
    await graded(mizu.id, 1_000)
    await graded(eki.id, 2_000)
    await graded(mizu.id, 3_000)
    await graded(neko.id, 1_500, 'practice') // seen in Thẻ ghi nhớ only: still New, still met
    await graded(old.id, 500)
    await graded(elsewhere.id, 500)

    const { words, total } = await seenWords(d, 'n5')
    expect(words.map((w) => w.front)).toEqual(['水', '猫', '駅'])
    expect(words[2]).toEqual({ front: '駅', back: 'えき\nnhà ga', firstSeenAt: 2_000 })
    expect(total).toBe(4)
    expect((await seenWords(d, 'b1')).words.map((w) => w.front)).toEqual(['水'])
  })

  it('a card past New with no log left still counts; an empty or unknown deck has nothing', async () => {
    const note = await addNote(d, 'n5', { front: '空', back: 'そら · bầu trời' })
    const card = await cardOf(note.id)
    await d.cards.update(card.id, { fsrs: { ...card.fsrs, state: 2, reps: 3, last_review: 9_000 } })
    expect((await seenWords(d, 'n5')).words).toEqual([{ front: '空', back: 'そら · bầu trời', firstSeenAt: 9_000 }])
    expect(await seenWords(d, 'other')).toEqual({ words: [], total: 0 })
    expect(await seenWords(d, 'nope')).toEqual({ words: [], total: 0 })
  })
})

describe('seenWordsText', () => {
  it('heads with the deck and count, then one numbered line per word with each face on one line', () => {
    const text = seenWordsText(
      'N5 › Bài 1',
      [
        { front: '駅', back: 'えき\nnhà ga' },
        { front: '食べる\n(たべる)', back: '  ăn  ' },
        { front: '〜', back: '' },
      ],
      10,
      new Date(2026, 11, 20, 9, 0),
    )
    expect(text).toBe(
      ['N5 › Bài 1', 'Từ đã học: 3/10 · xuất ngày 20/12/2026', '', '1. 駅 — えき · nhà ga', '2. 食べる / (たべる) — ăn', '3. 〜', ''].join('\n'),
    )
  })
})
