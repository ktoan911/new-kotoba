import { describe, expect, it } from 'vitest'
import { createDb, type KotobaDB } from './db'
import { createDeck } from './decks'
import { applyImport, exportDeckTsv, importIntoNewDeck, importSampleN5, loadDeckNotes } from './importService'
import { addNote } from './notes'
import { grade } from './study'
import { newId } from '../lib/ids'
import { planImport } from '../lib/flashImport/plan'
import { splitCards } from '../lib/flashImport/split'

const fresh = () => createDb(`t-${newId()}`)
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()

const split = (text: string) => splitCards(text, { face: 'tab', card: 'newline', swap: false })

/** Plans `text` against the notes of `deckId`, as the import page does. */
async function plan(d: KotobaDB, deckId: string, text: string) {
  return planImport(split(text), await loadDeckNotes(d, deckId), deckId)
}

async function dump(d: KotobaDB) {
  return { decks: await d.decks.toArray(), notes: await d.notes.toArray(), cards: await d.cards.toArray() }
}

describe('applyImport', () => {
  it('adds new rows with one card each, updates the back of an update row and keeps its progress, skips the rest', async () => {
    const d = fresh()
    const deck = await createDeck(d, { name: 'Bài 1' }, NOW)
    const other = await createDeck(d, { name: 'Bài 2' }, NOW)
    const water = await addNote(d, deck.id, { front: '水', back: 'nước' }, NOW - 10)
    const fire = await addNote(d, deck.id, { front: '火', back: 'lửa' }, NOW - 9)
    await addNote(d, other.id, { front: '木', back: 'cây' }, NOW - 8)
    const [fireCard] = await d.cards.where('noteId').equals(fire.id).toArray()
    await grade(d, fireCard.id, 3, { now: NOW - 5, durationMs: 1000 })
    const graded = await d.cards.get(fireCard.id)

    const rows = await plan(d, deck.id, '金\t\n水\tnước\n火\tngọn lửa\n木\tcây\n土\tđất')
    expect(rows.map((r) => r.status)).toEqual(['missing', 'duplicate', 'update', 'new', 'new'])

    expect(await applyImport(d, deck.id, rows, NOW)).toEqual({ added: 2, updated: 1 })
    const notes = await d.notes.where('deckId').equals(deck.id).sortBy('createdAt')
    expect(notes.map((n) => [n.front, n.back])).toEqual([
      ['水', 'nước'],
      ['火', 'ngọn lửa'],
      ['木', 'cây'],
      ['土', 'đất'],
    ])
    // New cards are introduced in file order.
    expect(notes.slice(2).map((n) => n.createdAt)).toEqual([NOW, NOW + 1])
    for (const n of notes) expect(await d.cards.where('noteId').equals(n.id).count()).toBe(1)
    expect(await d.cards.get(fireCard.id)).toEqual(graded)
    expect((await d.notes.get(fire.id))?.updatedAt).toBe(NOW)
    expect(await d.notes.get(water.id)).toEqual(water)
    expect(await d.notes.where('deckId').equals(other.id).count()).toBe(1)
    d.close()
  })

  it('writes nothing when a row to update no longer exists, or the deck is gone', async () => {
    const d = fresh()
    const deck = await createDeck(d, { name: 'Bài 1' }, NOW)
    const note = await addNote(d, deck.id, { front: '水', back: 'nước' }, NOW)
    const rows = await plan(d, deck.id, '火\tlửa\n水\tnước uống')
    expect(rows.map((r) => r.status)).toEqual(['new', 'update'])
    await d.notes.delete(note.id)
    const before = await dump(d)
    await expect(applyImport(d, deck.id, rows, NOW)).rejects.toThrow('chưa ghi gì cả')
    expect(await dump(d)).toEqual(before)
    await expect(applyImport(d, 'khong-co', rows.slice(0, 1), NOW)).rejects.toThrow('Không tìm thấy tập')
    expect(await dump(d)).toEqual(before)
    d.close()
  })
})

