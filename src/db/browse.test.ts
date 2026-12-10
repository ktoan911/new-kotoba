import { describe, expect, it } from 'vitest'
import { loadBrowseNotes } from './browse'
import { createDb } from './db'
import { addNote } from './notes'
import { saveSettings } from './settings'
import { newId } from '../lib/ids'

async function setup() {
  const d = createDb(`t-${newId()}`)
  await d.decks.bulkAdd([
    { id: 'root', name: 'N3', archived: false, createdAt: 0 },
    { id: 'kid', name: 'Bài 1', parentId: 'root', archived: false, createdAt: 0 },
    { id: 'old', name: 'Cũ', parentId: 'root', archived: true, createdAt: 0 },
    { id: 'other', name: 'N2', archived: false, createdAt: 0 },
    { id: 'gone', name: 'Lưu trữ', archived: true, createdAt: 0 },
  ])
  await addNote(d, 'kid', { front: 'c', back: 'C' }, 30)
  await addNote(d, 'root', { front: 'a', back: 'A' }, 10)
  await addNote(d, 'other', { front: 'b', back: 'B' }, 20)
  await addNote(d, 'old', { front: 'o', back: 'O' }, 40)
  await addNote(d, 'gone', { front: 'g', back: 'G' }, 50)
  return d
}
const fronts = (ns: { front: string }[]) => ns.map((n) => n.front)

describe('loadBrowseNotes', () => {
  it('a deck returns itself and its subdecks, oldest first', async () => {
    const d = await setup()
    expect(fronts(await loadBrowseNotes(d, 'root'))).toEqual(['a', 'c'])
    expect(fronts(await loadBrowseNotes(d, 'kid'))).toEqual(['c'])
    d.close()
  })

  it('an archived deck returns its whole subtree', async () => {
    const d = await setup()
    expect(fronts(await loadBrowseNotes(d, 'gone'))).toEqual(['g'])
    d.close()
  })

  it('without a deck it follows the selected decks and their subdecks', async () => {
    const d = await setup()
    await saveSettings(d, { selectedDeckIds: ['root'] })
    expect(fronts(await loadBrowseNotes(d))).toEqual(['a', 'c'])
    d.close()
  })

  it('with nothing selected it returns every non-archived deck', async () => {
    const d = await setup()
    expect(fronts(await loadBrowseNotes(d))).toEqual(['a', 'b', 'c'])
    d.close()
  })

  it('includes suspended notes', async () => {
    const d = await setup()
    const [card] = await d.cards.toArray()
    await d.cards.update(card.id, { suspended: true })
    expect(await loadBrowseNotes(d, 'root')).toHaveLength(2)
    d.close()
  })
})
