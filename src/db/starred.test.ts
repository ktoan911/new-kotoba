import { beforeEach, describe, expect, it } from 'vitest'
import { exportBackup, validateBackup } from './backup'
import { createDb, type KotobaDB } from './db'
import { countDecks } from './decks'
import { addNote } from './notes'
import { DEFAULT_SETTINGS } from './settings'
import { clearStars, setStarred, setStarredOnly } from './starred'
import { loadQueue } from './study'
import { loadBrowseNotes } from './browse'
import { newId } from '../lib/ids'

let d: KotobaDB
const NOW = new Date(2026, 11, 13, 10, 0).getTime()

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  await d.decks.bulkAdd([
    { id: 'n2', name: 'N2', archived: false, createdAt: 0 },
    { id: 'n2-a', name: 'Bài 1', parentId: 'n2', archived: false, createdAt: 0 },
    { id: 'n3', name: 'N3', archived: false, createdAt: 0 },
  ])
})

async function words(deckId: string, ...fronts: string[]) {
  const out = []
  for (const [i, front] of fronts.entries()) out.push(await addNote(d, deckId, { front, back: 'nghĩa' }, i + 1))
  return out
}

describe('stars', () => {
  it('star and unstar a note without touching its content or edit time', async () => {
    const [n] = await words('n2', '潰す')
    await setStarred(d, n.id, true, 500)
    expect((await d.notes.get(n.id))?.starredAt).toBe(500)
    await setStarred(d, n.id, false)
    const after = await d.notes.get(n.id)
    expect(after).not.toHaveProperty('starredAt')
    expect(after?.updatedAt).toBe(n.updatedAt)
  })

  it('"Bỏ sao tất cả" clears a deck and its subdecks only', async () => {
    const [a] = await words('n2', '潰す')
    const [b] = await words('n2-a', '粗末')
    const [c] = await words('n3', '迷い')
    for (const n of [a, b, c]) await setStarred(d, n.id, true)
    await clearStars(d, 'n2')
    expect((await d.notes.where('starredAt').above(0).toArray()).map((n) => n.id)).toEqual([c.id])
  })

  it('a starred note survives a backup', async () => {
    const [n] = await words('n2', '潰す')
    await setStarred(d, n.id, true, 500)
    await setStarredOnly(d, 'n2', 3, NOW)
    const file = validateBackup(JSON.parse(JSON.stringify(await exportBackup(d))))
    expect(file.notes[0].starredAt).toBe(500)
    expect(file.decks.find((x) => x.id === 'n2')?.starredOnlyUntil).toBeGreaterThan(NOW)
  })
})

describe('"Chỉ học từ gắn sao"', () => {
  it('lasts the chosen number of study days and can be turned off', async () => {
    await setStarredOnly(d, 'n2', 3, NOW)
    expect((await d.decks.get('n2'))?.starredOnlyUntil).toBe(new Date(2026, 11, 16, 4, 0).getTime())
    await setStarredOnly(d, 'n2', null, NOW)
    expect(await d.decks.get('n2')).not.toHaveProperty('starredOnlyUntil')
  })

  it('Học studies only the starred words of that deck (subdecks included); other decks are unchanged', async () => {
    const [a1, a2] = await words('n2', '潰す', '粗末')
    const [sub1, sub2] = await words('n2-a', '見つめる', '用意')
    const [b1, b2] = await words('n3', '迷い', '強盗')
    await setStarred(d, a1.id, true)
    await setStarred(d, sub2.id, true)
    await setStarred(d, b1.id, true)
    await setStarredOnly(d, 'n2', 2, NOW)

    const q = await loadQueue(d, { deckIds: [], now: NOW, settings: { ...DEFAULT_SETTINGS, newPerDay: 50 } })
    const noteIds = new Set(q.queue.map((c) => c.noteId))
    expect(noteIds).toEqual(new Set([a1.id, sub2.id, b1.id, b2.id]))
    expect(noteIds.has(a2.id) || noteIds.has(sub1.id)).toBe(false)

    // Two study days later the mode is over: every word comes back.
    const later = new Date(2026, 11, 15, 5, 0).getTime()
    const all = await loadQueue(d, { deckIds: [], now: later, settings: { ...DEFAULT_SETTINGS, newPerDay: 50 } })
    expect(all.queue).toHaveLength(6)
  })

  it('Kho từ counts stars, and only starred words as due in the mode', async () => {
    const [a1] = await words('n2', '潰す', '粗末')
    await d.cards.toCollection().modify((c) => {
      c.fsrs.state = 2
      c.fsrs.due = NOW - 1
    })
    await setStarred(d, a1.id, true)
    const counts = () =>
      Promise.all([d.decks.toArray(), d.notes.toArray(), d.cards.toArray()]).then(([decks, notes, cards]) =>
        countDecks(decks, notes, cards, DEFAULT_SETTINGS, NOW),
      )
    expect((await counts()).find((x) => x.id === 'n2')).toMatchObject({ starredCount: 1, dueCount: 2 })
    await setStarredOnly(d, 'n2', 1, NOW)
    expect((await counts()).find((x) => x.id === 'n2')).toMatchObject({ starredCount: 1, dueCount: 1 })
  })

  it('Lật thẻ of a deck in the mode shows its starred cards; `starred` keeps starred cards anywhere', async () => {
    const [a1] = await words('n2', '潰す', '粗末')
    const [b1] = await words('n3', '迷い', '強盗')
    await setStarred(d, a1.id, true)
    await setStarred(d, b1.id, true)
    await setStarredOnly(d, 'n2', 1, NOW)
    const fronts = (notes: { front: string }[]) => notes.map((n) => n.front)
    expect(fronts(await loadBrowseNotes(d, 'n2', { now: NOW }))).toEqual(['潰す'])
    expect(fronts(await loadBrowseNotes(d, 'n3', { now: NOW }))).toEqual(['迷い', '強盗'])
    expect(fronts(await loadBrowseNotes(d, 'n3', { now: NOW, starred: true }))).toEqual(['迷い'])
  })
})
