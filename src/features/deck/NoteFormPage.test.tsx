import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { loadDeckNotes } from '../../db/importService'
import { planImport } from '../../lib/flashImport/plan'
import { splitCards } from '../../lib/flashImport/split'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import NoteFormPage from './NoteFormPage'

let d: KotobaDB

function Where() {
  const { pathname } = useLocation()
  return <p>Trang {pathname}</p>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/notes/new" element={<NoteFormPage />} />
        <Route path="/notes/:id" element={<NoteFormPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <Toaster />
    </MemoryRouter>,
  )
}

const save = () => screen.getByRole('button', { name: 'Lưu' })

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
  await d.decks.bulkAdd([
    { id: 'a', name: 'Bài 1', archived: false, createdAt: 0 },
    { id: 'b', name: 'Bài 2', archived: false, createdAt: 0 },
  ])
})

describe('NoteFormPage — thêm thẻ', () => {
  it('requires front and back, then saves them with the tags into the deck from ?deck=', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new?deck=b')
    await screen.findByLabelText('Tập')
    expect(screen.getByRole('heading', { name: 'Thêm thẻ' })).toBeInTheDocument()
    expect(screen.getByLabelText('Tập')).toHaveValue('b')

    await user.click(save())
    expect(screen.getByText('Hãy nhập mặt trước.')).toBeInTheDocument()
    expect(screen.getByText('Hãy nhập mặt sau.')).toBeInTheDocument()
    expect(screen.getByLabelText('Mặt trước')).toHaveFocus()
    expect(await d.notes.count()).toBe(0)

    await user.type(screen.getByLabelText('Mặt trước'), '  食べる ')
    await user.type(screen.getByLabelText('Mặt sau'), 'たべる{Enter}ăn  ')
    await user.type(screen.getByLabelText(/^Nhãn/), 'bài 1, động từ')
    await user.click(save())

    expect(await screen.findByText('Trang /decks/b')).toBeInTheDocument()
    const [note] = await d.notes.toArray()
    expect(note).toMatchObject({ deckId: 'b', front: '食べる', back: 'たべる\năn', tags: ['bài 1', 'động từ'] })
    expect(await d.cards.where('noteId').equals(note.id).count()).toBe(1)
    expect(screen.getByText('Đã thêm thẻ 食べる')).toBeInTheDocument()
  })

  it('báo từ đã có, ghi rõ tập và nghĩa, nhưng vẫn thêm được', async () => {
    const user = userEvent.setup()
    await d.decks.add({ id: 'c', name: 'Động vật', parentId: 'a', archived: false, createdAt: 0 })
    await addNote(d, 'c', { front: '猫', back: 'ねこ · con mèo' })
    renderAt('/notes/new?deck=b')
    const front = await screen.findByLabelText('Mặt trước')
    await user.type(front, '犬')
    expect(screen.queryByText('Từ này đã có trong Kho từ:')).not.toBeInTheDocument()
    await user.clear(front)
    await user.type(front, '猫 ')
    expect(await screen.findByText('Từ này đã có trong Kho từ:')).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('Tập Bài 1 › Động vật: ねこ · con mèo')
    await user.type(screen.getByLabelText('Mặt sau'), 'con mèo')
    await user.click(save())
    await waitFor(async () => expect(await d.notes.count()).toBe(2))
  })

  it('has no fields of the old word model', async () => {
    renderAt('/notes/new')
    await screen.findByLabelText('Tập')
    for (const label of ['Từ', 'Nghĩa', 'Hán Việt', 'Từ loại', 'JLPT', 'Mẹo nhớ', 'Âm gần giống']) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: 'Thêm ví dụ' })).not.toBeInTheDocument()
    expect(screen.queryByText('Chọn ảnh')).not.toBeInTheDocument()
  })

  it('a card made in the form is a duplicate when the same line is imported again', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new?deck=a')
    await screen.findByLabelText('Tập')
    await user.type(screen.getByLabelText('Mặt trước'), 'ありがとう')
    await user.type(screen.getByLabelText('Mặt sau'), 'cảm ơn')
    await user.click(save())
    await screen.findByText('Trang /decks/a')
    const rows = splitCards('ありがとう\tcảm ơn\nありがとう \t cảm ơn nhé', { face: 'tab', card: 'newline', swap: false })
    expect(planImport(rows.slice(0, 1), await loadDeckNotes(d, 'a'), 'a')[0].status).toBe('duplicate')
    expect(planImport(rows.slice(1), await loadDeckNotes(d, 'a'), 'a')[0].status).toBe('update')
  })

  it('shows a card preview that follows the fields', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new')
    await screen.findByLabelText('Tập')
    await user.type(screen.getByLabelText('Mặt trước'), '水')
    await user.type(screen.getByLabelText('Mặt sau'), 'みず{Enter}nước')
    const preview = screen.getByRole('region', { name: 'Xem trước thẻ' })
    expect(within(preview).getByText('水')).toHaveAttribute('lang', 'ja')
    // The Japanese run sits in its own lang="ja" span, so match on the whole paragraph.
    expect(within(preview).getByText((_, el) => el?.classList.contains("card-text-back") === true && /^みず\s+nước$/.test(el.textContent ?? ""))).toBeInTheDocument()
  })

  it('nothing is focused on load', async () => {
    const note = await addNote(d, 'a', { front: '水', back: 'nước' })
    renderAt(`/notes/${note.id}`)
    await screen.findByLabelText('Mặt trước')
    expect(document.body).toHaveFocus()
  })
})

