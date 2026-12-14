import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, type KotobaDB } from './db'
import { addNote } from './notes'
import { loadRecentNewWords } from './recentWords'
import type { ReviewLog } from './types'
import { newId } from '../lib/ids'

const FROM = new Date('2026-12-14T04:00:00+07:00').getTime()
let d: KotobaDB

function log(cardId: string, reviewedAt: number, over: Partial<ReviewLog> = {}): ReviewLog {
  return {
    id: newId(),
    cardId,
    rating: 3,
    reviewedAt,
    durationMs: 1000,
    mode: 'srs',
    deckId: 'x',
    newNote: true,
    fsrsLog: { rating: 3, state: 0, due: 0, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: 0 },
    ...over,
  }
}

async function word(front: string, deckId = 'x') {
  const note = await addNote(d, deckId, { front, back: front })
  const card = (await d.cards.where('noteId').equals(note.id).first())!
  return { note, card }
}

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  await d.decks.bulkAdd([
    { id: 'x', name: 'N5', archived: false, createdAt: 0 },
    { id: 'y', name: 'N4', archived: false, createdAt: 0 },
    { id: 'old', name: 'Cũ', archived: true, createdAt: 0 },
  ])
})

describe('loadRecentNewWords', () => {
  it('gives today’s newest new words, one per note, at most three', async () => {
    const ws = await Promise.all(['一', '二', '三', '四'].map((f) => word(f)))
    await d.reviewLogs.bulkAdd([
      ...ws.map((w, i) => log(w.card.id, FROM + (i + 1) * 1000)),
      log(ws[3].card.id, FROM + 9000, { newNote: false }), // a later answer of the same word
    ])
    expect((await loadRecentNewWords(d, FROM, [])).map((n) => n.front)).toEqual(['四', '三', '二'])
  })

  it('skips yesterday, practice, suspended cards, archived decks and decks outside Học’s selection', async () => {
    const ok = await word('ok')
    const old = await word('昨日')
    const prac = await word('練習')
    const susp = await word('停止')
    const arch = await word('古', 'old')
    const other = await word('他', 'y')
    await d.cards.update(susp.card.id, { suspended: true })
    await d.reviewLogs.bulkAdd([
      log(ok.card.id, FROM + 1),
      log(old.card.id, FROM - 1),
      log(prac.card.id, FROM + 2, { mode: 'practice' }),
      log(susp.card.id, FROM + 3),
      log(arch.card.id, FROM + 4),
      log(other.card.id, FROM + 5),
      log('gone', FROM + 6),
    ])
    expect((await loadRecentNewWords(d, FROM, ['x'])).map((n) => n.front)).toEqual(['ok'])
    expect((await loadRecentNewWords(d, FROM, [])).map((n) => n.front)).toEqual(['他', 'ok'])
  })
})
