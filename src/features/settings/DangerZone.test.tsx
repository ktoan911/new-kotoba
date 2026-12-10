import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { saveSettings } from '../../db/settings'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import DangerZone from './DangerZone'

let d: KotobaDB

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
  await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
  await addNote(d, 'x', { word: '水', reading: 'みず', meaning: 'nước', tags: [], examples: [] })
  await saveSettings(d, { newPerDay: 20 })
})

async function openDialog() {
  const user = userEvent.setup()
  render(
    <>
      <DangerZone />
      <Toaster />
    </>,
  )
  await user.click(screen.getByRole('button', { name: 'Xóa toàn bộ dữ liệu' }))
  const dialog = screen.getByRole('dialog', { name: 'Xóa toàn bộ dữ liệu?' })
  return { user, dialog, input: within(dialog).getByRole('textbox', { name: /Gõ XÓA/ }) }
}

describe('DangerZone', () => {
  it('Xóa is enabled only for exactly XÓA, and then empties the database', async () => {
    const { user, dialog, input } = await openDialog()
    const confirm = within(dialog).getByRole('button', { name: 'Xóa' })
    expect(confirm).toBeDisabled()

    await user.type(input, 'xoa')
    expect(confirm).toBeDisabled()
    await user.clear(input)
    await user.type(input, 'XOA')
    expect(confirm).toBeDisabled()
    await user.clear(input)
    await user.type(input, 'XÓA')
    expect(confirm).toBeEnabled()

    await user.click(confirm)
    expect(await screen.findByText('Đã xóa toàn bộ dữ liệu')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await d.notes.count()).toBe(0)
    expect(await d.cards.count()).toBe(0)
    expect(await d.decks.count()).toBe(0)
    expect(await d.meta.count()).toBe(0)
  })

  it('accepts XÓA typed with a combining accent (NFD)', async () => {
    const { user, dialog, input } = await openDialog()
    await user.type(input, 'XÓA')
    expect(within(dialog).getByRole('button', { name: 'Xóa' })).toBeEnabled()
  })

  it('Hủy closes the dialog and keeps the data', async () => {
    const { user, dialog } = await openDialog()
    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await d.notes.count()).toBe(1)
  })
})
