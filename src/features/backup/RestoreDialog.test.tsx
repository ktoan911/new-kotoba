import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { clearAccount, setAccount } from '../../account/account'
import { exportBackup } from '../../db/backup'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import RestoreDialog from './RestoreDialog'

let d: KotobaDB

beforeEach(() => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
})

afterEach(() => clearAccount())

/** A backup holding one deck with two words, taken from a scratch database. */
async function backupText(): Promise<string> {
  const src = createDb(`t-${newId()}`)
  await src.decks.add({ id: 'x', name: 'Từ sao lưu', archived: false, createdAt: 0 })
  await addNote(src, 'x', { front: '水', back: 'nước' })
  await addNote(src, 'x', { front: '火', back: 'lửa' })
  return JSON.stringify(await exportBackup(src, new Date('2026-12-01T09:00:00+07:00').getTime()))
}

describe('RestoreDialog', () => {
  it('shows what the file holds, then replaces all data on confirm', async () => {
    const user = userEvent.setup()
    await d.decks.add({ id: 'old', name: 'Cũ', archived: false, createdAt: 0 })
    const onClose = vi.fn()
    const onRestored = vi.fn()
    render(
      <>
        <RestoreDialog text={await backupText()} onClose={onClose} onRestored={onRestored} />
        <Toaster />
      </>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Thay toàn bộ dữ liệu hiện tại?' })
    expect(dialog).toHaveTextContent('thay toàn bộ dữ liệu hiện tại')
    expect(dialog).toHaveTextContent('01/12/2026')
    expect(within(dialog).getByText('1 tập')).toBeInTheDocument()
    expect(within(dialog).getByText('2 từ')).toBeInTheDocument()
    expect(within(dialog).getByText('2 thẻ')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Thay toàn bộ dữ liệu' }))
    expect(await screen.findByText('Đã khôi phục dữ liệu từ file sao lưu')).toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
    expect(onRestored).toHaveBeenCalled()
    expect((await d.decks.toArray()).map((x) => x.name)).toEqual(['Từ sao lưu'])
    expect(await d.notes.count()).toBe(2)
  })

  it('an invalid backup shows the Vietnamese error and changes nothing', async () => {
    await d.decks.add({ id: 'old', name: 'Cũ', archived: false, createdAt: 0 })
    const broken = JSON.stringify({ app: 'kotoba', kind: 'backup', schemaVersion: 1, exportedAt: 1, decks: [] })
    render(<RestoreDialog text={broken} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Không khôi phục được' })
    expect(within(dialog).getByRole('alert')).toHaveTextContent('File sao lưu thiếu dữ liệu: notes')
    expect(within(dialog).queryByRole('button', { name: 'Thay toàn bộ dữ liệu' })).not.toBeInTheDocument()
    expect((await d.decks.toArray()).map((x) => x.name)).toEqual(['Cũ'])
  })

  it('signed in, it warns that the account’s other devices and the server are replaced too', async () => {
    setAccount({ token: 'a'.repeat(43), legacy: false })
    render(<RestoreDialog text={await backupText()} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Thay toàn bộ dữ liệu hiện tại?' })
    expect(dialog).toHaveTextContent('dữ liệu trên máy chủ và trên mọi máy cùng tài khoản cũng bị thay')
  })
})
