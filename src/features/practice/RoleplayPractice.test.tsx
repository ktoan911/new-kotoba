import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { setAiFetch } from '../../ai/client'
import { saveAiConfig } from '../../ai/config'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { dayStart } from '../../lib/srs/day'
import { newId } from '../../lib/ids'
import PracticePage from './PracticePage'

let d: KotobaDB
let sent: Record<string, unknown>[]

const OPENING = { checkVi: '', feedbackStatus: 'none', feedbackCorrectedJa: null, feedbackNoteVi: null, replyJa: 'いらっしゃいませ。', meaningVi: 'Xin mời vào.' }
const TURN = {
  checkVi: 'Sai trợ từ.',
  feedbackStatus: 'can_sua',
  feedbackCorrectedJa: 'コーヒーをください。',
  feedbackNoteVi: 'Dùng 「を」 trước 「ください」.',
  replyJa: '温かいのでいいですか？',
  meaningVi: 'Loại nóng được không?',
}

/** Answers the opening (no sentence) and every turn; records each request's user message. */
function network(turn: object = TURN) {
  sent = []
  setAiFetch(async (_u, init) => {
    const user = JSON.parse(JSON.parse(init!.body as string).messages[1].content)
    sent.push(user)
    const content = 'sentence' in user ? turn : OPENING
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }] }), { status: 200 })
  })
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/luyen']}>
      <PracticePage />
    </MemoryRouter>,
  )
}

/** A word learnt today, so "Dùng từ đang học" offers it. */
async function learntToday(front: string, back: string) {
  const note = await addNote(d, 'x', { front, back })
  const card = (await d.cards.where('noteId').equals(note.id).first())!
  await d.reviewLogs.add({
    id: newId(), cardId: card.id, rating: 3, reviewedAt: Math.max(dayStart(Date.now(), 4), Date.now() - 60_000), durationMs: 1000,
    mode: 'srs', deckId: 'x', newNote: true,
    fsrsLog: { rating: 3, state: 0, due: 0, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: 0 },
  })
  return note
}

const box = () => screen.getByRole('textbox', { name: /^Câu tiếng Nhật của bạn/ })

async function startCafe() {
  renderPage()
  await userEvent.click(await screen.findByRole('button', { name: 'Bắt đầu' }))
  await screen.findByRole('list', { name: 'Hội thoại' })
}

async function say(text: string) {
  await userEvent.type(box(), text)
  await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
}

beforeEach(async () => {
  localStorage.clear()
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
  saveAiConfig({ providerId: 'groq', modelId: 'qwen/qwen3.8-27b', apiKey: 'gsk_t' })
})
afterEach(() => setAiFetch())

