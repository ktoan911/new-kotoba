import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getAccount, page, setAccount } from '../../account/account'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import { fakeAccountServer } from '../../sync/fakeAccountServer'
import { resetSyncForTest } from '../../sync/sync'
import AccountSection from './AccountSection'

let d: KotobaDB
let server: ReturnType<typeof fakeAccountServer>
let token: string
const reload = vi.fn()
const realReload = page.reload

beforeEach(async () => {
  localStorage.clear()
  server = fakeAccountServer()
  resetSyncForTest(server.fetch)
  reload.mockReset()
  page.reload = reload
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.add({ id: 'x', name: 'N2', archived: false, createdAt: 0 })
  await addNote(d, 'x', { front: '潰す', back: 'つぶす' })
  token = server.create('mật khẩu')
  setAccount({ token, legacy: false })
})

afterEach(() => {
  page.reload = realReload
})

describe('AccountSection', () => {
  it('says who is signed in; Đồng bộ ngay sends this device’s cards and shows the last sync', async () => {
    const user = userEvent.setup()
    render(<AccountSection />)
    expect(screen.getByText('Đã đăng nhập')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Chưa đồng bộ')
    await user.click(screen.getByRole('button', { name: 'Đồng bộ ngay' }))
    expect(await screen.findByText(/Lần đồng bộ gần nhất/)).toBeInTheDocument()
    expect(server.tablesOf(token)).toEqual(['decks', 'notes', 'cards'])
  })

  it('the owner’s account says so', () => {
    setAccount({ token, legacy: true })
    render(<AccountSection />)
    expect(screen.getByText('Đã đăng nhập · Tài khoản chính')).toBeInTheDocument()
  })

  it('says which records were too large to sync, without calling it an error', async () => {
    server = fakeAccountServer({ rowMax: 10_000 })
    resetSyncForTest(server.fetch)
    token = server.create('mật khẩu')
    setAccount({ token, legacy: false })
    const note = await d.notes.toCollection().first()
    await d.notes.update(note!.id, { image: `data:image/png;base64,${'A'.repeat(20_000)}` })
    const user = userEvent.setup()
    render(<AccountSection />)
    await user.click(screen.getByRole('button', { name: 'Đồng bộ ngay' }))
    expect(await screen.findByText('1 thẻ quá lớn (có ảnh cũ) không đồng bộ được; chúng vẫn ở trên máy này.')).toBeInTheDocument()
    expect(screen.getByText(/Lần đồng bộ gần nhất/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(server.tablesOf(token)).toEqual(['decks', 'cards'])
  })

  it('shows a sync error', async () => {
    server.setOffline(true)
    const user = userEvent.setup()
    render(<AccountSection />)
    await user.click(screen.getByRole('button', { name: 'Đồng bộ ngay' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ')
  })

  it('Đăng xuất asks first, mentions unsynced changes, sends them, then signs out; the data stays', async () => {
    const user = userEvent.setup()
    render(<AccountSection />)
    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    const dialog = await screen.findByRole('dialog', { name: 'Đăng xuất?' })
    expect(dialog).toHaveTextContent('vẫn nằm trên máy')
    expect(dialog).toHaveTextContent('chưa đồng bộ')

    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(getAccount()).not.toBeNull()

    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    const again = await screen.findByRole('dialog', { name: 'Đăng xuất?' })
    await user.click(again.querySelector('.btn-primary')!)
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(getAccount()).toBeNull()
    expect(server.tablesOf(token)).toEqual(['decks', 'notes', 'cards'])
    expect(await d.notes.count()).toBe(1)
  })
})
