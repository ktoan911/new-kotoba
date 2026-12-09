import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { applyImportPlan, loadPlanContext } from '../../db/importService'
import { normalizeJson } from '../../lib/import/normalizeJson'
import { planImport } from '../../lib/import/plan'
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

describe('NoteFormPage — thêm từ', () => {
  it('requires word and meaning, then saves every field into the deck from ?deck=', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new?deck=b')
    await screen.findByLabelText('Tập')
    expect(screen.getByRole('heading', { name: 'Thêm từ' })).toBeInTheDocument()
    expect(screen.getByLabelText('Tập')).toHaveValue('b')

    await user.click(save())
    expect(screen.getByText('Hãy nhập từ.')).toBeInTheDocument()
    expect(screen.getByText('Hãy nhập nghĩa.')).toBeInTheDocument()
    expect(screen.getByLabelText('Từ')).toHaveFocus()
    expect(await d.notes.count()).toBe(0)

    await user.type(screen.getByLabelText('Từ'), '食べる')
    await user.type(screen.getByLabelText(/^Cách đọc/), 'た.べる')
    await user.type(screen.getByLabelText('Nghĩa'), 'ăn')
    await user.type(screen.getByLabelText('Hán Việt'), 'THỰC')
    await user.type(screen.getByLabelText('Từ loại'), 'động từ')
    await user.selectOptions(screen.getByLabelText('JLPT'), 'N5')
    await user.type(screen.getByLabelText(/^Tag/), 'bài 1, động từ')
    await user.click(screen.getByRole('button', { name: 'Thêm ví dụ' }))
    await user.type(screen.getByLabelText('Câu ví dụ 1'), 'ご飯を食べる。')
    await user.type(screen.getByLabelText('Nghĩa câu 1'), 'Ăn cơm.')
    await user.type(screen.getByLabelText('Mẹo nhớ'), 'Thực phẩm')
    await user.type(screen.getByLabelText('Âm gần giống'), 'ta bê')
    await user.type(screen.getByLabelText(/^Cao độ/), '2')
    await user.click(save())

    expect(await screen.findByText('Trang /decks/b')).toBeInTheDocument()
    const [note] = await d.notes.toArray()
    expect(note).toMatchObject({
      deckId: 'b',
      word: '食べる',
      reading: 'たべる',
      readingDotted: 'た.べる',
      meaning: 'ăn',
      hanviet: 'THỰC',
      pos: 'động từ',
      jlpt: 'N5',
      tags: ['bài 1', 'động từ'],
      examples: [{ jp: 'ご飯を食べる。', vi: 'Ăn cơm.' }],
      mnemonic: 'Thực phẩm',
      soundAlike: 'ta bê',
      pitch: [2],
    })
    expect(await d.cards.where('noteId').equals(note.id).count()).toBe(2)
    expect(screen.getByText('Đã thêm từ 食べる')).toBeInTheDocument()
  })

  it('a kana-only word saved with an empty reading reads as itself', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new?deck=a')
    await screen.findByLabelText('Tập')
    await user.type(screen.getByLabelText('Từ'), 'ありがとう')
    await user.type(screen.getByLabelText('Nghĩa'), 'cảm ơn')
    await user.click(save())
    await screen.findByText('Trang /decks/a')
    const [note] = await d.notes.toArray()
    expect(note).toMatchObject({ word: 'ありがとう', reading: 'ありがとう' })
  })

  it('a romaji reading is saved as hiragana', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new?deck=a')
    await screen.findByLabelText('Tập')
    await user.type(screen.getByLabelText('Từ'), '勉強')
    await user.type(screen.getByLabelText(/^Cách đọc/), 'benkyou')
    await user.type(screen.getByLabelText('Nghĩa'), 'học tập')
    await user.click(save())
    await screen.findByText('Trang /decks/a')
    const [note] = await d.notes.toArray()
    expect(note).toMatchObject({ word: '勉強', reading: 'べんきょう' })
    expect(note.readingDotted).toBeUndefined()
  })

  it('re-importing words made in the form updates them instead of adding duplicates', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new?deck=a')
    await screen.findByLabelText('Tập')
    await user.type(screen.getByLabelText('Từ'), 'ありがとう')
    await user.type(screen.getByLabelText('Nghĩa'), 'cảm ơn')
    await user.click(save())
    await screen.findByText('Trang /decks/a')
    const [saved] = await d.notes.toArray()
    expect(saved.reading).toBe('ありがとう')

    const items = normalizeJson(JSON.stringify([{ word: 'ありがとう', meaning: 'cảm ơn (lịch sự)' }])).items
    const plan = planImport(items, { ...(await loadPlanContext(d)), target: { deckId: 'a' }, sameDeck: 'update', otherDeck: 'keep' })
    await applyImportPlan(d, plan)
    const notes = await d.notes.toArray()
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ id: saved.id, meaning: 'cảm ơn (lịch sự)' })
  })

  it('adds and removes example rows', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new')
    await screen.findByLabelText('Tập')
    expect(screen.getByRole('heading', { name: 'Thêm từ' })).toBeInTheDocument()
    expect(screen.getByLabelText('Tập')).toHaveValue('a')
    await user.click(screen.getByRole('button', { name: 'Thêm ví dụ' }))
    await user.click(screen.getByRole('button', { name: 'Thêm ví dụ' }))
    await user.type(screen.getByLabelText('Câu ví dụ 2'), '二')
    await user.click(screen.getByRole('button', { name: 'Xóa ví dụ 1' }))
    expect(screen.queryByLabelText('Câu ví dụ 2')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Câu ví dụ 1')).toHaveValue('二')
  })

  it('shows a card preview that follows the fields', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new')
    await screen.findByLabelText('Tập')
    expect(screen.getByRole('heading', { name: 'Thêm từ' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Từ'), '水')
    await user.type(screen.getByLabelText('Nghĩa'), 'nước')
    const preview = screen.getByRole('region', { name: 'Xem trước thẻ' })
    expect(within(preview).getAllByText('水').length).toBeGreaterThan(0)
    expect(within(preview).getByText('nước')).toBeInTheDocument()
  })

  it('a picked image that cannot be read shows a Vietnamese error and keeps the form', async () => {
    const user = userEvent.setup()
    renderAt('/notes/new')
    await screen.findByLabelText('Tập')
    expect(screen.getByRole('heading', { name: 'Thêm từ' })).toBeInTheDocument()
    await user.upload(screen.getByLabelText('Chọn ảnh'), new File(['x'], 'a.png', { type: 'image/png' }))
    expect(await screen.findByText('Không đọc được ảnh này. Hãy thử ảnh khác.')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})

describe('NoteFormPage — sửa từ', () => {
  it('?focus=mnemonic puts focus in the mnemonic field', async () => {
    const note = await addNote(d, 'a', { word: '水', reading: 'みず', meaning: 'nước', tags: [], examples: [] })
    renderAt(`/notes/${note.id}?focus=mnemonic`)
    const field = await screen.findByLabelText('Mẹo nhớ')
    await waitFor(() => expect(field).toHaveFocus())
  })

  it('without ?focus nothing is focused on load', async () => {
    const note = await addNote(d, 'a', { word: '水', reading: 'みず', meaning: 'nước', tags: [], examples: [] })
    renderAt(`/notes/${note.id}`)
    await screen.findByLabelText('Mẹo nhớ')
    expect(document.body).toHaveFocus()
  })

  it('saves edits, moves to another deck, and lists the cards and the review history', async () => {
    const user = userEvent.setup()
    const note = await addNote(d, 'a', { word: '水', reading: 'みず', meaning: 'nước', tags: [], examples: [] }, 1000)
    const card = (await d.cards.where('noteId').equals(note.id).toArray()).find((c) => c.kind === 'recognize')!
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
    expect(screen.getByRole('heading', { name: 'Sửa từ' })).toBeInTheDocument()

    const cards = screen.getByRole('table', { name: 'Các thẻ của từ' })
    const reviewRow = within(cards).getAllByRole('row').find((r) => r.textContent?.includes('Nhật → Việt'))!
    expect(reviewRow).toHaveTextContent('Đang nhớ')
    expect(reviewRow).toHaveTextContent('12,5 ngày')
    expect(within(reviewRow).getAllByRole('cell').at(-1)).toHaveTextContent('3')
    const history = screen.getByRole('table', { name: 'Lịch sử chấm' })
    expect(history).toHaveTextContent('01/12/2026')
    expect(history).toHaveTextContent('Nhớ')
    expect(history).toHaveTextContent('4,2 giây')

    const meaning = screen.getByLabelText('Nghĩa')
    await user.clear(meaning)
    await user.type(meaning, 'nước, nước uống')
    await user.selectOptions(screen.getByLabelText('Tập'), 'b')
    await user.click(save())
    await waitFor(async () => expect(await d.notes.get(note.id)).toMatchObject({ meaning: 'nước, nước uống', deckId: 'b' }))
    expect(await screen.findByText('Đã lưu từ 水')).toBeInTheDocument()
  })

  it('a readings block needs no meaning; editing its readings rewrites reading, readingDotted and the kanji', async () => {
    const user = userEvent.setup()
    const note = await addNote(d, 'a', {
      kind: 'kanjiReadings',
      word: '抱',
      reading: 'かかえる、だく',
      readingDotted: 'かか.える、だ.く',
      meaning: 'Cách đọc: かか.える、だ.く',
      tags: [],
      examples: [],
    })
    renderAt(`/notes/${note.id}`)
    await screen.findByLabelText('Tập')
    expect(screen.getByRole('heading', { name: 'Sửa từ' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Nghĩa')).not.toBeInTheDocument()
    const readings = screen.getByLabelText(/^Các cách đọc/)
    expect(readings).toHaveValue('かか.える、だ.く')

    await user.clear(readings)
    await user.type(readings, 'いだ.く、だ.く、ホウ')
    await user.click(save())
    await waitFor(async () =>
      expect(await d.notes.get(note.id)).toMatchObject({
        reading: 'いだく、だく、ホウ',
        readingDotted: 'いだ.く、だ.く、ホウ',
        meaning: 'Cách đọc: いだ.く、だ.く、ホウ',
      }),
    )
    expect((await d.kanjiNotes.get('抱'))?.readings).toEqual(['いだ.く', 'だ.く', 'ホウ'])
  })

  it('a readings block without dots clears readingDotted', async () => {
    const user = userEvent.setup()
    const note = await addNote(d, 'a', {
      kind: 'kanjiReadings',
      word: '抱',
      reading: 'かかえる、だく',
      readingDotted: 'かか.える、だ.く',
      meaning: 'Cách đọc: かか.える、だ.く',
      tags: [],
      examples: [],
    })
    renderAt(`/notes/${note.id}`)
    const readings = await screen.findByLabelText(/^Các cách đọc/)
    await user.clear(readings)
    await user.type(readings, 'ホウ、だく')
    await user.click(save())
    await waitFor(async () => expect((await d.notes.get(note.id))?.reading).toBe('ホウ、だく'))
    expect((await d.notes.get(note.id))?.readingDotted).toBeUndefined()
    expect((await d.kanjiNotes.get('抱'))?.readings).toEqual(['ホウ', 'だく'])
  })

  it('an unknown id shows a not-found state', async () => {
    renderAt('/notes/khong-co')
    expect(await screen.findByText('Không tìm thấy từ này')).toBeInTheDocument()
  })
})
