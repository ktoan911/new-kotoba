import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { agent } from '../../ai/agent/store'
import { setAiFetch } from '../../ai/client'
import { clearAiConfig, saveAiConfig } from '../../ai/config'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { createDeck } from '../../db/decks'
import { newId } from '../../lib/ids'
import NavBar from '../layout/NavBar'
import AssistantPage from './AssistantPage'

let d: KotobaDB
let sent: { messages: { role: string; content: string }[] }[]

function script(...replies: ({ content?: string; calls?: [string, object][] })[]) {
  sent = []
  let n = 0
  setAiFetch(async (_u, init) => {
    sent.push(JSON.parse(init!.body as string))
    const r = replies[n++] ?? { content: 'Xong.' }
    const tool_calls = r.calls?.map(([name, args], i) => ({ id: `c${n}-${i}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }))
    return new Response(JSON.stringify({ choices: [{ message: { content: r.content ?? null, tool_calls }, finish_reason: 'stop' }] }), { status: 200 })
  })
}

function Where() {
  return <p>Trang {useLocation().pathname}</p>
}

function renderAt(path = '/tro-ly') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <NavBar dueCount={0} />
      <Routes>
        <Route path="/tro-ly" element={<AssistantPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

const box = () => screen.getByLabelText('Nhắn cho trợ lý')

beforeEach(() => {
  localStorage.clear()
  agent.reset()
  d = createDb(`t-${newId()}`)
  setDb(d)
  saveAiConfig({ providerId: 'groq', modelId: 'qwen/qwen3.8-27b', apiKey: 'gsk_t' })
})
afterEach(() => {
  setAiFetch()
  agent.reset()
})

describe('Trợ lý', () => {
  it('the fifth tab shows only with an AI key; without one the page offers setup', async () => {
    renderAt()
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Học', 'Kho từ', 'Thống kê', 'Trợ lý', 'Cài đặt'])
    clearAiConfig()
    await waitFor(() => expect(within(nav).queryByRole('link', { name: /Trợ lý/ })).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Chưa thiết lập trợ lý AI' })).toBeInTheDocument()
  })

  it('does the work asked for and shows what was done with the answer', async () => {
    const deck = await createDeck(d, { name: 'N5' })
    script({ calls: [['add_cards', { deckId: deck.id, cards: [{ front: '猫', back: 'ねこ · con mèo' }] }]] }, { content: 'Đã thêm 猫.' })
    renderAt()
    await userEvent.type(box(), 'thêm 猫 vào N5')
    expect(sent).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    const chat = await screen.findByRole('list', { name: 'Cuộc trò chuyện' })
    expect(await within(chat).findByText('Đã thêm 猫.')).toBeInTheDocument()
    expect(within(chat).getByRole('list', { name: 'Đã làm' })).toHaveTextContent('Thêm 1 thẻ vào N5: 猫')
    expect(await d.notes.count()).toBe(1)
    expect(box()).toHaveValue('')
  })

  it('a deletion waits for Xác nhận', async () => {
    const deck = await createDeck(d, { name: 'Bài 3' })
    script({ calls: [['deck_action', { action: 'delete', deckId: deck.id }]] }, { content: 'Đã xóa.' })
    renderAt()
    await userEvent.type(box(), 'xóa tập Bài 3')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    const card = await screen.findByRole('listitem', { name: 'Cần xác nhận' })
    expect(card).toHaveTextContent('Xóa tập "Bài 3" và 0 thẻ trong đó')
    expect(await d.decks.count()).toBe(1)
    await userEvent.click(within(card).getByRole('button', { name: 'Xác nhận' }))
    expect(await screen.findByText('Đã xóa.')).toBeInTheDocument()
    expect(within(card).getByText('Đã xác nhận.')).toBeInTheDocument()
    expect(await d.decks.count()).toBe(0)
  })

  it('writing something else instead cancels the confirmation', async () => {
    const deck = await createDeck(d, { name: 'Bài 3' })
    script({ calls: [['deck_action', { action: 'delete', deckId: deck.id }]] }, { content: 'Chào bạn.' })
    renderAt()
    await userEvent.type(box(), 'xóa tập Bài 3')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await screen.findByRole('listitem', { name: 'Cần xác nhận' })
    await userEvent.type(box(), 'thôi, chào')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByText('Chào bạn.')).toBeInTheDocument()
    expect(screen.getByText('Đã hủy.')).toBeInTheDocument()
    expect(await d.decks.count()).toBe(1)
  })

  it('open_screen goes to the screen; the chat is still there on coming back', async () => {
    script({ calls: [['open_screen', { screen: 'stats' }]] }, { content: 'Đây là Thống kê.' })
    const { unmount } = renderAt()
    await userEvent.click(screen.getByRole('button', { name: 'Mình nên ôn thế nào trong 10 phút?' }))
    expect(await screen.findByText('Trang /stats')).toBeInTheDocument()
    unmount()
    renderAt()
    expect(screen.getByText('Đây là Thống kê.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mở lại màn này' })).toHaveAttribute('href', '/stats')
  })

  it('?q= from Thống kê fills the box without sending; a failed call shows why', async () => {
    setAiFetch(async () => new Response('{}', { status: 401 }))
    renderAt('/tro-ly?q=K%E1%BA%BF%20ho%E1%BA%A1ch%20%C3%B4n')
    expect(box()).toHaveValue('Kế hoạch ôn')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Khóa API không đúng')
  })

  it('Cuộc mới clears the chat', async () => {
    script({ content: 'Chào!' })
    renderAt()
    await userEvent.type(box(), 'chào')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await screen.findByText('Chào!')
    await userEvent.click(screen.getByRole('button', { name: 'Cuộc mới' }))
    expect(screen.queryByText('Chào!')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Gợi ý' })).toBeInTheDocument()
  })

  it('a reply that opens a screen after the learner left does not move them when they come back', async () => {
    script({ calls: [['open_screen', { screen: 'stats' }]] }, { content: 'Mở Thống kê.' })
    // Sent with no Trợ lý page on screen (the learner switched tabs while it ran).
    await agent.send('mở thống kê')
    renderAt()
    expect(screen.getByText('Mở Thống kê.')).toBeInTheDocument()
    expect(screen.queryByText('Trang /stats')).not.toBeInTheDocument()
  })
})