describe('importIntoNewDeck', () => {
  it('creates the deck and its cards together', async () => {
    const d = fresh()
    const rows = planImport(split('学生\tがくせい · học sinh\n先生\tせんせい · giáo viên'), [], '')
    const { deckId, added, updated } = await importIntoNewDeck(d, '  Từ của tôi ', rows, NOW)
    expect({ added, updated }).toEqual({ added: 2, updated: 0 })
    expect((await d.decks.get(deckId))?.name).toBe('Từ của tôi')
    expect(await d.notes.where('deckId').equals(deckId).count()).toBe(2)
    expect(await d.cards.count()).toBe(2)
    d.close()
  })

  it('writes nothing for an invalid deck name', async () => {
    const d = fresh()
    const rows = planImport(split('a\tb'), [], '')
    await expect(importIntoNewDeck(d, '   ', rows, NOW)).rejects.toThrow('Tên tập đang trống.')
    expect(await dump(d)).toEqual({ decks: [], notes: [], cards: [] })
    d.close()
  })
})

describe('importSampleN5', () => {
  it('creates "Mẫu N5" with the 15 words once; a second run adds nothing and keeps edited backs', async () => {
    const d = fresh()
    const deckId = await importSampleN5(d, NOW)
    expect((await d.decks.get(deckId))?.name).toBe('Mẫu N5')
    const notes = await d.notes.where('deckId').equals(deckId).sortBy('createdAt')
    expect(notes).toHaveLength(15)
    expect(notes[0]).toMatchObject({ front: '学生', back: 'がくせい · học sinh, sinh viên' })
    expect(notes.at(-1)).toMatchObject({ front: 'コーヒー', back: 'cà phê' })
    expect(await d.cards.count()).toBe(15)

    await d.notes.update(notes[0].id, { back: 'sinh viên (đã sửa)' })
    expect(await importSampleN5(d, NOW + 1000)).toBe(deckId)
    expect(await d.notes.count()).toBe(15)
    expect((await d.notes.get(notes[0].id))?.back).toBe('sinh viên (đã sửa)')
    d.close()
  })
})

describe('exportDeckTsv', () => {
  it('exports the deck tree oldest first, and the file imports back as all duplicates', async () => {
    const d = fresh()
    const deck = await createDeck(d, { name: 'Bài 1' }, NOW)
    const sub = await createDeck(d, { name: 'Phần A', parentId: deck.id }, NOW)
    await addNote(d, deck.id, { front: '食べる', back: 'たべる\năn, "xơi"' }, NOW + 2)
    await addNote(d, sub.id, { front: '水', back: 'nước\tlạnh' }, NOW + 1)
    await addNote(d, deck.id, { front: '火', back: 'lửa' }, NOW + 3)

    const tsv = await exportDeckTsv(d, deck.id)
    expect(tsv).toBe('水\t"nước\tlạnh"\n食べる\t"たべる\năn, ""xơi"""\n火\tlửa')
    expect(split(tsv).map((c) => [c.front, c.back])).toEqual([
      ['水', 'nước\tlạnh'],
      ['食べる', 'たべる\năn, "xơi"'],
      ['火', 'lửa'],
    ])
    const rows = await plan(d, deck.id, await exportDeckTsv(d, deck.id))
    expect(rows.filter((r) => r.front !== '水').every((r) => r.status === 'duplicate')).toBe(true)
    d.close()
  })
})

describe('loadDeckNotes', () => {
  it('reads only the notes of the deck, through the [deckId+front] index', async () => {
    const d = fresh()
    const a = await createDeck(d, { name: 'A' }, NOW)
    const b = await createDeck(d, { name: 'B' }, NOW)
    const n = await addNote(d, a.id, { front: '水', back: 'nước' }, NOW)
    await addNote(d, b.id, { front: '火', back: 'lửa' }, NOW)
    expect(await loadDeckNotes(d, a.id)).toEqual([{ id: n.id, deckId: a.id, front: '水', back: 'nước' }])
    d.close()
  })
})
