import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote, type NoteInput } from '../../db/notes'
import type { Note } from '../../db/types'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import NoteTable from './NoteTable'

let d: KotobaDB

const DECKS = [
  { id: 'a', path: 'Bài 1' },
  { id: 'b', path: 'Bài 2' },
]

function renderTable() {
  return render(
    <MemoryRouter>
      <NoteTable deckId="a" deckIds={['a']} decks={DECKS} />
      <Toaster />
    </MemoryRouter>,
  )
}

const word = (w: string, reading: string, meaning: string, extra: Partial<NoteInput> = {}): NoteInput => ({
  word: w,
  reading,
  meaning,
  tags: [],
  examples: [],
  ...extra,
})

async function seedThree() {
  await addNote(d, 'a', word('勉強', 'べんきょう', 'học tập', { hanviet: 'MIỄN CƯỜNG', tags: ['bài 1'], jlpt: 'N5' }), 1)
  await addNote(d, 'a', word('食べる', 'たべる', 'ăn', { jlpt: 'N4' }), 2)
  await addNote(d, 'a', word('水', 'みず', 'nước'), 3)
}

const noteByWord = (w: string) => d.notes.filter((n) => n.word === w).first()

const table = () => screen.getByRole('table', { name: 'Các từ trong tập' })
/** Body rows (the header row excluded). */
const bodyRows = () => within(table()).queryAllByRole('row').slice(1)
const words = () => bodyRows().map((r) => r.querySelector('[data-col="word"]')?.textContent ?? '')

beforeEach(async () => {
  // jsdom has no layout: give the table's scroll box a viewport height, as the stylesheet does in a browser.
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
  await d.decks.bulkAdd([
    { id: 'a', name: 'Bài 1', archived: false, createdAt: 0 },
    { id: 'b', name: 'Bài 2', archived: false, createdAt: 0 },
  ])
})

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
})

describe('NoteTable — cuộn ảo', () => {
  it('renders fewer than 100 rows for 10 000 notes', async () => {
    const notes: Note[] = Array.from({ length: 10_000 }, (_, i) => ({
      id: `n${i}`,
      deckId: 'a',
      word: `語${i}`,
      reading: 'ご',
      meaning: `nghĩa ${i}`,
      tags: [],
      examples: [],
      createdAt: i,
      updatedAt: i,
    }))
    await d.notes.bulkAdd(notes)
    renderTable()
    expect(await screen.findByText('語0', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getByText('10.000 từ')).toBeInTheDocument()
    const rows = bodyRows().length
    expect(rows).toBeGreaterThan(5)
    expect(rows).toBeLessThan(100)
    expect(table()).toHaveAttribute('aria-rowcount', '10001')
  }, 30_000)
})

describe('NoteTable — tìm, lọc, sắp xếp', () => {
  it('shows each note with its reading, meaning, status, next review and lapses', async () => {
    await seedThree()
    renderTable()
    await screen.findByText('勉強')
    const row = bodyRows().find((r) => r.textContent?.includes('勉強'))!
    expect(within(row).getByText('べんきょう')).toHaveAttribute('lang', 'ja')
    expect(within(row).getByText('học tập')).toBeInTheDocument()
    expect(within(row).getByText('Mới')).toBeInTheDocument()
    const study = await noteByWord('勉強')
    expect(within(row).getByRole('link', { name: '勉強' })).toHaveAttribute('href', `/notes/${study!.id}`)
  })

  it('search ignores Vietnamese accents and case over word, reading, meaning and Hán Việt', async () => {
    const user = userEvent.setup()
    await seedThree()
    renderTable()
    await screen.findByText('勉強')
    const search = screen.getByRole('searchbox', { name: 'Tìm từ' })

    await user.type(search, 'hoc')
    await waitFor(() => expect(words()).toEqual(['勉強']))

    await user.clear(search)
    await user.type(search, 'MIEN CUONG')
    await waitFor(() => expect(words()).toEqual(['勉強']))

    await user.clear(search)
    await user.type(search, 'たべ')
    await waitFor(() => expect(words()).toEqual(['食べる']))

    await user.clear(search)
    await waitFor(() => expect(words()).toHaveLength(3))
  })

  it('filters by status, tag and JLPT', async () => {
    const user = userEvent.setup()
    await seedThree()
    const water = await noteByWord('水')
    await d.cards.where('noteId').equals(water!.id).modify({ suspended: true })
    renderTable()
    await screen.findByText('勉強')

    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'Tạm ẩn')
    await waitFor(() => expect(words()).toEqual(['水']))
    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'Tất cả')

    await user.selectOptions(screen.getByLabelText('Tag'), 'bài 1')
    await waitFor(() => expect(words()).toEqual(['勉強']))
    await user.selectOptions(screen.getByLabelText('Tag'), 'Tất cả')

    await user.selectOptions(screen.getByLabelText('JLPT'), 'N4')
    await waitFor(() => expect(words()).toEqual(['食べる']))
  })

  it('clicking a column header sorts by it and a second click reverses', async () => {
    const user = userEvent.setup()
    await seedThree()
    renderTable()
    await screen.findByText('勉強')
    expect(words()).toEqual(['勉強', '食べる', '水'])

    await user.click(screen.getByRole('button', { name: 'Nghĩa' }))
    expect(words()).toEqual(['食べる', '勉強', '水']) // ăn, học tập, nước
    expect(screen.getByRole('columnheader', { name: 'Nghĩa' })).toHaveAttribute('aria-sort', 'ascending')

    await user.click(screen.getByRole('button', { name: 'Nghĩa' }))
    expect(words()).toEqual(['水', '勉強', '食べる'])
    expect(screen.getByRole('columnheader', { name: 'Nghĩa' })).toHaveAttribute('aria-sort', 'descending')
  })
})