describe('Luyện giao tiếp › Nhập vai', () => {
  it('opens on Nhập vai; Bắt đầu sends the situation, level and today’s words, then shows the character’s opening', async () => {
    await learntToday('温かい', 'あたたかい · ấm')
    network()
    renderPage()
    expect(await screen.findByRole('radio', { name: 'Nhập vai' })).toBeChecked()
    expect(await within(await screen.findByRole('list', { name: 'Từ đang học' })).findByText('温かい')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Trung cấp' }))
    expect(sent).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }))

    const chat = await screen.findByRole('list', { name: 'Hội thoại' })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      scenario: { title: 'Ở quán cà phê' },
      level: 'trung_cap',
      words: [{ index: 1, front: '温かい', back: 'あたたかい · ấm' }],
      history: [],
    })
    expect(sent[0]).not.toHaveProperty('sentence')
    expect(within(chat).getByText('Nhân viên')).toBeInTheDocument()
    expect(within(chat).getByText('いらっしゃいませ。')).toHaveAttribute('lang', 'ja')
    expect(within(chat).getByText('Xin mời vào.')).not.toBeVisible() // under "Xem nghĩa"
  })

  it('a turn shows the learner’s sentence with its feedback and the words used, then the reply; history goes with the next turn', async () => {
    await learntToday('温かい', 'あたたかい · ấm')
    network()
    await startCafe()
    await say('温かいコーヒーがください。')

    const chat = screen.getByRole('list', { name: 'Hội thoại' })
    await within(chat).findByText('温かいのでいいですか？')
    expect(sent[1]).toMatchObject({ opening: 'いらっしゃいませ。', history: [], sentence: '温かいコーヒーがください。' })
    expect(within(chat).getByText('Nên sửa')).toBeInTheDocument()
    expect(within(chat).getByText('コーヒーをください。')).toBeVisible() // "Nên sửa" opens the feedback
    expect(within(within(chat).getByRole('list', { name: 'Từ đã dùng' })).getByText('温かい')).toBeInTheDocument()
    expect(box()).toHaveValue('')
    expect(screen.getByText(/2\/8/)).toBeInTheDocument()

    await say('はい。')
    await waitFor(() => expect(sent).toHaveLength(3))
    expect(sent[2]).toMatchObject({ history: [{ learner: '温かいコーヒーがください。', reply: '温かいのでいいですか？' }], sentence: 'はい。' })
    expect(sent[2]).not.toHaveProperty('opening')
  })

  it('after 8 sentences the session ends with a summary built on the device', async () => {
    await learntToday('温かい', 'あたたかい · ấm')
    await learntToday('砂糖', 'さとう · đường')
    network()
    await startCafe()
    for (let i = 0; i < 8; i++) {
      await say(i === 0 ? '温かいのがいいです。' : `はい${i}。`)
      await waitFor(() => expect(sent).toHaveLength(i + 2))
    }
    const summary = await screen.findByRole('region', { name: 'Tổng kết' })
    expect(sent).toHaveLength(9) // no extra request for the summary
    expect(summary).toHaveTextContent('Bạn đã nói 8 câu.')
    const used = within(summary).getByRole('list', { name: 'Từ đang học trong buổi này' })
    expect(used).toHaveTextContent('温かい đã dùng')
    expect(used).toHaveTextContent('砂糖 chưa dùng')
    expect(within(summary).getAllByText('コーヒーをください。')).toHaveLength(3) // at most 3 points
    expect(screen.queryByRole('textbox', { name: /^Câu tiếng Nhật của bạn/ })).not.toBeInTheDocument()

    await userEvent.click(within(summary).getByRole('button', { name: 'Đổi tình huống' }))
    expect(screen.getByRole('button', { name: 'Bắt đầu' })).toBeInTheDocument()
  })

  it('Kết thúc before any sentence goes back to the setup; after one it shows the summary', async () => {
    network({ ...TURN, feedbackStatus: 'dung', feedbackCorrectedJa: null, feedbackNoteVi: null })
    await startCafe()
    await userEvent.click(screen.getByRole('button', { name: 'Kết thúc' }))
    expect(screen.getByRole('button', { name: 'Bắt đầu' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }))
    await screen.findByRole('list', { name: 'Hội thoại' })
    await say('コーヒーをください。')
    await screen.findByText('温かいのでいいですか？')
    await userEvent.click(screen.getByRole('button', { name: 'Kết thúc' }))
    const summary = screen.getByRole('region', { name: 'Tổng kết' })
    expect(summary).toHaveTextContent('Bạn đã nói 1 câu.')
    expect(summary).toHaveTextContent('Không có lỗi nào cần sửa.')
  })

  it('a custom situation is sent as typed; an empty one asks for it', async () => {
    network()
    renderPage()
    await userEvent.click(await screen.findByRole('radio', { name: 'Tự nhập tình huống' }))
    await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy ghi tình huống')
    expect(sent).toHaveLength(0)
    await userEvent.type(screen.getByRole('textbox', { name: 'Tình huống tự nhập' }), 'phỏng vấn xin việc làm thêm')
    await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }))
    await screen.findByRole('list', { name: 'Hội thoại' })
    expect(sent[0]).toMatchObject({ scenario: { title: 'phỏng vấn xin việc làm thêm', characterRole: 'Người kia' } })
  })

  it('switching to Đặt câu and back keeps the sentence being typed', async () => {
    network()
    await startCafe()
    await userEvent.type(box(), 'まだ途中')
    await userEvent.click(screen.getByRole('radio', { name: 'Đặt câu' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Nhập vai' }))
    expect(box()).toHaveValue('まだ途中')
  })
})
