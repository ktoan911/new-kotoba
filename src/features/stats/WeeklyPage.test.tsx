import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import type { ReviewLog } from '../../db/types'
import { newId } from '../../lib/ids'
import WeeklyPage from './WeeklyPage'

let d: KotobaDB

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
})

afterEach(() => {
  localStorage.clear()
})

const at = (m: number, day: number, h = 10) => new Date(2026, m - 1, day, h).getTime()

async function answer(noteId: string, reviewedAt: number, over: Partial<ReviewLog> = {}) {
  const card = (await d.cards.where('noteId').equals(noteId).first())!
  await d.reviewLogs.add({
    id: newId(),
    cardId: card.id,
    rating: 3,
    reviewedAt,
    durationMs: 30_000,
    mode: 'srs',
    fsrsLog: {} as ReviewLog['fsrsLog'],
    deckId: 'a',
    ...over,
  })
}

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/bao-cao-tuan" element={<WeeklyPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Báo cáo tuần', () => {
  it('tóm tắt một tuần và so với tuần trước', async () => {
    const a = await addNote(d, 'a', { front: '食べる', back: 'たべる · ăn' })
    const b = await addNote(d, 'a', { front: '飲む', back: 'のむ · uống' })
    await answer(a.id, at(12, 21), { newNote: true, rating: 1 })
    await answer(a.id, at(12, 21, 11), { rating: 1 })
    await answer(b.id, at(12, 23), { newNote: true })
    await answer(a.id, at(12, 15))
    renderPage('/bao-cao-tuan?tuan=2026-12-21')
    expect(await screen.findByText('2/7 ngày học · 2 từ mới · 3 lượt ôn · nhớ đúng 33%')).toBeInTheDocument()
    expect(screen.getByText(/21\/12 – 27\/12\/2026/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Từ mới đã học (2)' })).toBeInTheDocument()
    expect(screen.getByText('quên 2 lần')).toBeInTheDocument()
    expect(screen.getByText('▲ 1 ngày so với tuần trước')).toBeInTheDocument()
  })

  it('một tuần không học', async () => {
    renderPage('/bao-cao-tuan?tuan=2026-11-02')
    expect(await screen.findByText('Tuần này chưa có lượt học nào.')).toBeInTheDocument()
  })
})