describe('NoteFormPage — sửa từ', () => {
  it('saves edits, moves to another deck, and lists the schedule and the review history', async () => {
    const user = userEvent.setup()
    const note = await addNote(d, 'a', { front: '水', back: 'nước' }, 1000)
    const [card] = await d.cards.where('noteId').equals(note.id).toArray()
    await d.cards.update(card.id, { fsrs: { ...card.fsrs, state: 2, stability: 12.5, lapses: 3, scheduled_days: 12, due: 2_000_000_000_000 } })
    await d.reviewLogs.add({
      id: 'l1',
      cardId: card.id,
      rating: 3,
      reviewedAt: new Date(2026, 11, 1, 9, 5).getTime(),
      durationMs: 4200,
      mode: 'srs',
      deckId: 'a',
      fsrsLog: { rating: 3, state: 0, due: 0, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: 0 },
    })
    renderAt(`/notes/${note.id}`)
    await screen.findByLabelText('Tập')
    expect(screen.getByRole('heading', { name: 'Sửa thẻ' })).toBeInTheDocument()

    const schedule = screen.getByRole('table', { name: 'Lịch ôn của thẻ' })
    const [row] = within(schedule).getAllByRole('row').slice(1)
    expect(row).toHaveTextContent('Đang nhớ')
    expect(row).toHaveTextContent('12,5 ngày')
    expect(within(row).getAllByRole('cell').at(-1)).toHaveTextContent('3')
    const history = screen.getByRole('table', { name: 'Lịch sử chấm' })
    expect(history).toHaveTextContent('01/12/2026')
    expect(history).toHaveTextContent('Đã thuộc')
    expect(history).toHaveTextContent('4,2 giây')

    const back = screen.getByLabelText('Mặt sau')
    expect(back).toHaveValue('nước')
    await user.clear(back)
    await user.type(back, 'nước, nước uống')
    await user.selectOptions(screen.getByLabelText('Tập'), 'b')
    await user.click(save())
    await waitFor(async () => expect(await d.notes.get(note.id)).toMatchObject({ back: 'nước, nước uống', deckId: 'b' }))
    expect(await screen.findByText('Đã lưu thẻ 水')).toBeInTheDocument()
    expect((await d.cards.get(card.id))?.fsrs.stability).toBe(12.5)
  })

  it('keeps the image of a note converted from phase 1 and shows it under the back', async () => {
    const user = userEvent.setup()
    const note = await addNote(d, 'a', { front: '猫', back: 'mèo' })
    await d.notes.update(note.id, { image: 'data:image/png;base64,AAAA' })
    renderAt(`/notes/${note.id}`)
    const back = await screen.findByLabelText('Mặt sau')
    const preview = screen.getByRole('region', { name: 'Xem trước thẻ' })
    expect(within(preview).getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,AAAA')
    await user.type(back, ', con mèo')
    await user.click(save())
    await waitFor(async () => expect((await d.notes.get(note.id))?.back).toBe('mèo, con mèo'))
    expect((await d.notes.get(note.id))?.image).toBe('data:image/png;base64,AAAA')
  })

  it('an unknown id shows a not-found state', async () => {
    renderAt('/notes/khong-co')
    expect(await screen.findByText('Không tìm thấy thẻ này')).toBeInTheDocument()
  })
})
