import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { setAiFetch } from '../../ai/client'
import { setAccount } from '../../account/account'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import type { Note } from '../../db/types'
import { newId } from '../../lib/ids'
import PracticePage from './PracticePage'

let d: KotobaDB
let bodies: { sentence: string; targets: { index: number; front: string; back: string }[] }[]

const FEEDBACK = {
  status: 'can_sua',
  correctedJa: 'コーヒーをください。',
  notesVi: ['Dùng 「を」 cho thứ mình gọi.'],
  targets: [{ index: 1, used: true }],
}

function aiReply(content: object) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }] }), {
    status: 200,
  })
}

/** The fake network: records each request's user message and answers with `respond`. */
function network(respond: () => Response | Promise<Response>) {
  bodies = []
  setAiFetch(async (_u, init) => {
    bodies.push(JSON.parse(JSON.parse(init!.body as string).messages[1].content))
    return respond()
  })
}

function renderAt(path = '/luyen') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PracticePage />
    </MemoryRouter>,
  )
}

const box = () => screen.getByLabelText('Câu của bạn')

/** Opens the Đặt câu tab (the page opens on Nhập vai unless ?words= is given) and returns its box. */
async function sentenceBox() {
  await userEvent.click(await screen.findByRole('radio', { name: 'Đặt câu' }))
  return box()
}
const send = () => screen.getByRole('button', { name: 'Nhận góp ý' })

beforeEach(async () => {
  localStorage.clear()
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
})
afterEach(() => setAiFetch())

async function withKey(): Promise<Note> {
  setAccount({ token: 't'.repeat(24), legacy: false })
  return addNote(d, 'x', { front: 'コーヒー', back: 'cà phê' })
}

