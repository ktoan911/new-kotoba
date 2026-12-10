import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { exportBackup, restoreBackup, wipeAll } from '../../db/backup'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { getMeta, getSettings, saveSettings } from '../../db/settings'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import SettingsPage from './SettingsPage'

let d: KotobaDB
let blobs: Blob[]

beforeEach(() => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
  blobs = []
  // jsdom has no object URLs; keep each downloaded Blob so its content can be checked.
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
    blobs.push(b as Blob)
    return `blob:${blobs.length}`
  })
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

function renderPage() {
  return render(
    <MemoryRouter>
      <SettingsPage />
      <Toaster />
    </MemoryRouter>,
  )
}

describe('SettingsPage', () => {
  it('saves "Từ mới mỗi ngày" when it changes', async () => {
    const user = userEvent.setup()
    renderPage()
    const field = await screen.findByRole('spinbutton', { name: 'Từ mới mỗi ngày' })
    expect(field).toHaveValue(10)
    await user.clear(field)
    await user.type(field, '20')
    await waitFor(async () => expect((await getSettings(d)).newPerDay).toBe(20))
  })

  it('invalid learning steps show "Bước học không hợp lệ" and are not saved', async () => {
    const user = userEvent.setup()
    renderPage()
    const field = await screen.findByRole('textbox', { name: 'Bước học thẻ mới' })
    expect(field).toHaveValue('1m 10m')
    await user.clear(field)
    await user.type(field, '1m abc')
    await user.tab()
    expect(screen.getByRole('alert')).toHaveTextContent('Bước học không hợp lệ')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    // Longer than the save delay: nothing was written, not even the valid "1m" typed on the way.
    await new Promise((r) => setTimeout(r, 600))
    expect((await getSettings(d)).learningSteps).toEqual(['1m', '10m'])
  })

  it('a number out of range shows an error and keeps the saved value', async () => {
    const user = userEvent.setup()
    renderPage()
    const field = await screen.findByRole('spinbutton', { name: 'Từ mới mỗi ngày' })
    await user.clear(field)
    await user.type(field, '500')
    await user.tab()
    expect(screen.getByRole('alert')).toHaveTextContent('Nhập số nguyên từ 0 đến 200')
    await new Promise((r) => setTimeout(r, 600))
    expect((await getSettings(d)).newPerDay).toBe(10)
  })

  it('turning a card kind on creates its cards; the last word kind cannot be turned off', async () => {
    const user = userEvent.setup()
    await saveSettings(d, { enabledKinds: ['recognize'] })
    await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
    const note = await addNote(d, 'x', { word: '水', reading: 'みず', meaning: 'nước', tags: [], examples: [] })
    renderPage()
    const recognize = await screen.findByRole('checkbox', { name: /^Nhận ra/ })
    const recall = screen.getByRole('checkbox', { name: /^Nhớ ra/ })
    expect(recognize).toBeChecked()
    expect(recognize).toBeDisabled()
    expect(recall).not.toBeChecked()

    await user.click(recall)
    await waitFor(async () => expect((await getSettings(d)).enabledKinds).toEqual(['recognize', 'recall']))
    await waitFor(async () =>
      expect((await d.cards.where('noteId').equals(note.id).toArray()).map((c) => c.kind).sort()).toEqual([
        'recall',
        'recognize',
      ]),
    )
    expect(recognize).toBeEnabled()
  })

  it('the retention slider explains itself and saves', async () => {
    renderPage()
    const slider = await screen.findByRole('slider', { name: 'Tỉ lệ nhớ mong muốn' })
    expect(slider).toHaveAttribute('min', '0.8')
    expect(slider).toHaveAttribute('max', '0.97')
    expect(slider).toHaveAttribute('step', '0.01')
    expect(screen.getByText(/Cao hơn = ôn nhiều hơn/)).toBeInTheDocument()
    fireEvent.change(slider, { target: { value: '0.85' } })
    expect(screen.getByText('0,85')).toBeInTheDocument()
    await waitFor(async () => expect((await getSettings(d)).desiredRetention).toBe(0.85))
  })

  it('Sao lưu downloads the backup file and shows when it was taken', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('Chưa sao lưu')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sao lưu' }))
    expect(await screen.findByText(/^Lần sao lưu gần nhất: /)).toBeInTheDocument()
    expect(await getMeta<number>(d, 'lastBackupAt')).toBeGreaterThan(0)
    const file = JSON.parse(await blobs[0].text())
    expect(file).toMatchObject({ app: 'kotoba', kind: 'backup' })
  })

  it('the .ics reminder uses the chosen time and the same uid every time', async () => {
    const user = userEvent.setup()
    renderPage()
    const time = await screen.findByLabelText('Giờ nhắc học')
    fireEvent.change(time, { target: { value: '07:15' } })
    await waitFor(async () => expect((await getSettings(d)).reminderTime).toBe('07:15'))
    await user.click(screen.getByRole('button', { name: 'Tải file nhắc học (.ics)' }))
    await user.click(screen.getByRole('button', { name: 'Tải file nhắc học (.ics)' }))
    await waitFor(() => expect(blobs).toHaveLength(2))
    const [a, b] = await Promise.all(blobs.map((x) => x.text()))
    expect(a).toMatch(/DTSTART:\d{8}T071500\r\n/)
    expect(a).toContain('SUMMARY:Học Kotoba mỗi ngày')
    const uid = /UID:(.+)\r\n/.exec(a)?.[1]
    expect(uid).toBeTruthy()
    expect(b).toContain(`UID:${uid}`)
    expect(await getMeta(d, 'reminderUid')).toBe(uid)
  })

  it('"Cho phép thông báo" asks the browser and stores the answer', async () => {
    const user = userEvent.setup()
    const requestPermission = vi.fn(async () => 'granted' as NotificationPermission)
    vi.stubGlobal('Notification', { permission: 'default', requestPermission })
    try {
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Cho phép thông báo' }))
      expect(requestPermission).toHaveBeenCalled()
      await waitFor(async () => expect((await getSettings(d)).notificationsEnabled).toBe(true))
      expect(await screen.findByText(/Đã bật thông báo/)).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('explains that iPhone notifications need the home-screen app on iOS 16.4+', async () => {
    renderPage()
    expect(await screen.findByText(/Trên iPhone, thông báo chỉ hoạt động sau khi đã thêm Kotoba vào Màn hình chính/)).toHaveTextContent(
      'iOS 16.4 trở lên',
    )
  })

  it('shows whether storage is persistent and can ask for it', async () => {
    const user = userEvent.setup()
    const persist = vi.fn(async () => true)
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persisted: vi.fn(async () => false), persist },
    })
    try {
      renderPage()
      expect(await screen.findByText(/Chưa lưu bền/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Yêu cầu lưu bền' }))
      expect(persist).toHaveBeenCalled()
      expect(await screen.findByText(/Đã lưu bền/)).toBeInTheDocument()
    } finally {
      Reflect.deleteProperty(navigator, 'storage')
    }
  })

  it('two quick card-kind clicks both apply to the stored value (no lost update)', async () => {
    renderPage()
    const recognize = await screen.findByRole('checkbox', { name: /^Nhận ra/ })
    const recall = screen.getByRole('checkbox', { name: /^Nhớ ra/ })
    // Both clicks land before the first save's echo re-renders the page.
    fireEvent.click(recognize)
    fireEvent.click(recall)
    // Turning recognize off is kept; turning recall off too is refused, since one kind must stay on.
    await waitFor(async () => expect((await getSettings(d)).enabledKinds).toEqual(['recall']))
    await new Promise((r) => setTimeout(r, 100))
    expect((await getSettings(d)).enabledKinds).toEqual(['recall'])
    expect(recall).toBeChecked()
    expect(recall).toBeDisabled()
  })

  it('fields follow a wipe and then a restore while the page stays open', async () => {
    const user = userEvent.setup()
    renderPage()
    const field = await screen.findByRole('spinbutton', { name: 'Từ mới mỗi ngày' })
    await user.clear(field)
    await user.type(field, '20')
    await user.tab()
    await waitFor(async () => expect((await getSettings(d)).newPerDay).toBe(20))
    const file = await exportBackup(d)

    await wipeAll(d)
    await waitFor(() => expect(field).toHaveValue(10))
    await restoreBackup(d, file)
    await waitFor(() => expect(field).toHaveValue(20))
  })
})