describe('NoteTable — chọn và Hay quên', () => {
  it('the whole 44 px check cell is the tap target: clicking its label toggles the row', async () => {
    const user = userEvent.setup()
    await seedThree()
    renderTable()
    await screen.findByText('勉強')
    const box = screen.getByRole('checkbox', { name: 'Chọn 勉強' })
    const label = box.closest('label')!
    expect(label).toHaveClass('note-check-hit')
    await user.click(label)
    expect(box).toBeChecked()
    expect(screen.getByText('Đã chọn 1 từ')).toBeInTheDocument()
    await user.click(label)
    expect(box).not.toBeChecked()

    const all = screen.getByRole('checkbox', { name: 'Chọn tất cả' })
    await user.click(all.closest('label')!)
    expect(screen.getByText('Đã chọn 3 từ')).toBeInTheDocument()
  })

  it('a note with a card forgotten 6 times shows "Hay quên" with a "Viết mẹo nhớ" link, and can be filtered', async () => {
    const user = userEvent.setup()
    await seedThree()
    const water = await noteByWord('水')
    const [card] = await d.cards.where('noteId').equals(water!.id).toArray()
    await d.cards.update(card.id, { fsrs: { ...card.fsrs, state: 2, lapses: 6, scheduled_days: 3 } })
    renderTable()
    await screen.findByText('勉強')

    const row = (w: string) => bodyRows().find((r) => r.querySelector('[data-col="word"]')?.textContent === w)!
    await waitFor(() => expect(within(row('水')).getByText('Hay quên')).toBeInTheDocument())
    expect(within(row('水')).getByRole('link', { name: 'Viết mẹo nhớ' })).toHaveAttribute('href', `/notes/${water!.id}?focus=mnemonic`)
    expect(within(row('勉強')).queryByText('Hay quên')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'Hay quên')
    await waitFor(() => expect(words()).toEqual(['水']))
  })
})

