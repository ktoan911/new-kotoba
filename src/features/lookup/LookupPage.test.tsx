import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { getMeta } from '../../db/settings'
import { newId } from '../../lib/ids'
import type { KanjiEntry } from '../../lib/kanji/dict'
import LookupPage, { HISTORY_KEY, maziiUrl } from './LookupPage'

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
  it('hiện từ như một từ điển: cách đọc, Hán Việt, nghĩa, đã có trong tập nào, link Mazii', async () => {
    await addNote(d, 'a', { front: '学生', back: 'がくせい · học sinh' })
    renderPage('/tra-tu?q=学生')
    const entry = await screen.findByRole('article', { name: '学生' })
    expect(within(entry).getByText('がくせい')).toBeInTheDocument()
    expect(within(entry).getByText('「HỌC SINH」')).toBeInTheDocument()
    expect(within(entry).getByText('học sinh')).toBeInTheDocument()
    // The deck mark follows once the cards are read (a live query of their own).
    expect(await within(entry).findByText('Đã có trong tập "Bài 1"')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mở "学生" trên Mazii' })).toHaveAttribute('href', maziiUrl('学生'))
    expect(maziiUrl('学生')).toBe('https://mazii.net/vi-VN/search/word/javi/%E5%AD%A6%E7%94%9F')
    // Without an account the AI is not offered.
    expect(screen.queryByRole('button', { name: /AI/ })).toBeNull()
    // The search is kept in the history.
    await waitFor(async () => expect(await getMeta(d, HISTORY_KEY)).toEqual(['学生']))
  })

  it('tra bằng nghĩa tiếng Việt không dấu; bấm từ liên quan để mở từ đó', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.type(screen.getByRole('searchbox', { name: 'Từ cần tra' }), 'hoc')
    expect(await screen.findByRole('article')).toBeInTheDocument()
    const related = screen.getByRole('region', { name: 'Từ liên quan' })
    await user.click(within(related).getAllByRole('button')[0])
    await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Từ cần tra' })).not.toHaveValue('hoc'))
  })

  it('tab Hán tự liệt kê chữ Hán của từ', async () => {
    const user = userEvent.setup()
    renderPage('/tra-tu?q=学校')
    await user.click(await screen.findByRole('tab', { name: 'Hán tự' }))
    expect(await screen.findByText('HỌC')).toBeInTheDocument()
  })

  it('thêm một từ của từ điển vào tập', async () => {
    const user = userEvent.setup()
    renderPage('/tra-tu?q=学校')
    const entry = await screen.findByRole('article', { name: '学校' })
    await user.click(within(entry).getByRole('button', { name: 'Thêm 学校 vào tập' }))
    const dialog = screen.getByRole('dialog', { name: 'Thêm vào tập' })
    expect(await within(dialog).findByRole('combobox', { name: 'Tập' })).toHaveValue('a')
    expect(within(dialog).getByLabelText('Mặt sau')).toHaveValue('がっこう · trường học')
    await user.click(within(dialog).getByRole('button', { name: 'Thêm thẻ' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const notes = await d.notes.toArray()
    expect(notes).toMatchObject([{ deckId: 'a', front: '学校', back: 'がっこう · trường học' }])
    expect(await screen.findByText('Đã có trong tập "Bài 1"', undefined, { timeout: 4000 })).toBeInTheDocument()
  })
})
