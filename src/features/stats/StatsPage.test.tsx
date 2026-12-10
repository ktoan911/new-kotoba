import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import type { ReviewLog } from '../../db/types'
import { newId } from '../../lib/ids'
import { dayStart } from '../../lib/srs/day'
import StatsPage from './StatsPage'

let d: KotobaDB

const HOUR = 3_600_000
const DAY = 24 * HOUR

beforeEach(() => {
  d = createDb(`t-${newId()}`)
  setDb(d)
})

function log(cardId: string, reviewedAt: number): ReviewLog {
  return {
    id: newId(),
    cardId,
    rating: 3,
    reviewedAt,
    durationMs: 5000,
    mode: 'srs',
    deckId: 'x',
    fsrsLog: {
      rating: 3,
      state: 2,
      due: reviewedAt,
      stability: 3,
      difficulty: 5,
      scheduled_days: 3,
      learning_steps: 0,
      review: reviewedAt,
    },
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <StatsPage />
    </MemoryRouter>,
  )
}

/** The value shown in the number tile with this label. */
async function tile(label: string): Promise<HTMLElement> {
  const term = await screen.findByText(label, { selector: 'dt' })
  return term.parentElement as HTMLElement
}

describe('StatsPage', () => {
  it('three days in a row that met the daily goal show a current streak of 3', async () => {
    await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
    const note = await addNote(d, 'x', { word: '水', reading: 'みず', meaning: 'nước', tags: [], examples: [] })
    const card = (await d.cards.where('noteId').equals(note.id).first())!
    // The default goal is 5 reviews; yesterday and the two days before each got 5 (today none yet).
    const today = dayStart(Date.now(), 4)
    const logs: ReviewLog[] = []
    for (let k = 1; k <= 3; k++) for (let i = 0; i < 5; i++) logs.push(log(card.id, today - k * DAY + 8 * HOUR + i))
    await d.reviewLogs.bulkAdd(logs)

    renderPage()
    expect(await tile('Chuỗi hiện tại')).toHaveTextContent('3 ngày')
    expect(await tile('Chuỗi dài nhất')).toHaveTextContent('3 ngày')
    expect(await tile('Tổng số từ')).toHaveTextContent('1')
    expect(await tile('Tỉ lệ nhớ 30 ngày')).toHaveTextContent('100%')
    expect(await tile('Tỉ lệ nhớ 30 ngày')).toHaveTextContent('mục tiêu 90%')
    // The six tiles of TK §9 / §6.5, and no others.
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Chuỗi hiện tại',
      'Chuỗi dài nhất',
      'Tỉ lệ nhớ 30 ngày',
      'Học hôm nay',
      'Tổng số từ',
      'Đã thuộc',
    ])

    const heat = screen.getByRole('img', { name: /^Lịch học 365 ngày/ })
    expect(heat).toHaveAccessibleName(expect.stringContaining('3 ngày có học, tổng 15 lượt'))
    expect(screen.getByRole('img', { name: /^Dự báo thẻ cần ôn 30 ngày tới/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Phân bố trạng thái/ })).toHaveAccessibleName(
      expect.stringContaining('Mới 1'),
    )
    expect(screen.getByRole('img', { name: /^Từ mới mỗi tuần/ })).toBeInTheDocument()
  })

  it('lists the most forgotten words with a link to their edit form', async () => {
    await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
    const note = await addNote(d, 'x', { word: '猫', reading: 'ねこ', meaning: 'con mèo', tags: [], examples: [] })
    await d.cards
      .where('noteId')
      .equals(note.id)
      .modify((c) => {
        c.fsrs.state = 2
        c.fsrs.lapses = 4
      })

    renderPage()
    const list = await screen.findByRole('list', { name: '20 từ hay quên nhất' })
    const link = within(list).getByRole('link', { name: /猫/ })
    expect(link).toHaveAttribute('href', `/notes/${note.id}`)
    expect(within(list).getByText('8 lần quên')).toBeInTheDocument()
  })

  it('an empty database shows how to get the first numbers', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Chưa có số liệu' })).toBeInTheDocument()
    expect(screen.getByText(/Học thẻ đầu tiên/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nhập từ' })).toHaveAttribute('href', '/import')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
