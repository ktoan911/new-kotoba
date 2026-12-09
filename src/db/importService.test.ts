import { describe, expect, it } from 'vitest'
import { createDb, type KotobaDB } from './db'
import { applyImportPlan, importSampleN5, loadPlanContext } from './importService'
import { updateNote } from './notes'
import { grade, loadQueue } from './study'
import { newId } from '../lib/ids'
import { normalizeJson } from '../lib/import/normalizeJson'
import { parseFreeText } from '../lib/import/parseFreeText'
import { planImport, type ImportPlan, type ImportTarget } from '../lib/import/plan'
import { recomputeStatus, type ImportItem } from '../lib/import/types'
import sample2 from '../../public/samples/sample-2.json?raw'
import sampleFreeText from '../../public/samples/sample-freetext.txt?raw'
import sampleN5 from '../../public/samples/sample-n5.json?raw'

const fresh = () => createDb(`t-${newId()}`)
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()
const SAMPLES: Record<string, string> = {
  'sample-2.json': sample2,
  'sample-freetext.txt': sampleFreeText,
  'sample-n5.json': sampleN5,
}
const sample = (name: string) => SAMPLES[name]!

async function planFor(d: KotobaDB, items: ImportItem[], target: ImportTarget): Promise<ImportPlan> {
  return planImport(items, { ...(await loadPlanContext(d)), target, sameDeck: 'update', otherDeck: 'keep' })
}

async function counts(d: KotobaDB) {
  return {
    decks: await d.decks.count(),
    notes: await d.notes.count(),
    cards: await d.cards.count(),
    kanjiNotes: await d.kanjiNotes.count(),
  }
}

/** Grades the recognize card of the note with `word` and returns it. */
async function gradeWord(d: KotobaDB, word: string) {
  const n = await d.notes.filter((x) => x.word === word).first()
  const card = await d.cards.where('noteId').equals(n!.id).filter((c) => c.kind === 'recognize').first()
  await grade(d, card!.id, 3, { now: NOW, durationMs: 1000 })
  return (await d.cards.get(card!.id))!
}

