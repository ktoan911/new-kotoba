import { describe, expect, it } from 'vitest'
import { createDb, DB_VERSION } from './db'
import { getMeta, getSettings } from './settings'
import { newId } from '../lib/ids'
import { phase1Rows, writePhase1Db } from '../test/phase1Fixture'

describe('upgrade from phase 1 (DB version 2) to version 3', () => {
  it('converts notes to front/back, keeps one card per note and every log, drops the old tables', async () => {
    const name = `t-${newId()}`
    await writePhase1Db(name, phase1Rows())

    const d = createDb(name)
    await d.open()
    expect(d.verno).toBe(DB_VERSION)
    expect(DB_VERSION).toBe(3)

    const notes = await d.notes.orderBy('id').toArray()
    expect(notes).toEqual([
      {
        id: 'n1',
        deckId: 'd1',
        front: '抱',
        back: 'かかえる、だく\nCách đọc: かか.える、だ.く',
        tags: [],
        createdAt: expect.any(Number),
        updatedAt: expect.any(Number),
      },
      {
        id: 'n2',
        deckId: 'd1',
        front: '勉強',
        back: [
          'べんきょう',
          'MIỄN CƯỜNG',
          'học tập',
          '毎日勉強します。 (まいにちべんきょうします。) — Ngày nào cũng học.',
          '勉強中。',
          'Mẹo: Gắng sức mà học',
        ].join('\n'),
        tags: ['bài 1', 'N5'],
        image: 'data:image/png;base64,AAAA',
        createdAt: expect.any(Number),
        updatedAt: expect.any(Number),
      },
      { id: 'n3', deckId: 'd2', front: '水', back: 'みず', tags: ['x'], createdAt: expect.any(Number), updatedAt: expect.any(Number) },
    ])

    const cards = await d.cards.orderBy('id').toArray()
    expect(cards.map((c) => [c.noteId, c.id])).toEqual([
      ['n1', 'c1'],
      ['n2', 'c2a'],
      ['n3', 'c3b'],
    ])
    expect(cards[1]).toMatchObject({ suspended: true, buriedUntil: expect.any(Number) })
    for (const c of cards) {
      expect(c).not.toHaveProperty('kind')
      expect(c).not.toHaveProperty('unlockedAt')
    }

    const logs = await d.reviewLogs.orderBy('id').toArray()
    expect(logs).toHaveLength(6)
    const cardIds = new Set(cards.map((c) => c.id))
    expect(logs.every((l) => cardIds.has(l.cardId))).toBe(true)
    expect(logs.map((l) => l.cardId)).toEqual(['c1', 'c2a', 'c2a', 'c2a', 'c3b', 'c3b'])

    expect(d.tables.map((t) => t.name).sort()).toEqual(['cards', 'decks', 'meta', 'notes', 'reviewLogs'])
    expect(await d.decks.count()).toBe(2)
    // The importer's duplicate lookup and the queue's deck/age index both work on the converted rows.
    expect(await d.notes.where('[deckId+front]').equals(['d1', '勉強']).primaryKeys()).toEqual(['n2'])
    expect(await d.notes.orderBy('[deckId+createdAt]').primaryKeys()).toEqual(['n1', 'n2', 'n3'])

    expect(await getMeta(d, 'settings')).toEqual({ newPerDay: 7, theme: 'dark' })
    expect(await getMeta(d, 'extraNew:2026-12-10')).toBe(5)
    const s = await getSettings(d)
    expect(s).toMatchObject({ newPerDay: 7, theme: 'dark', showBackFirst: false })
    for (const k of ['enabledKinds', 'autoPlayAudio', 'showHanviet', 'furiganaMode', 'studyMode', 'cardDirection', 'streakFreezesPerWeek']) {
      expect(s).not.toHaveProperty(k)
    }
    d.close()
  })

  it('does not throw on a malformed phase-1 note', async () => {
    const name = `t-${newId()}`
    const rows = phase1Rows()
    rows.notes.push({ id: 'bad', word: 42, examples: 'x', tags: null })
    await writePhase1Db(name, rows)
    const d = createDb(name)
    await d.open()
    expect(await d.notes.get('bad')).toMatchObject({ front: '', back: '', tags: [], deckId: '' })
    expect(await d.cards.where('noteId').equals('bad').count()).toBe(1)
    d.close()
  })
})
