import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { saveSettings } from '../../db/settings'
import type { Note, ReviewLog } from '../../db/types'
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

function log(cardId: string, reviewedAt: number, rating: ReviewLog['rating'] = 3): ReviewLog {
  return {
    id: newId(),
    cardId,
    rating,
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
    const note = await addNote(d, 'x', { front: '水', back: 'nước' })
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
    const note = await addNote(d, 'x', { front: '猫', back: 'con mèo' })
    await d.cards
      .where('noteId')
      .equals(note.id)
      .modify((c) => {
        c.fsrs.state = 2
        c.fsrs.lapses = 4
      })

    renderPage()
    const list = await screen.findByRole('list', { name: 'Số lần quên tích lũy', hidden: true })
    expect(screen.getByRole('heading', { level: 2, name: 'Số lần quên tích lũy' })).toBeInTheDocument()
    expect(list.closest('details')).not.toHaveAttribute('open')
    const link = within(list).getByRole('link', { name: /猫/ })
    expect(link).toHaveAttribute('href', `/notes/${note.id}`)
    expect(within(list).getByText('4 lần quên')).toBeInTheDocument()
  })

  it('the streak tile tells how many answers today still needs, then that the goal is met', async () => {
    await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
    const note = await addNote(d, 'x', { front: '水', back: 'nước' })
    const card = (await d.cards.where('noteId').equals(note.id).first())!
    await saveSettings(d, { minDailyGoal: 10 })
    const t = Math.max(dayStart(Date.now(), 4), Date.now() - 60_000)
    await d.reviewLogs.bulkAdd([log(card.id, t), log(card.id, t), log(card.id, t)])

    renderPage()
    expect(await tile('Chuỗi hiện tại')).toHaveTextContent('Hôm nay 3/10 lượt · Còn 7 lượt')
    await d.reviewLogs.bulkAdd(Array.from({ length: 7 }, () => log(card.id, t)))
    await waitFor(async () => expect(await tile('Chuỗi hiện tại')).toHaveTextContent('Đã đạt mục tiêu hôm nay'))
  })

  it('Từ cần ôn lists words answered Chưa thuộc, five at first, with the reason and a star', async () => {
    await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
    const t = Math.max(dayStart(Date.now(), 4), Date.now() - 60_000)
    const notes: Note[] = []
    for (let i = 0; i < 7; i++) {
      const note = await addNote(d, 'x', { front: `語${i}`, back: `từ ${i}` })
      const card = (await d.cards.where('noteId').equals(note.id).first())!
      await d.cards.update(card.id, { fsrs: { ...card.fsrs, state: 2 } })
      // word 0 is forgotten on two study days, the others once
      await d.reviewLogs.bulkAdd([log(card.id, t, 1), log(card.id, t, 3), ...(i === 0 ? [log(card.id, t - DAY, 1)] : [])])
      notes.push(note)
    }

    renderPage()
    const section = (await screen.findByRole('heading', { name: 'Từ cần ôn' })).closest('section')!
    const list = within(section).getByRole('list', { name: 'Từ cần ôn' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(5)
    const first = within(list).getAllByRole('listitem')[0]
    expect(within(first).getByRole('link', { name: /語0/ })).toHaveAttribute('href', `/notes/${notes[0].id}`)
    expect(first).toHaveTextContent('Chưa thuộc 2/3 lượt · 2 ngày')

    await userEvent.click(within(section).getByRole('button', { name: 'Xem thêm' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(7)

    const star = within(first).getByRole('button', { name: 'Gắn sao 語0' })
    expect(star).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(star)
    await waitFor(async () => expect((await d.notes.get(notes[0].id))?.starredAt).toBeTypeOf('number'))
    await waitFor(() => expect(within(first).getByRole('button', { name: 'Gắn sao 語0' })).toHaveAttribute('aria-pressed', 'true'))
  })

  it('a word leaves Từ cần ôn when its Chưa thuộc answer is undone', async () => {
    await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
    const note = await addNote(d, 'x', { front: '猫', back: 'con mèo' })
    const card = (await d.cards.where('noteId').equals(note.id).first())!
    await d.cards.update(card.id, { fsrs: { ...card.fsrs, state: 1 } })
    const again = log(card.id, Math.max(dayStart(Date.now(), 4), Date.now() - 60_000), 1)
    await d.reviewLogs.add(again)

    renderPage()
    const section = (await screen.findByRole('heading', { name: 'Từ cần ôn' })).closest('section')!
    expect(await within(section).findByText('猫')).toBeInTheDocument()
    await d.reviewLogs.delete(again.id)
    expect(await within(section).findByText('Chưa có lượt Chưa thuộc trong 30 ngày học gần đây.')).toBeInTheDocument()
  })

  it('an empty database shows how to get the first numbers', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Chưa có số liệu' })).toBeInTheDocument()
    expect(screen.getByText(/Học thẻ đầu tiên/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nhập từ' })).toHaveAttribute('href', '/import')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
