import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { getSettings } from '../../db/settings'
import { grade } from '../../db/study'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import ImportPage from './ImportPage'

let d: KotobaDB
let persist: ReturnType<typeof vi.fn>

function Where() {
  const { pathname, search } = useLocation()
  return <p>Trang {pathname + search}</p>
}

function renderAt(path = '/import') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/import" element={<ImportPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <Toaster />
    </MemoryRouter>,
  )
}

const source = () => screen.getByLabelText('Dán văn bản hoặc nội dung file')
const preview = () => screen.getByRole('region', { name: 'Xem trước' })
/** The count chip of a status, e.g. "Mới: 2". */
const chip = (label: string) =>
  within(screen.getByRole('list', { name: 'Số thẻ theo trạng thái' }))
    .getAllByRole('listitem')
    .find((li) => li.textContent?.startsWith(`${label}:`))?.querySelector('strong')?.textContent
const previewRows = () => within(preview()).queryAllByRole('listitem').filter((li) => li.classList.contains('import-row'))

async function paste(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.click(source())
  await user.paste(text)
}

beforeEach(async () => {
  // jsdom has no layout: give the preview's scroll box a viewport height.
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
  persist = vi.fn(async () => true)
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist } })
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
})

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
  Reflect.deleteProperty(navigator, 'storage')
})

describe('ImportPage — vào tập có sẵn', () => {
  it('từ mới đã có ở tập khác: ghi rõ tập, bỏ qua được bằng công tắc', async () => {
    await d.decks.bulkAdd([
      { id: 'a', name: 'Bài 1', archived: false, createdAt: 0 },
      { id: 'b', name: 'Bài 2', archived: false, createdAt: 0 },
    ])
    await addNote(d, 'b', { front: '水', back: 'nước' })
    const user = userEvent.setup()
    renderAt('/import?deck=a')
    await screen.findByRole('option', { name: 'Bài 1' })
    await paste(user, '水\tnước\n木\tcây')
    expect(await screen.findByText(/^1 từ mới đã có sẵn trong Kho từ/)).toBeInTheDocument()
    expect(previewRows()[0]).toHaveTextContent('Đã có ở Bài 2 · nước')
    expect(previewRows()[1]).not.toHaveTextContent('Đã có')
    expect(screen.getByRole('button', { name: 'Nhập 2 thẻ' })).toBeEnabled()
    await user.click(screen.getByRole('switch', { name: 'Bỏ qua 1 từ này' }))
    await user.click(screen.getByRole('button', { name: 'Nhập 1 thẻ' }))
    expect(await screen.findByText('Đã thêm 1 thẻ, cập nhật 0 thẻ.')).toBeInTheDocument()
    expect(await d.notes.where('deckId').equals('a').count()).toBe(1)
  })

  it('shows each status in the preview, then imports the new and updated cards and keeps progress', async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    const water = await addNote(d, 'a', { front: '水', back: 'nước' })
    const fire = await addNote(d, 'a', { front: '火', back: 'lửa' })
    const [fireCard] = await d.cards.where('noteId').equals(fire.id).toArray()
    await grade(d, fireCard.id, 3, { durationMs: 1000 })
    const graded = await d.cards.get(fireCard.id)

    const user = userEvent.setup()
    renderAt('/import?deck=a')
    await screen.findByRole('option', { name: 'Bài 1' })
    await paste(user, '金\n水\tnước\n火\tngọn lửa\n木\tcây\n土\tđất')

    await waitFor(() => expect(chip('Mới')).toBe('2'))
    expect(chip('Cập nhật')).toBe('1')
    expect(chip('Trùng')).toBe('1')
    expect(chip('Thiếu mặt')).toBe('1')
    const rows = previewRows()
    expect(rows.map((r) => r.querySelector('.import-status')?.textContent)).toEqual([
      'Thiếu mặt',
      'Trùng',
      'Cập nhật',
      'Mới',
      'Mới',
    ])
    expect(within(rows[3]).getByText('木')).toHaveAttribute('lang', 'ja')
    expect(within(rows[3]).getByText('cây')).toBeInTheDocument()
    expect(rows[0]).toHaveTextContent('Dòng 1: 金')

    await user.click(screen.getByRole('button', { name: 'Nhập 3 thẻ' }))
    expect(await screen.findByText('Đã thêm 2 thẻ, cập nhật 1 thẻ.')).toBeInTheDocument()
    expect(persist).toHaveBeenCalledTimes(1)

    const notes = await d.notes.where('deckId').equals('a').toArray()
    expect(notes.map((n) => `${n.front}=${n.back}`).sort()).toEqual(['土=đất', '木=cây', '水=nước', '火=ngọn lửa'].sort())
    expect(await d.cards.get(fireCard.id)).toEqual(graded)
    expect(await d.notes.get(water.id)).toEqual(water)

    await user.click(screen.getByRole('button', { name: 'Học ngay' }))
    expect(await screen.findByText('Trang /')).toBeInTheDocument()
    expect((await getSettings(d)).selectedDeckIds).toEqual(['a'])
  })

  it('guesses the separator, lets the learner pick another one and swap the faces', async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    const user = userEvent.setup()
    renderAt()
    await screen.findByRole('option', { name: 'Bài 1' })
    await paste(user, 'học sinh, sinh viên - 学生\ngiáo viên - 先生')

    // 2 of 2 lines have " - ", but only 1 has a comma: dash wins the guess.
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Gạch ngang ( - )' })).toBeChecked())
    expect(within(previewRows()[0]).getByText('học sinh, sinh viên')).toBeInTheDocument()

    await user.click(screen.getByRole('switch', { name: 'Đổi mặt trước/sau' }))
    await waitFor(() => expect(within(previewRows()[0]).getByText('学生')).toHaveClass('import-front'))

    // Under comma only the first line has one: the second line (no comma) is read as the rest of its back.
    await user.click(screen.getByRole('radio', { name: 'Dấu phẩy' }))
    await waitFor(() => expect(previewRows()).toHaveLength(1))
    expect(chip('Mới')).toBe('1')

    const faceGroup = screen.getByRole('group', { name: 'Giữa mặt trước và mặt sau' })
    await user.click(within(faceGroup).getByRole('radio', { name: 'Tùy chỉnh' }))
    await user.type(screen.getByLabelText('Dấu ngăn mặt tùy chỉnh'), '-')
    await waitFor(() => expect(chip('Mới')).toBe('2'))
  })

  it('splits cards at a custom or semicolon card separator', async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    const user = userEvent.setup()
    renderAt()
    await screen.findByRole('option', { name: 'Bài 1' })
    await paste(user, 'a\tb;c\td')
    await waitFor(() => expect(chip('Mới')).toBe('1'))
    await user.click(screen.getByRole('radio', { name: 'Chấm phẩy' }))
    await waitFor(() => expect(chip('Mới')).toBe('2'))
  })
})

