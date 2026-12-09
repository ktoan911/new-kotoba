import { describe, expect, it } from 'vitest'
import { createDb, type KotobaDB } from './db'
import { createDeck } from './decks'
import { applyImportPlan, loadPlanContext } from './importService'
import { addNote, type NoteInput } from './notes'
import { grade } from './study'
import type { Note } from './types'
import { exportDeckJson } from '../lib/export/deckJson'
import { exportFreeText } from '../lib/export/freeText'
import { newId } from '../lib/ids'
import { normalizeJson } from '../lib/import/normalizeJson'
import { parseFreeText } from '../lib/import/parseFreeText'
import { planImport, type ImportTarget, type OtherDeckPolicy } from '../lib/import/plan'
import type { ImportItem } from '../lib/import/types'

/** Export a deck, then import the file back through the real pipeline and read the stored notes. */

const fresh = () => createDb(`t-${newId()}`)
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()

const base = { tags: [], examples: [] }
const WORDS: NoteInput[] = [
  {
    word: '勉強',
    reading: 'べんきょう',
    meaning: 'học tập, sự học',
    hanviet: 'MIỄN CƯỜNG',
    pos: 'danh từ, động từ する',
    jlpt: 'N5',
    tags: ['bài 1', 'N5'],
    examples: [
      { jp: '毎日日本語を勉強します。', reading: 'まいにちにほんごをべんきょうします。', vi: 'Mỗi ngày tôi học tiếng Nhật.' },
      { jp: '勉強が好きです。' },
    ],
    mnemonic: 'Gắng (miễn) sức (cường) thì mới học được',
  },
  { ...base, word: 'ありがとう', reading: 'ありがとう', meaning: 'cảm ơn' },
  { ...base, word: '食べる', reading: 'たべる', readingDotted: 'た.べる', meaning: 'ăn' },
  { ...base, word: '粗末', reading: 'そまつ', meaning: 'Sự hèn mọn; thô sơ, sơ sài (đồ ăn)', hanviet: 'THÔ MẠT' },
  { ...base, word: '予防', reading: 'よぼう', meaning: 'Phòng ngừa, đề phòng', hanviet: 'DƯ PHÒNG' },
]
const BLOCK: NoteInput = {
  ...base,
  word: '抱',
  reading: 'かかえる、だく',
  readingDotted: 'かか.える、だ.く',
  meaning: 'Cách đọc: かか.える、だ.く',
  kind: 'kanjiReadings',
}

const JSON_FIELDS = ['word', 'reading', 'readingDotted', 'meaning', 'hanviet', 'pos', 'jlpt', 'tags', 'examples', 'mnemonic'] as const
/** Free text carries no tags, examples, pos, jlpt or mnemonic. */
const TEXT_FIELDS = ['word', 'reading', 'readingDotted', 'meaning', 'hanviet'] as const

const pick = (n: Note, fields: readonly (keyof Note)[]) => Object.fromEntries(fields.map((f) => [f, n[f]]))

async function seed(d: KotobaDB) {
  const source = await createDeck(d, { name: 'Bài 5' }, NOW)
  for (const w of WORDS) await addNote(d, source.id, w, NOW)
  const block = await addNote(d, source.id, BLOCK, NOW)
  return { source, block }
}

async function exportDeck(d: KotobaDB, deckId: string, format: 'json' | 'text'): Promise<string> {
  const { readingsBlockNoteIds } = await loadPlanContext(d)
  const notes = await d.notes.where('deckId').equals(deckId).toArray()
  return format === 'json'
    ? exportDeckJson('Bài 5', notes, readingsBlockNoteIds)
    : exportFreeText(notes, readingsBlockNoteIds)
}

const parse = (text: string, format: 'json' | 'text'): ImportItem[] => {
  const result = format === 'json' ? normalizeJson(text) : parseFreeText(text)
  expect(result.fatal).toBeUndefined()
  return result.items
}

async function importInto(d: KotobaDB, items: ImportItem[], target: ImportTarget, otherDeck: OtherDeckPolicy) {
  const plan = planImport(items, { ...(await loadPlanContext(d)), target, sameDeck: 'update', otherDeck })
  expect(plan.errors).toEqual([])
  return applyImportPlan(d, plan, NOW + 1000)
}

/** Adds the reading いだ.く to the 抱 block of an exported file. */
function addReading(text: string, format: 'json' | 'text'): string {
  if (format === 'text') return text.replace('だ.く\n', 'だ.く\nいだ.く\n')
  const data = JSON.parse(text)
  data.words.find((w: { word: string }) => w.word === '抱').readings.push('いだ.く')
  return JSON.stringify(data)
}

describe.each(['json', 'text'] as const)('export %s, then import', (format) => {
  const fields = format === 'json' ? JSON_FIELDS : TEXT_FIELDS

  it('into an empty new deck stores every note as the original, the 抱 block as a block', async () => {
    const d = fresh()
    const { source } = await seed(d)
    const originals = await d.notes.where('deckId').equals(source.id).toArray()

    const { created, deckIds } = await importInto(
      d,
      parse(await exportDeck(d, source.id, format), format),
      { newDeck: { name: 'Bản sao' } },
      'copy',
    )

    expect(created).toBe(originals.length)
    const copies = await d.notes.where('deckId').equals(deckIds[0]!).toArray()
    expect(copies).toHaveLength(originals.length)
    for (const o of originals) {
      const copy = copies.find((c) => c.word === o.word)!
      expect(pick(copy, fields)).toEqual(pick(o, fields))
    }
    const block = copies.find((c) => c.word === '抱')!
    expect((await d.cards.where('noteId').equals(block.id).toArray()).map((c) => c.kind)).toEqual(['kanjiReadings'])
    expect((await d.kanjiNotes.get('抱'))!.readings).toEqual(['かか.える', 'だ.く'])
    d.close()
  })

  it('into the source deck updates the notes in place, the 抱 block keeping its id and progress', async () => {
    const d = fresh()
    const { source, block } = await seed(d)
    const [blockCard] = await d.cards.where('noteId').equals(block.id).toArray()
    await grade(d, blockCard!.id, 3, { now: NOW, durationMs: 1000 })
    const graded = (await d.cards.get(blockCard!.id))!
    const noteCount = await d.notes.count()

    const text = addReading(await exportDeck(d, source.id, format), format)
    const result = await importInto(d, parse(text, format), { deckId: source.id }, 'keep')

    expect(result).toMatchObject({ created: 0, updated: noteCount, moved: 0 })
    expect(await d.notes.count()).toBe(noteCount)
    const after = (await d.notes.get(block.id))!
    expect(after).toMatchObject({
      deckId: source.id,
      reading: 'かかえる、だく、いだく',
      readingDotted: 'かか.える、だ.く、いだ.く',
      meaning: 'Cách đọc: かか.える、だ.く、いだ.く',
    })
    expect(await d.cards.where('noteId').equals(block.id).toArray()).toEqual([graded])
    expect((await d.kanjiNotes.get('抱'))!.readings).toEqual(['かか.える', 'だ.く', 'いだ.く'])
    d.close()
  })
})
