import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { getSettings } from '../../db/settings'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import DecksPage from './DecksPage'

// Downloads are caught: jsdom cannot save files.
const downloads = vi.hoisted(() => [] as { name: string; text: string; type: string }[])
vi.mock('../../lib/download', () => ({
  downloadText: (name: string, text: string, type: string) => downloads.push({ name, text, type }),
}))

let d: KotobaDB

function Where() {
  const { pathname, search } = useLocation()
  return <p>Trang {pathname + search}</p>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/decks" element={<DecksPage />} />
        <Route path="/decks/:id" element={<DecksPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <Toaster />
    </MemoryRouter>,
  )
}

const deckList = () => screen.findByRole('navigation', { name: 'Các tập' })

beforeEach(async () => {
  // jsdom has no layout: give the word table's scroll box a viewport height, as the stylesheet does.
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
  await d.decks.bulkAdd([
    { id: 'a', name: 'N3', archived: false, createdAt: 0 },
    { id: 'a1', name: 'Bài 5', parentId: 'a', archived: false, createdAt: 0 },
    { id: 'z', name: 'Cũ', archived: true, createdAt: 0 },
  ])
  await addNote(d, 'a1', { front: '水', back: 'nước' })
})

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
})

describe('DecksPage', () => {
  it('lists the deck tree with word counts; a subdeck sits under its parent', async () => {
    renderAt('/decks')
    const parent = within(await deckList()).getByRole('link', { name: /^N3/ })
    expect(parent).toHaveTextContent('1 từ')
    const child = within(await deckList()).getByRole('link', { name: /^Bài 5/ })
    expect(parent.closest('li')).toContainElement(child)
    expect(screen.getByText('Chọn một tập để xem các từ.')).toBeInTheDocument()
  })

  it('mỗi tập ghi số từ đã học, tính cả tập con', async () => {
    await addNote(d, 'a1', { front: '火', back: 'lửa' })
    const note = (await d.notes.toArray()).find((n) => n.front === '水')!
    await d.cards.where('noteId').equals(note.id).modify((c) => {
      c.fsrs.state = 2
    })
    renderAt('/decks')
    for (const name of [/^N3/, /^Bài 5/]) {
      expect(within(await deckList()).getByRole('link', { name })).toHaveTextContent('2 từ · đã học 1 · ')
    }
    expect(screen.getByText('3 tập · 2 từ · đã học 1')).toBeInTheDocument()
  })

  it('"Học" studies only that deck and opens Học hôm nay', async () => {
    const user = userEvent.setup()
    renderAt('/decks')
    await user.click(await screen.findByRole('button', { name: 'Học tập N3 › Bài 5' }))
    expect(await screen.findByText('Trang /')).toBeInTheDocument()
    expect((await getSettings(d)).selectedDeckIds).toEqual(['a1'])
  })

  it('"Lật thẻ" links to the free flip-through of that deck', async () => {
    renderAt('/decks')
    const link = await screen.findByRole('link', { name: 'Lật thẻ N3 › Bài 5' })
    expect(link).toHaveAttribute('href', '/flashcards/a1')
  })

  it('an archived deck has no "Học" button and its menu offers "Bỏ lưu trữ"', async () => {
    const user = userEvent.setup()
    renderAt('/decks')
    within(await deckList()).getByRole('link', { name: /^Cũ/ })
    expect(screen.queryByRole('button', { name: 'Học tập Cũ' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thao tác với tập Cũ' }))
    await user.click(screen.getByRole('menuitem', { name: 'Bỏ lưu trữ' }))
    await waitFor(async () => expect((await d.decks.get('z'))?.archived).toBe(false))
    expect(await screen.findByText('Đã bỏ lưu trữ tập "Cũ"')).toBeInTheDocument()
  })

  it('the deck menu opens the delete dialog and "Nhập vào tập này" goes to the importer', async () => {
    const user = userEvent.setup()
    renderAt('/decks')
    const menuButton = await screen.findByRole('button', { name: 'Thao tác với tập N3' })
    await user.click(menuButton)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(menuButton).toHaveFocus()

    await user.click(menuButton)
    await user.click(screen.getByRole('menuitem', { name: 'Xóa tập' }))
    expect(screen.getByRole('dialog', { name: 'Xóa tập "N3"?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(menuButton).toHaveFocus()

    await user.click(menuButton)
    await user.click(screen.getByRole('menuitem', { name: 'Nhập vào tập này' }))
    expect(await screen.findByText('Trang /import?deck=a')).toBeInTheDocument()
  })

  it('"Xuất từ đã học (.txt)" downloads the words met with their meaning, or says there are none yet', async () => {
    const user = userEvent.setup()
    downloads.length = 0
    renderAt('/decks')
    await user.click(await screen.findByRole('button', { name: 'Thao tác với tập N3' }))
    await user.click(screen.getByRole('menuitem', { name: 'Xuất từ đã học (.txt)' }))
    expect(await screen.findByText('Tập "N3" chưa có từ nào đã học.')).toBeInTheDocument()
    expect(downloads).toHaveLength(0)

    const note = (await d.notes.toArray())[0]
    const card = (await d.cards.where('noteId').equals(note.id).first())!
    await d.cards.update(card.id, { fsrs: { ...card.fsrs, state: 2, reps: 1, last_review: 1 } })
    await user.click(screen.getByRole('button', { name: 'Thao tác với tập N3' }))
    await user.click(screen.getByRole('menuitem', { name: 'Xuất từ đã học (.txt)' }))
    expect(await screen.findByText('Đã xuất 1 từ đã học của tập "N3".')).toBeInTheDocument()
    expect(downloads).toEqual([
      { name: 'N3-tu-da-hoc.txt', text: expect.stringMatching(/^N3\nTừ đã học: 1\/1 · xuất ngày .*\n\n1\. 水 — nước\n$/), type: 'text/plain;charset=utf-8' },
    ])
  })

  it('"Tạo tập mới" creates a deck and opens it', async () => {
    const user = userEvent.setup()
    renderAt('/decks')
    await user.click(await screen.findByRole('button', { name: 'Tạo tập mới' }))
    await user.type(screen.getByLabelText('Tên tập'), 'N2')
    await user.click(screen.getByRole('button', { name: 'Tạo tập' }))
    expect(await screen.findByRole('heading', { name: 'N2' })).toBeInTheDocument()
    expect(screen.getByText('Đã tạo tập "N2"')).toBeInTheDocument()
  })

  it('/decks/:id shows the deck table with a way back to the list', async () => {
    renderAt('/decks/a')
    expect(await screen.findByRole('heading', { name: 'N3' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Các tập' })).toHaveAttribute('href', '/decks')
    expect(await screen.findByText('水')).toBeInTheDocument() // the subdeck's words are part of the deck
    expect(screen.getByRole('link', { name: 'Thêm thẻ' })).toHaveAttribute('href', '/decks/a/edit?add')
    expect(screen.getByRole('link', { name: 'Sửa thẻ' })).toHaveAttribute('href', '/decks/a/edit')
  })

  it('an unknown deck id goes back to the list', async () => {
    renderAt('/decks/khong-co')
    expect(await screen.findByText('Chọn một tập để xem các từ.')).toBeInTheDocument()
  })
})