describe('ImportPage — tập mới và bộ mẫu', () => {
  it('creates a new deck with the cards; the import button waits for a name', async () => {
    const user = userEvent.setup()
    renderAt()
    // No deck yet: "Tập mới" is the only choice.
    expect(await screen.findByRole('radio', { name: 'Tập mới' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Tập có sẵn' })).toBeDisabled()
    await paste(user, '学生\tがくせい · học sinh\n先生\tせんせい · giáo viên')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nhập 2 thẻ' })).toBeDisabled())
    await user.type(screen.getByLabelText('Tên tập mới'), 'Từ của tôi')
    await user.click(screen.getByRole('button', { name: 'Nhập 2 thẻ' }))

    expect(await screen.findByText('Đã thêm 2 thẻ, cập nhật 0 thẻ.')).toBeInTheDocument()
    const [deck] = await d.decks.toArray()
    expect(deck.name).toBe('Từ của tôi')
    expect(await d.notes.where('deckId').equals(deck.id).count()).toBe(2)
    expect(await d.cards.count()).toBe(2)
    expect(screen.getByRole('link', { name: 'Xem trong Kho từ' })).toHaveAttribute('href', `/decks/${deck.id}`)
  })

  it('"Dùng bộ mẫu N5" fills in the 15 sample cards for a new deck "Mẫu N5"', async () => {
    const user = userEvent.setup()
    renderAt()
    await user.click(await screen.findByRole('button', { name: 'Dùng bộ mẫu N5' }))
    await waitFor(() => expect(chip('Mới')).toBe('15'))
    expect(screen.getByRole('radio', { name: 'Tab' })).toBeChecked()
    expect(screen.getByLabelText('Tên tập mới')).toHaveValue('Mẫu N5')
    await user.click(screen.getByRole('button', { name: 'Nhập 15 thẻ' }))
    expect(await screen.findByText('Đã thêm 15 thẻ, cập nhật 0 thẻ.')).toBeInTheDocument()
    const [deck] = await d.decks.toArray()
    expect(deck.name).toBe('Mẫu N5')
    expect((await d.notes.where('deckId').equals(deck.id).sortBy('createdAt'))[0]).toMatchObject({
      front: '学生',
      back: 'がくせい · học sinh, sinh viên',
    })
  })

  it('"Dùng bộ mẫu N5" keeps the back of a word the "Mẫu N5" deck already has', async () => {
    await d.decks.add({ id: 'm', name: 'Mẫu N5', archived: false, createdAt: 0 })
    await addNote(d, 'm', { front: '学生', back: 'Hán Việt: HỌC SINH (đã chuyển từ bản cũ)' })
    const user = userEvent.setup()
    renderAt()
    await user.click(await screen.findByRole('button', { name: 'Dùng bộ mẫu N5' }))
    await waitFor(() => expect(chip('Mới')).toBe('14'))
    expect(chip('Cập nhật')).toBe('0')
    await user.click(screen.getByRole('button', { name: 'Nhập 14 thẻ' }))
    expect(await screen.findByText('Đã thêm 14 thẻ, cập nhật 0 thẻ.')).toBeInTheDocument()
    expect((await d.notes.toArray()).find((n) => n.front === '学生')?.back).toBe('Hán Việt: HỌC SINH (đã chuyển từ bản cũ)')
  })

  it('reads a picked .tsv file', async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    const user = userEvent.setup()
    const { container } = renderAt()
    await screen.findByRole('option', { name: 'Bài 1' })
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(input).toHaveAttribute('accept', expect.stringContaining('.tsv'))
    await user.upload(input, new File(['水\tnước\n火\tlửa\n'], 'bai1.tsv', { type: 'text/tab-separated-values' }))
    await waitFor(() => expect(source()).toHaveValue('水\tnước\n火\tlửa\n'))
    // The preview follows the text through useDeferredValue: it may land a render later.
    await waitFor(() => expect(chip('Mới')).toBe('2'))
  })
})

describe('ImportPage — đổi tập nhận', () => {
  it("never shows the previous deck's matches for the newly chosen deck while it loads", async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    await d.decks.add({ id: 'b', name: 'Bài 2', archived: false, createdAt: 1 })
    await addNote(d, 'a', { front: '水', back: 'nước' })
    const user = userEvent.setup()
    renderAt('/import?deck=b')
    await screen.findByRole('option', { name: 'Bài 2' })
    await paste(user, '水\tnước')
    await waitFor(() => expect(chip('Mới')).toBe('1'))

    // Synchronously after the switch, before Bài 1's notes have been read: 水 must not look new there.
    act(() => {
      fireEvent.change(screen.getByLabelText('Tập', { selector: 'select' }), { target: { value: 'a' } })
    })
    expect(chip('Mới')).not.toBe('1')
    expect(screen.getByRole('button', { name: /^Nhập \d+ thẻ$/ })).toBeDisabled()

    await waitFor(() => expect(chip('Trùng')).toBe('1'))
    expect(chip('Mới')).toBe('0')
    expect(screen.getByRole('button', { name: 'Nhập 0 thẻ' })).toBeDisabled()
  })
})

describe('ImportPage — xem trước lớn', () => {
  it('renders only the rows in view above 200 cards', async () => {
    const user = userEvent.setup()
    renderAt()
    await screen.findByRole('radio', { name: 'Tập mới' })
    const text = Array.from({ length: 1000 }, (_, i) => `語${i}\tnghĩa ${i}`).join('\n')
    await paste(user, text)
    await waitFor(() => expect(chip('Mới')).toBe('1000'))
    const shown = previewRows().length
    expect(shown).toBeGreaterThan(5)
    expect(shown).toBeLessThan(100)
  })
})
