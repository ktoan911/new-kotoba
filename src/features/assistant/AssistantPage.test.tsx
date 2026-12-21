import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { agent } from '../../ai/agent/store'
import { setAiFetch } from '../../ai/client'
import { clearAccount, setAccount } from '../../account/account'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { createDeck } from '../../db/decks'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import NavBar from '../layout/NavBar'
import AssistantPage from './AssistantPage'

// jsdom has no canvas: a picture becomes a data: URL named after the file, and "broken.png" fails.
vi.mock('./image', async (importOriginal) => {
  const real = await importOriginal<typeof import('./image')>()
  return {
    ...real,
    prepareImage: async (file: File) => {
      if (file.name === 'broken.png') throw new real.ImageError('Không đọc được ảnh này. Hãy dùng ảnh JPG, PNG hoặc WebP.')
      return `data:image/jpeg;base64,${btoa(file.name)}`
    },
  }
})

let d: KotobaDB
let sent: { messages: { role: string; content: unknown }[] }[]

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
  setAccount({ token: 't'.repeat(24), legacy: false })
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
    clearAccount()
    await waitFor(() => expect(within(nav).queryByRole('link', { name: /Trợ lý/ })).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Chưa thiết lập trợ lý AI' })).toBeInTheDocument()
  })

  it('attaches pictures (chosen or pasted), shows them, and sends them with the message', async () => {
    script({ content: 'Biển này là **駅** (えき).' })
    renderAt()
    const file = (name: string) => new File(['x'], name, { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Chọn ảnh'), { target: { files: [file('bien.png')] } })
    const tray = await screen.findByRole('list', { name: 'Ảnh đính kèm' })
    expect(within(tray).getByRole('img', { name: 'Ảnh đính kèm 1' })).toHaveAttribute('src', `data:image/jpeg;base64,${btoa('bien.png')}`)

    // Pasting a picture into the box adds it too.
    fireEvent.paste(box(), { clipboardData: { files: [file('menu.png')], getData: () => '' } })
    expect(await within(tray).findByRole('img', { name: 'Ảnh đính kèm 2' })).toBeInTheDocument()
    await userEvent.click(within(tray).getByRole('button', { name: 'Bỏ ảnh 2' }))
    expect(within(tray).queryByRole('img', { name: 'Ảnh đính kèm 2' })).not.toBeInTheDocument()

    // Pictures alone are enough to send.
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    const chat = await screen.findByRole('list', { name: 'Cuộc trò chuyện' })
    expect(within(chat).getByRole('img', { name: 'Ảnh đã gửi 1' })).toBeInTheDocument()
    expect(await within(chat).findByText('駅')).toBeInTheDocument()
    expect(sent[0].messages.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'Hãy xem ảnh này.' },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${btoa('bien.png')}` } },
      ],
    })
    expect(screen.queryByRole('list', { name: 'Ảnh đính kèm' })).not.toBeInTheDocument()
  })

  it('says why a picture was not added, and takes at most three per message', async () => {
    renderAt()
    const file = (name: string) => new File(['x'], name, { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Chọn ảnh'), { target: { files: [file('broken.png')] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Không đọc được ảnh này.')

    fireEvent.change(screen.getByLabelText('Chọn ảnh'), { target: { files: ['1.png', '2.png', '3.png', '4.png'].map(file) } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Mỗi tin nhắn gửi được tối đa 3 ảnh.')
    const tray = screen.getByRole('list', { name: 'Ảnh đính kèm' })
    await waitFor(() => expect(within(tray).getAllByRole('img')).toHaveLength(3))
    expect(screen.getByRole('button', { name: 'Đính kèm ảnh' })).toBeDisabled()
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
    expect(await screen.findByRole('alert')).toHaveTextContent('Phiên đăng nhập đã hết. Hãy đăng nhập lại.')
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

  it('?the= attaches the card from Học: the model gets it before the question, the chat shows "Về thẻ"', async () => {
    const deck = await createDeck(d, { name: 'N2' })
    const note = await addNote(d, deck.id, { front: '演技', back: 'えんぎ\ndiễn xuất' })
    script({ content: '演技 là diễn xuất.' })
    renderAt(`/tro-ly?the=${note.id}`)
    const about = await screen.findByRole('group', { name: 'Thẻ đang hỏi' })
    expect(within(about).getByText('演技')).toBeInTheDocument()
    await userEvent.click(within(about).getByRole('button', { name: 'Giải thích từ này' }))
    await screen.findByText('演技 là diễn xuất.')
    const user = sent[0].messages.filter((m) => m.role === 'user').at(-1)!.content as string
    expect(user).toContain(`id: ${note.id}`)
    expect(user).toContain('tập: N2')
    expect(user).toContain('mặt trước: 演技')
    expect(user).toContain('mặt sau: えんぎ\ndiễn xuất')
    expect(user.endsWith('Giải thích từ này')).toBe(true)
    const chat = screen.getByRole('list', { name: 'Cuộc trò chuyện' })
    expect(within(chat).getByText('Giải thích từ này')).toBeInTheDocument()
    expect(within(chat).getByText(/Về thẻ:/)).toBeInTheDocument()
    expect(within(chat).queryByText(/mặt trước/)).not.toBeInTheDocument()
    // Sent once: the next message goes without the card, and Bỏ removes it before sending.
    expect(screen.queryByRole('group', { name: 'Thẻ đang hỏi' })).not.toBeInTheDocument()
  })

  it('Bỏ thẻ đang hỏi sends the next message without the card', async () => {
    const deck = await createDeck(d, { name: 'N2' })
    const note = await addNote(d, deck.id, { front: '演技', back: 'えんぎ' })
    script({ content: 'Ok.' })
    renderAt(`/tro-ly?the=${note.id}`)
    const about = await screen.findByRole('group', { name: 'Thẻ đang hỏi' })
    await userEvent.click(within(about).getByRole('button', { name: 'Bỏ thẻ đang hỏi' }))
    await userEvent.type(box(), 'chào')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await screen.findByText('Ok.')
    expect(sent[0].messages.filter((m) => m.role === 'user').at(-1)!.content).toBe('chào')
  })
})