describe('NoteTable — thao tác hàng loạt', () => {
  it('deletes the selected notes and "Hoàn tác" brings them back', async () => {
    const user = userEvent.setup()
    await seedThree()
    const cardsBefore = await d.cards.count()
    renderTable()
    await screen.findByText('勉強')

    await user.click(screen.getByRole('checkbox', { name: 'Chọn 勉強' }))
    await user.click(screen.getByRole('checkbox', { name: 'Chọn 食べる' }))
    const bar = screen.getByRole('region', { name: 'Thao tác với các từ đã chọn' })
    expect(within(bar).getByText('Đã chọn 2 từ')).toBeInTheDocument()

    await user.click(within(bar).getByRole('button', { name: 'Xóa' }))
    const dialog = screen.getByRole('dialog', { name: 'Xóa 2 từ?' })
    await user.click(within(dialog).getByRole('button', { name: 'Xóa' }))

    await waitFor(() => expect(words()).toEqual(['水']))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Đã xóa 2 từ')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Thao tác với các từ đã chọn' })).not.toBeInTheDocument()
    // The bulk bar is gone with the selection: focus goes to the undo button, not to <body>.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hoàn tác' })).toHaveFocus())

    await user.keyboard('{Enter}')
    await waitFor(() => expect(words()).toEqual(['勉強', '食べる', '水']))
    expect(await d.cards.count()).toBe(cardsBefore)
  })

  it('adds and removes a tag on the selected notes', async () => {
    const user = userEvent.setup()
    await seedThree()
    renderTable()
    await screen.findByText('勉強')

    await user.click(screen.getByRole('checkbox', { name: 'Chọn tất cả' }))
    await user.click(screen.getByRole('button', { name: 'Gắn tag' }))
    let dialog = screen.getByRole('dialog', { name: 'Gắn tag cho 3 từ' })
    await user.type(within(dialog).getByLabelText(/Tag/), 'ôn thi, khó')
    await user.click(within(dialog).getByRole('button', { name: 'Gắn tag' }))
    await waitFor(async () => {
      const notes = await d.notes.toArray()
      expect(notes.every((n) => n.tags.includes('ôn thi') && n.tags.includes('khó'))).toBe(true)
    })

    await user.click(screen.getByRole('checkbox', { name: 'Chọn 勉強' }))
    await user.click(screen.getByRole('button', { name: 'Bỏ tag' }))
    dialog = screen.getByRole('dialog', { name: 'Bỏ tag khỏi 1 từ' })
    await user.click(within(dialog).getByRole('checkbox', { name: 'bài 1' }))
    await user.click(within(dialog).getByRole('button', { name: 'Bỏ tag' }))
    await waitFor(async () => {
      const study = await noteByWord('勉強')
      expect(study?.tags).toEqual(['ôn thi', 'khó'])
    })
  })

  it('suspends and unsuspends the selected notes', async () => {
    const user = userEvent.setup()
    await seedThree()
    renderTable()
    await screen.findByText('勉強')

    await user.click(screen.getByRole('checkbox', { name: 'Chọn 水' }))
    await user.click(screen.getByRole('button', { name: 'Tạm ẩn' }))
    await waitFor(() => {
      const row = bodyRows().find((r) => r.textContent?.includes('水'))!
      expect(within(row).getByText('Tạm ẩn')).toBeInTheDocument()
    })
    expect((await d.cards.toArray()).filter((c) => c.suspended)).toHaveLength(2)

    await user.click(screen.getByRole('checkbox', { name: 'Chọn 水' }))
    await user.click(screen.getByRole('button', { name: 'Bỏ tạm ẩn' }))
    await waitFor(async () => expect((await d.cards.toArray()).some((c) => c.suspended)).toBe(false))
  })

  it('"Học lại từ đầu" asks first, then resets the cards to New', async () => {
    const user = userEvent.setup()
    await seedThree()
    const study = await noteByWord('勉強')
    await d.cards.where('noteId').equals(study!.id).modify((c) => {
      c.fsrs = { ...c.fsrs, state: 2, reps: 5, lapses: 2, scheduled_days: 30, stability: 30 }
    })
    renderTable()
    await screen.findByText('勉強')

    await user.click(screen.getByRole('checkbox', { name: 'Chọn 勉強' }))
    await user.click(screen.getByRole('button', { name: 'Học lại từ đầu' }))
    const dialog = screen.getByRole('dialog', { name: 'Học lại 1 từ từ đầu?' })
    await user.click(within(dialog).getByRole('button', { name: 'Học lại từ đầu' }))
    await waitFor(async () => {
      const cards = await d.cards.where('noteId').equals(study!.id).toArray()
      expect(cards.every((c) => c.fsrs.state === 0 && c.fsrs.reps === 0)).toBe(true)
    })
  })

  it('moves the selected notes to another deck', async () => {
    const user = userEvent.setup()
    await seedThree()
    renderTable()
    await screen.findByText('勉強')

    await user.click(screen.getByRole('checkbox', { name: 'Chọn 水' }))
    await user.click(screen.getByRole('button', { name: 'Chuyển tập' }))
    const dialog = screen.getByRole('dialog', { name: 'Chuyển 1 từ sang tập khác' })
    await user.selectOptions(within(dialog).getByLabelText('Tập đích'), 'Bài 2')
    await user.click(within(dialog).getByRole('button', { name: 'Chuyển' }))
    await waitFor(() => expect(words()).toEqual(['勉強', '食べる']))
    expect((await noteByWord('水'))?.deckId).toBe('b')
  })
})