describe('applyImportPlan', () => {
  it('reimport keeps progress', async () => {
    const d = fresh()
    const parsed = normalizeJson(sample('sample-2.json'))
    expect(parsed.fatal).toBeUndefined()
    const first = await applyImportPlan(d, await planFor(d, parsed.items, { newDeck: { name: 'Mẫu' } }))
    expect(first).toMatchObject({ created: 2, updated: 0, moved: 0 })
    expect(first.deckIds).toHaveLength(1)
    expect(await d.notes.count()).toBe(2)

    const graded = await gradeWord(d, '勉強')
    expect(graded.fsrs.reps).toBe(1)

    const again = await applyImportPlan(d, await planFor(d, parsed.items, { deckId: first.deckIds[0]! }))
    expect(again).toMatchObject({ created: 0, updated: 2, moved: 0 })
    expect(await d.notes.count()).toBe(2)
    expect((await d.cards.get(graded.id))!.fsrs).toEqual(graded.fsrs)
    expect(await d.reviewLogs.where('cardId').equals(graded.id).count()).toBe(1)
    d.close()
  })

  it('update overwrites only the fields the item has', async () => {
    const d = fresh()
    const parsed = normalizeJson(sample('sample-2.json'))
    const { deckIds } = await applyImportPlan(d, await planFor(d, parsed.items, { newDeck: { name: 'Mẫu' } }))
    const sparse = normalizeJson('[{ "word": "勉強", "reading": "べんきょう", "meaning": "sự học" }]')
    expect(await applyImportPlan(d, await planFor(d, sparse.items, { deckId: deckIds[0]! }))).toMatchObject({
      updated: 1,
    })
    const n = await d.notes.filter((x) => x.word === '勉強').first()
    expect(n).toMatchObject({ meaning: 'sự học', hanviet: 'MIỄN CƯỜNG', jlpt: 'N5', tags: ['bài 1'] })
    expect(n!.examples).toHaveLength(1)
    expect(n!.mnemonic).toBe('Gắng (miễn) sức (cường) thì mới học được')
    d.close()
  })

  it("'move' moves the note and keeps its cards", async () => {
    const d = fresh()
    const parsed = normalizeJson(sample('sample-2.json'))
    const { deckIds } = await applyImportPlan(d, await planFor(d, parsed.items, { newDeck: { name: 'Cũ' } }))
    const graded = await gradeWord(d, '勉強')
    const p = planImport(parsed.items.slice(0, 1), {
      ...(await loadPlanContext(d)),
      target: { newDeck: { name: 'Mới' } },
      sameDeck: 'update',
      otherDeck: 'move',
    })
    const res = await applyImportPlan(d, p)
    expect(res).toMatchObject({ created: 0, updated: 0, moved: 1 })
    const n = (await d.notes.get(graded.noteId))!
    expect(n.deckId).toBe(res.deckIds[0])
    expect(n.deckId).not.toBe(deckIds[0])
    expect((await d.cards.get(graded.id))!.fsrs).toEqual(graded.fsrs)
    d.close()
  })

  it('creates a nested deck path once, reusing existing ancestors', async () => {
    const d = fresh()
    await d.decks.add({ id: 'n3', name: 'N3', archived: false, createdAt: 0 })
    const parsed = normalizeJson(
      JSON.stringify([
        { word: '水', meaning: 'nước', reading: 'みず', deck: 'N3 › Bài 5' },
        { word: '火', meaning: 'lửa', reading: 'ひ', deck: 'N3 › Bài 5' },
        { word: '木', meaning: 'cây', reading: 'き', deck: 'N4 › Bài 1' },
        { word: '金', meaning: 'vàng', reading: 'きん', deck: 'N4 › Bài 2' },
      ]),
    )
    const res = await applyImportPlan(d, await planFor(d, parsed.items, { deckId: 'n3' }))
    expect(res.created).toBe(4)
    const decks = await d.decks.toArray()
    const byName = (name: string) => decks.filter((x) => x.name === name)
    expect(decks).toHaveLength(5)
    expect(byName('Bài 5')).toHaveLength(1)
    expect(byName('Bài 5')[0]!.parentId).toBe('n3')
    const n4 = byName('N4')
    expect(n4).toHaveLength(1)
    expect(n4[0]!.parentId).toBeUndefined()
    expect(byName('Bài 1')[0]!.parentId).toBe(n4[0]!.id)
    expect(byName('Bài 2')[0]!.parentId).toBe(n4[0]!.id)
    expect(await d.notes.where('deckId').equals(byName('Bài 5')[0]!.id).count()).toBe(2)
    d.close()
  })

  describe('broken json writes nothing', () => {
    it('a fatal parse result is never applied', async () => {
      const d = fresh()
      const parsed = normalizeJson('[{')
      expect(parsed.fatal).toBeTruthy()
      expect(parsed.items).toEqual([])
      expect(await counts(d)).toEqual({ decks: 0, notes: 0, cards: 0, kanjiNotes: 0 })
      d.close()
    })

    it('a failure midway rolls the whole import back', async () => {
      const d = fresh()
      const free = parseFreeText(sample('sample-freetext.txt')).items
      const block = recomputeStatus({ ...free[0]!, word: '抱' })
      const good = normalizeJson(sample('sample-2.json')).items
      const plan = await planFor(d, [block, ...good], { newDeck: { name: 'Bài đọc' } })
      expect(plan.create).toHaveLength(3)
      plan.create.push({ item: good[0]!, deckRef: { deckId: 'không-có' } })
      await expect(applyImportPlan(d, plan)).rejects.toThrow()
      expect(await counts(d)).toEqual({ decks: 0, notes: 0, cards: 0, kanjiNotes: 0 })
      d.close()
    })
  })

  it('free text into new deck then 3 more lines', async () => {
    const d = fresh()
    const items = parseFreeText(sample('sample-freetext.txt')).items
    items[0] = recomputeStatus({ ...items[0]!, word: '抱' })
    expect(items.every((x) => x.status !== 'error')).toBe(true)
    const first = await applyImportPlan(d, await planFor(d, items, { newDeck: { name: 'Bài đọc' } }))
    expect(first.created).toBe(8)
    expect(await d.notes.count()).toBe(8)
    const block = await d.notes.filter((x) => x.word === '抱').first()
    expect(block).toMatchObject({ reading: 'かかえる、だく', readingDotted: 'かか.える、だ.く' })
    expect(block!.meaning).toBe('Cách đọc: かか.える、だ.く')
    expect((await d.kanjiNotes.get('抱'))!.readings).toEqual(['かか.える', 'だ.く'])

    const graded = await gradeWord(d, '予防')
    const more = parseFreeText(
      [
        '予防,よぼう Phòng ngừa,đề phòng DƯ PHÒNG',
        '一致,いっち nhất trí NHẤT TRÍ',
        '練習,れんしゅう luyện tập LUYỆN TẬP',
      ].join('\n'),
    ).items
    const deckId = first.deckIds[0]!
    const second = await applyImportPlan(d, await planFor(d, more, { deckId }))
    expect(second).toMatchObject({ created: 1, updated: 2, moved: 0 })
    expect(await d.notes.count()).toBe(9)
    expect(await d.notes.where('deckId').equals(deckId).count()).toBe(9)
    expect((await d.cards.get(graded.id))!.fsrs).toEqual(graded.fsrs)
    d.close()
  })

  it('a readings block update replaces the readings list and keeps the card', async () => {
    const d = fresh()
    const first = parseFreeText('抱\nだ.く').items
    const { deckIds } = await applyImportPlan(d, await planFor(d, first, { newDeck: { name: 'Hán tự' } }))
    const card = (await d.cards.toArray())[0]!
    const second = parseFreeText('抱\nかか.える\nだ.く\nほう').items
    expect(await applyImportPlan(d, await planFor(d, second, { deckId: deckIds[0]! }))).toMatchObject({
      created: 0,
      updated: 1,
    })
    const n = (await d.notes.toArray())[0]!
    expect(n).toMatchObject({
      reading: 'かかえる、だく、ほう',
      readingDotted: 'かか.える、だ.く、ほう',
      meaning: 'Cách đọc: かか.える、だ.く、ほう',
    })
    expect((await d.kanjiNotes.get('抱'))!.readings).toEqual(['かか.える', 'だ.く', 'ほう'])
    expect(await d.cards.toArray()).toEqual([card])

    // Replacing (not merging) lets a reimport remove a wrong reading.
    await applyImportPlan(d, await planFor(d, parseFreeText('抱\nかか.える').items, { deckId: deckIds[0]! }))
    expect((await d.notes.toArray())[0]).toMatchObject({ reading: 'かかえる', readingDotted: 'かか.える' })
    expect((await d.kanjiNotes.get('抱'))!.readings).toEqual(['かか.える'])

    // A list without dots clears the old dotted spelling.
    await applyImportPlan(d, await planFor(d, parseFreeText('抱\nほう').items, { deckId: deckIds[0]! }))
    const plain = (await d.notes.toArray())[0]!
    expect(plain.readingDotted).toBeUndefined()
    expect(plain).toMatchObject({ reading: 'ほう', meaning: 'Cách đọc: ほう' })
    expect((await d.kanjiNotes.get('抱'))!.readings).toEqual(['ほう'])
    expect(await d.cards.count()).toBe(1)
    d.close()
  })

  it('a readings block whose meaning was edited is updated on reimport, not duplicated', async () => {
    const d = fresh()
    const text = '抱\nかか.える\nだ.く'
    const plan = await planFor(d, parseFreeText(text).items, { newDeck: { name: 'Hán tự' } })
    const { deckIds } = await applyImportPlan(d, plan)
    const n = (await d.notes.toArray())[0]!
    await updateNote(d, n.id, { meaning: 'ôm, bế' })
    const again = await applyImportPlan(d, await planFor(d, parseFreeText(text).items, { deckId: deckIds[0]! }))
    expect(again).toMatchObject({ created: 0, updated: 1 })
    expect(await d.notes.count()).toBe(1)
    expect(await d.cards.count()).toBe(1)
    d.close()
  })

  it('a word note whose meaning starts with "Cách đọc: " is updated as a word on reimport', async () => {
    const d = fresh()
    const json = '[{ "word": "読", "reading": "よむ", "meaning": "Cách đọc: よ.む" }]'
    const first = await applyImportPlan(d, await planFor(d, normalizeJson(json).items, { newDeck: { name: 'Từ' } }))
    expect(first.created).toBe(1)
    const again = await applyImportPlan(d, await planFor(d, normalizeJson(json).items, { deckId: first.deckIds[0]! }))
    expect(again).toMatchObject({ created: 0, updated: 1 })
    expect(await d.notes.count()).toBe(1)
    expect(await d.cards.count()).toBe(2)
    d.close()
  })
})

