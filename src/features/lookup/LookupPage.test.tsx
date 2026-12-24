import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import type { KanjiEntry } from '../../lib/kanji/dict'
import LookupPage, { maziiUrl } from './LookupPage'

const loadKanjiDict = vi.hoisted(() => vi.fn<() => Promise<Map<string, KanjiEntry>>>())
vi.mock('../../lib/kanji/dict', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/kanji/dict')>()),
  loadKanjiDict,
}))

const GAKU: KanjiEntry = {
  source: 'mazii',
  kanji: '学',
  level: '5',
  stroke_count: '8',
  han_viet: 'HỌC',
  onyomi: 'ガク',
  kunyomi: 'まな.ぶ',
  meaning: 'học',
  composition: [],
  examples: [
    { word: '学生', reading: 'がくせい', han_viet: 'HỌC SINH', meaning: 'học sinh' },
    { word: '学校', reading: 'がっこう', han_viet: 'HỌC HIỆU', meaning: 'trường học' },
  ],
  top_comments: [],
}

let d: KotobaDB

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  loadKanjiDict.mockResolvedValue(new Map([['学', GAKU]]))
  await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

function renderPage(path = '/tra-tu') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/tra-tu" element={<LookupPage />} />
        <Route path="*" element={<p>khác</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Tra từ', () => {
  it('tìm trong thẻ của bạn và từ điển Mazii ngoại tuyến, có link sang Mazii', async () => {
    await addNote(d, 'a', { front: '学生', back: 'がくせい · học sinh' })
    renderPage('/tra-tu?q=学生')
    const mine = await screen.findByRole('region', { name: 'Trong thẻ của bạn' })
    expect(within(mine).getByText('Bài 1')).toBeInTheDocument()
    const dict = screen.getByRole('region', { name: /Từ điển/ })
    expect(await within(dict).findByText('がくせい')).toBeInTheDocument()
    expect(within(dict).getByText('HỌC SINH')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Xem "学生" trên Mazii' })).toHaveAttribute('href', maziiUrl('学生'))
    expect(maziiUrl('学生')).toBe('https://mazii.net/vi-VN/search/word/javi/%E5%AD%A6%E7%94%9F')
    // Without an account the AI asks to sign in.
    expect(screen.getByText(/Cần đăng nhập để dùng AI/)).toBeInTheDocument()
  })

  it('tra bằng nghĩa tiếng Việt, không dấu cũng được', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.type(screen.getByRole('searchbox', { name: 'Từ cần tra' }), 'truong hoc')
    const dict = await screen.findByRole('region', { name: /Từ điển/ })
    expect(await within(dict).findByText('学校')).toBeInTheDocument()
  })

  it('thêm một từ của từ điển vào tập', async () => {
    const user = userEvent.setup()
    renderPage('/tra-tu?q=学校')
    const dict = screen.getByRole('region', { name: /Từ điển/ })
    await user.click(await within(dict).findByRole('button', { name: 'Thêm vào tập' }))
    const dialog = screen.getByRole('dialog', { name: 'Thêm vào tập' })
    expect(await within(dialog).findByRole('combobox', { name: 'Tập' })).toHaveValue('a')
    expect(within(dialog).getByLabelText('Mặt sau')).toHaveValue('がっこう · trường học')
    await user.click(within(dialog).getByRole('button', { name: 'Thêm thẻ' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const notes = await d.notes.toArray()
    expect(notes).toMatchObject([{ deckId: 'a', front: '学校', back: 'がっこう · trường học' }])
    // A second time: already in the deck.
    await user.click(within(dict).getByRole('button', { name: 'Thêm vào tập' }))
    const again = screen.getByRole('dialog', { name: 'Thêm vào tập' })
    await within(again).findByRole('combobox', { name: 'Tập' })
    await user.click(within(again).getByRole('button', { name: 'Thêm thẻ' }))
    expect(await screen.findByText('Tập này đã có thẻ với mặt trước này.')).toBeInTheDocument()
  })
})