describe('Luyện giao tiếp › Đặt câu', () => {
  it('without a key offers to set one up and sends nothing', async () => {
    network(() => aiReply(FEEDBACK))
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Chưa thiết lập trợ lý AI' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Thiết lập AI' })).toHaveAttribute('href', '/settings')
    expect(bodies).toHaveLength(0)
  })

  it('sends the sentence with the target word once, then shows the verdict, the fix, the notes and the word used', async () => {
    const note = await withKey()
    network(() => aiReply(FEEDBACK))
    renderAt(`/luyen?words=${note.id}`)
    const chips = await screen.findByRole('list', { name: 'Từ mục tiêu (tùy chọn)' })
    expect(within(chips).getByText('コーヒー')).toBeInTheDocument()
    expect(screen.getByText('Gửi tới DeepInfra: câu của bạn và 1 thẻ (hai mặt).', { exact: false })).toBeInTheDocument()

    await userEvent.type(box(), 'コーヒーがください。')
    expect(bodies).toHaveLength(0) // typing sends nothing
    await userEvent.click(send())

    const result = await screen.findByRole('region', { name: 'Góp ý' })
    expect(bodies).toEqual([{ sentence: 'コーヒーがください。', targets: [{ index: 1, front: 'コーヒー', back: 'cà phê' }] }])
    expect(within(result).getByText('Nên sửa')).toBeInTheDocument()
    expect(within(result).getByText('コーヒーをください。')).toBeInTheDocument()
    expect(within(result).getByText('Dùng 「を」 cho thứ mình gọi.')).toBeInTheDocument()
    expect(within(result).getByRole('list', { name: 'Từ mục tiêu' })).toHaveTextContent('コーヒー đã dùng')

    await userEvent.click(within(result).getByRole('button', { name: 'Sửa và thử lại' }))
    expect(screen.queryByRole('region', { name: 'Góp ý' })).not.toBeInTheDocument()
    expect(box()).toHaveValue('コーヒーがください。')
    expect(box()).toHaveFocus()
  })

  it('Đặt vào tình huống: a situation per word; the sentence is judged in it with that word only; other ways show; then the next one', async () => {
    const note = await withKey()
    const tea = await addNote(d, 'x', { front: 'お茶', back: 'trà' })
    let n = 0
    network(() => {
      n++
      if (n === 1) {
        return aiReply({
          items: [
            { index: 1, situationVi: 'Ở quán cà phê, nhân viên hỏi bạn dùng gì.', partnerJa: 'ご注文はお決まりですか？', partnerVi: 'Quý khách chọn món chưa ạ?', tipVi: 'Gọi món: 「〜をください」.' },
            { index: 2, situationVi: 'Đồng nghiệp hỏi bạn muốn uống gì.', partnerJa: null, partnerVi: null, tipVi: 'Chọn: 「〜にします」.' },
            { index: 7, situationVi: 'không có từ này', partnerJa: null, partnerVi: null, tipVi: '' },
          ],
        })
      }
      return aiReply({ ...FEEDBACK, altJa: ['コーヒーをお願いします。'] })
    })
    renderAt(`/luyen?words=${note.id},${tea.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Đặt vào tình huống' }))
    const situation = await screen.findByRole('region', { name: 'Tình huống' })
    expect(bodies[0]).toMatchObject({ words: [{ index: 1, front: 'コーヒー' }, { index: 2, front: 'お茶' }], level: 'N3' })
    expect(within(situation).getByText(/Tình huống 1\/2/)).toBeInTheDocument()
    expect(within(situation).getByText('ご注文はお決まりですか？')).toHaveAttribute('lang', 'ja')
    expect(within(situation).getByText('Gọi món: 「〜をください」.')).not.toBeVisible()

    await userEvent.type(screen.getByLabelText('Bạn sẽ nói'), 'コーヒーがください。')
    await userEvent.click(send())
    const result = await screen.findByRole('region', { name: 'Góp ý' })
    expect(bodies[1]).toEqual({
      sentence: 'コーヒーがください。',
      targets: [{ index: 1, front: 'コーヒー', back: 'cà phê' }],
      situation: { situationVi: 'Ở quán cà phê, nhân viên hỏi bạn dùng gì.', partnerJa: 'ご注文はお決まりですか？' },
    })
    expect(within(within(result).getByRole('list', { name: 'Cách nói khác' })).getByText('コーヒーをお願いします。')).toBeInTheDocument()

    await userEvent.click(within(result).getByRole('button', { name: 'Tình huống tiếp' }))
    expect(within(screen.getByRole('region', { name: 'Tình huống' })).getByText(/Tình huống 2\/2/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Góp ý' })).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Bạn sẽ nói'), 'お茶にします。')
    await userEvent.click(send())
    await screen.findByRole('region', { name: 'Góp ý' })
    expect(bodies[2]).toMatchObject({ targets: [{ index: 1, front: 'お茶' }], situation: { partnerJa: null } })

    await userEvent.click(screen.getByRole('button', { name: 'Thôi, đặt câu tự do' }))
    expect(screen.queryByRole('region', { name: 'Tình huống' })).not.toBeInTheDocument()
    expect(box()).toBeInTheDocument()
  })

  it('a removed target word is not sent', async () => {
    const note = await withKey()
    network(() => aiReply({ ...FEEDBACK, targets: [] }))
    renderAt(`/luyen?words=${note.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Bỏ từ コーヒー' }))
    await userEvent.type(box(), '猫です。')
    await userEvent.click(send())
    await screen.findByRole('region', { name: 'Góp ý' })
    expect(bodies[0].targets).toEqual([])
  })

  it('Enter makes a new line; Ctrl+Enter sends', async () => {
    await withKey()
    network(() => aiReply({ ...FEEDBACK, targets: [] }))
    renderAt()
    await userEvent.type(await sentenceBox(), 'あ{Enter}い')
    expect(bodies).toHaveLength(0)
    expect(box()).toHaveValue('あ\nい')
    fireEvent.keyDown(box(), { key: 'Enter', ctrlKey: true })
    await screen.findByRole('region', { name: 'Góp ý' })
    expect(bodies).toHaveLength(1)
  })

  it('Dừng drops the reply that arrives afterwards and keeps the sentence', async () => {
    await withKey()
    let release!: () => void
    network(() => new Promise<Response>((r) => (release = () => r(aiReply({ ...FEEDBACK, targets: [] })))))
    renderAt()
    await userEvent.type(await sentenceBox(), '猫です。')
    await userEvent.click(send())
    await userEvent.click(await screen.findByRole('button', { name: 'Dừng' }))
    await waitFor(() => expect(release).toBeTypeOf('function'))
    release()
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('region', { name: 'Góp ý' })).not.toBeInTheDocument()
    expect(box()).toHaveValue('猫です。')
    expect(send()).toBeEnabled()
  })

  it('a refused request says why, keeps the sentence, and can be sent again', async () => {
    await withKey()
    network(() => new Response('{}', { status: 429, headers: { 'Retry-After': '20' } }))
    renderAt()
    await userEvent.type(await sentenceBox(), '猫です。')
    await userEvent.click(send())
    expect(await screen.findByRole('alert')).toHaveTextContent('Đang gửi quá nhanh. Thử lại sau 20 giây.')
    expect(box()).toHaveValue('猫です。')
    expect(send()).toBeEnabled()
  })

  it('offline: the sentence stays editable, sending is off until the connection is back', async () => {
    await withKey()
    network(() => aiReply({ ...FEEDBACK, targets: [] }))
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      renderAt()
      await userEvent.type(await sentenceBox(), '猫です。')
      expect(screen.getByText('Mất kết nối. Bạn vẫn có thể sửa câu đang gõ.')).toBeInTheDocument()
      expect(send()).toBeDisabled()
      onLine.mockReturnValue(true)
      act(() => window.dispatchEvent(new Event('online')))
      expect(send()).toBeEnabled()
    } finally {
      onLine.mockRestore()
    }
  })

  it('a sentence over 300 characters cannot be sent', async () => {
    await withKey()
    network(() => aiReply(FEEDBACK))
    renderAt()
    fireEvent.change(await sentenceBox(), { target: { value: 'あ'.repeat(301) } })
    expect(screen.getByText('301/300 ký tự · quá dài')).toBeInTheDocument()
    expect(send()).toBeDisabled()
  })
})