describe('import order', () => {
  // Eight words, so a random order (ties broken by id) matches by chance only 1 time in 40 320.
  const WORDS = ['いぬ', 'ねこ', 'とり', 'うま', 'さる', 'うし', 'ぶた', 'へび']

  it('new words come out of loadQueue in file order', async () => {
    const d = fresh()
    const json = JSON.stringify(WORDS.map((w) => ({ word: w, reading: w, meaning: `nghĩa ${w}` })))
    const plan = await planFor(d, normalizeJson(json).items, { newDeck: { name: 'Thứ tự' } })
    await applyImportPlan(d, plan, NOW)
    const { queue, notes } = await loadQueue(d, { deckIds: [], direction: 'mixed', now: NOW + 60_000 })
    expect(queue.map((c) => notes.get(c.noteId)!.word)).toEqual(WORDS)
    d.close()
  })

  it('the N5 sample is studied in file order', async () => {
    const d = fresh()
    await importSampleN5(d, NOW)
    const fileOrder = normalizeJson(sample('sample-n5.json')).items.map((it) => it.word)
    const { queue, notes } = await loadQueue(d, { deckIds: [], direction: 'mixed', now: NOW + 60_000 })
    expect(queue.map((c) => notes.get(c.noteId)!.word)).toEqual(fileOrder.slice(0, 10))
    d.close()
  })
})

describe('importSampleN5', () => {
  it('imports 15 words into the deck "Mẫu N5"', async () => {
    const d = fresh()
    const deckId = await importSampleN5(d)
    expect((await d.decks.get(deckId))!.name).toBe('Mẫu N5')
    expect(await d.notes.where('deckId').equals(deckId).count()).toBe(15)
    d.close()
  })

  it('the sample file is clean real N5 data', () => {
    const parsed = normalizeJson(sample('sample-n5.json'))
    expect(parsed.fileDeck).toBe('Mẫu N5')
    expect(parsed.items).toHaveLength(15)
    for (const it of parsed.items) {
      expect(it.warnings).toEqual([])
      expect(it.jlpt).toBe('N5')
    }
    expect(parsed.items.filter((it) => it.examples.some((e) => e.vi)).length).toBeGreaterThanOrEqual(5)
  })
})
