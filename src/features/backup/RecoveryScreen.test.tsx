import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { exportBackup } from '../../db/backup'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import RecoveryScreen from './RecoveryScreen'

let d: KotobaDB
let reload: ReturnType<typeof vi.fn>

const word = (w: string) => ({ word: w, reading: w, meaning: `nghĩa ${w}`, tags: [], examples: [] })

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
  await addNote(d, 'a', word('いぬ'))
  reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, hash: '', reload })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function openDetails(user: ReturnType<typeof userEvent.setup>) {
  render(<RecoveryScreen />)
  await user.click(screen.getByText('Vẫn lỗi sau khi tải lại?'))
}

describe('RecoveryScreen', () => {
  it('Mở Cài đặt khởi động lại app ở #/settings', async () => {
    const user = userEvent.setup()
    render(<RecoveryScreen />)
    await user.click(screen.getByRole('button', { name: 'Mở Cài đặt' }))
    expect(window.location.hash).toBe('#/settings')
    expect(reload).toHaveBeenCalled()
  })

  it('khôi phục từ một file sao lưu hợp lệ rồi khởi động lại', async () => {
    const other = createDb(`t-${newId()}`)
    await other.decks.add({ id: 'b', name: 'Bài 2', archived: false, createdAt: 0 })
    await addNote(other, 'b', word('ねこ'))
    await addNote(other, 'b', word('とり'))
    const text = JSON.stringify(await exportBackup(other))
    const user = userEvent.setup()
    await openDetails(user)

    await user.upload(screen.getByLabelText('Khôi phục từ file…'), new File([text], 'b.json', { type: 'application/json' }))
    await user.click(await screen.findByRole('button', { name: 'Thay toàn bộ dữ liệu bằng file này (2 từ)' }))

    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect((await d.notes.toArray()).map((n) => n.word).sort()).toEqual(['とり', 'ねこ'])
  })

  it('file hỏng báo lỗi và không đổi gì', async () => {
    const user = userEvent.setup()
    await openDetails(user)
    const bad = JSON.stringify({ ...(await exportBackup(d)), cards: [{ id: 'x' }] })
    await user.upload(screen.getByLabelText('Khôi phục từ file…'), new File([bad], 'x.json', { type: 'application/json' }))
    expect(await screen.findByRole('status')).toHaveTextContent('File sao lưu thiếu dữ liệu: cards')
    expect(screen.queryByRole('button', { name: /Thay toàn bộ dữ liệu/ })).not.toBeInTheDocument()
    expect(await d.notes.count()).toBe(1)
  })

  it('xóa toàn bộ dữ liệu chỉ sau khi gõ XÓA', async () => {
    const user = userEvent.setup()
    await openDetails(user)
    const wipe = screen.getByRole('button', { name: 'Xóa toàn bộ dữ liệu' })
    expect(wipe).toBeDisabled()
    await user.type(screen.getByLabelText('Gõ XÓA để xóa toàn bộ dữ liệu'), 'XÓA')
    await user.click(wipe)
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(await d.notes.count()).toBe(0)
  })
})
