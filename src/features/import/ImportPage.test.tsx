import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { exportBackup } from '../../db/backup'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { getSettings } from '../../db/settings'
import { newId } from '../../lib/ids'
import { itemLabel, registerValidator } from '../../lib/import/types'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import ImportPage from './ImportPage'
import sample2 from '../../../public/samples/sample-2.json?raw'
import freeText from '../../../public/samples/sample-freetext.txt?raw'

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

const table = () => screen.getByRole('table', { name: 'Xem trước các mục' })
/** Body rows (the header row excluded). */
const bodyRows = () => within(table()).queryAllByRole('row').slice(1)
/** The number in the preview summary next to `label`. */
const summary = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent

async function pasteAndContinue(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.click(screen.getByLabelText('Dán văn bản hoặc nội dung file'))
  await user.paste(text)
  await user.click(screen.getByRole('button', { name: 'Tiếp tục' }))
}

async function toPreviewInNewDeck(user: ReturnType<typeof userEvent.setup>, text: string, name: string) {
  await pasteAndContinue(user, text)
  await screen.findByRole('heading', { name: 'Bước 2: Chọn tập' })
  await user.click(screen.getByRole('radio', { name: 'Tạo tập mới' }))
  await user.type(screen.getByLabelText('Tên tập mới'), name)
  await user.click(screen.getByRole('button', { name: 'Xem trước' }))
  await screen.findByRole('table', { name: 'Xem trước các mục' })
}

beforeEach(() => {
  // jsdom has no layout: give the preview's scroll box a viewport height and its rows a height.
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 60 })
  persist = vi.fn(async () => true)
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist } })
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
})

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight')
  Reflect.deleteProperty(navigator, 'storage')
})

describe('ImportPage — văn bản tự do vào tập mới', () => {
  it('previews 8 rows, fixes the readings block by typing its kanji, and writes 8 words', async () => {
    const user = userEvent.setup()
    renderAt()
    await toPreviewInNewDeck(user, freeText, 'Bài đọc')

    expect(bodyRows()).toHaveLength(8)
    const errorRows = bodyRows().filter((r) => within(r).queryByText('Lỗi'))
    expect(errorRows).toHaveLength(1)
    expect(errorRows[0]).toHaveTextContent('Khối cách đọc chưa có chữ Hán')
    expect(summary('Từ mới')).toBe('7')
    expect(summary('Lỗi')).toBe('1')
    expect(screen.getByText(/Dòng 1: khối cách đọc chưa có chữ Hán/)).toBeInTheDocument()
    // Nothing exists yet, so the "another deck" question is not asked.
    expect(screen.queryByRole('group', { name: /đã có ở tập khác/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Chỉ dòng có cảnh báo/lỗi' }))
    expect(bodyRows()).toHaveLength(1)

    await user.type(within(bodyRows()[0]).getByRole('textbox', { name: 'Từ (Dòng 1)' }), '抱{Enter}')
    const row = bodyRows()[0]
    expect(within(row).getByText('Cảnh báo')).toBeInTheDocument()
    expect(row).toHaveTextContent('3 cách đọc nhưng chỉ có 2')
    expect(row).not.toHaveTextContent('chưa có chữ Hán')
    expect(summary('Từ mới')).toBe('8')
    expect(summary('Lỗi')).toBe('0')

    await user.click(screen.getByRole('button', { name: 'Xác nhận nhập' }))
    expect(await screen.findByText('Đã thêm 8 từ')).toBeInTheDocument()
    const deck = await d.decks.filter((x) => x.name === 'Bài đọc').first()
    expect(deck).toBeDefined()
    expect(await d.notes.where('deckId').equals(deck!.id).count()).toBe(8)
    expect((await d.kanjiNotes.get('抱'))?.readings).toEqual(['かか.える', 'だ.く'])
    expect(persist).toHaveBeenCalledTimes(1)

    expect(screen.getByRole('link', { name: 'Xem trong Kho từ' })).toHaveAttribute('href', `/decks/${deck!.id}`)
    await user.click(screen.getByRole('button', { name: 'Học ngay' }))
    expect(await screen.findByText('Trang /')).toBeInTheDocument()
    expect((await getSettings(d)).selectedDeckIds).toEqual([deck!.id])
  })

  it('an unparseable line shows its source text in the error row; Tシャツ is read as a word', async () => {
    const user = userEvent.setup()
    renderAt()
    await toPreviewInNewDeck(user, 'Bài 1 từ vựng\nTシャツ,ティーシャツ áo phông', 'Bài 1')

    expect(bodyRows()).toHaveLength(2)
    const [bad, tshirt] = bodyRows()
    expect(within(bad).getByText('Lỗi')).toBeInTheDocument()
    const source = within(bad).getByText('Bài 1 từ vựng')
    expect(source).toHaveAttribute('lang', 'ja')
    expect(within(tshirt).getByRole('textbox', { name: 'Từ (Dòng 2)' })).toHaveValue('Tシャツ')
    expect(within(tshirt).queryByText('Lỗi')).not.toBeInTheDocument()
    expect(within(tshirt).queryByText(/Bài 1/)).not.toBeInTheDocument()
  })

  it('a JSON entry that is not an object shows its source in the error row', async () => {
    const user = userEvent.setup()
    renderAt()
    await toPreviewInNewDeck(user, '[["猫", "mèo"], {"word": "犬", "reading": "いぬ", "meaning": "chó"}]', 'Bài 2')

    const [bad] = bodyRows()
    expect(within(bad).getByText('Lỗi')).toBeInTheDocument()
    expect(within(bad).getByText('["猫","mèo"]')).toHaveAttribute('lang', 'ja')
  })

  it('a broken JSON paste shows the error and does not reach step 2', async () => {
    const user = userEvent.setup()
    renderAt()
    await pasteAndContinue(user, '[{')
    expect(await screen.findByRole('alert')).toHaveTextContent(/^File JSON bị lỗi/)
    expect(screen.queryByRole('heading', { name: 'Bước 2: Chọn tập' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled()
    expect(await d.decks.count()).toBe(0)
  })
})

describe('ImportPage — trùng và tập có sẵn', () => {
  it('?deck=<id> picks that deck; importing the same 2 words again updates both and keeps progress', async () => {
    const user = userEvent.setup()
    await d.decks.add({ id: 'a', name: 'Hai từ', archived: false, createdAt: 0 })
    await d.decks.add({ id: 'b', name: 'Khác', archived: false, createdAt: 0 })
    await addNote(d, 'a', { word: '勉強', reading: 'べんきょう', meaning: 'cũ', tags: [], examples: [] })
    await addNote(d, 'a', { word: 'ありがとう', reading: 'ありがとう', meaning: 'cảm ơn', tags: [], examples: [] })
    const card = (await d.cards.toArray())[0]
    await d.cards.update(card.id, { 'fsrs.reps': 5 })
    renderAt('/import?deck=a')

    await pasteAndContinue(user, sample2)
    expect(await screen.findByRole('radio', { name: 'Thêm vào tập có sẵn' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Hai từ' })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Xem trước' }))
    await screen.findByRole('table', { name: 'Xem trước các mục' })
    expect(summary('Từ mới')).toBe('0')
    expect(summary('Cập nhật')).toBe('2')
    expect(screen.getByRole('radio', { name: 'Cập nhật nội dung, giữ tiến độ' })).toBeChecked()

    await user.click(screen.getByRole('radio', { name: 'Bỏ qua' }))
    expect(summary('Cập nhật')).toBe('0')
    expect(summary('Bỏ qua')).toBe('2')
    await user.click(screen.getByRole('radio', { name: 'Cập nhật nội dung, giữ tiến độ' }))

    await user.click(screen.getByRole('button', { name: 'Xác nhận nhập' }))
    expect(await screen.findByText('Đã cập nhật 2 từ')).toBeInTheDocument()
    expect(await d.notes.count()).toBe(2)
    expect((await d.notes.filter((n) => n.word === '勉強').first())?.meaning).toBe('học tập, sự học')
    expect((await d.cards.get(card.id))?.fsrs.reps).toBe(5)
  })

  it('asks once about words already in another deck, only when there are some', async () => {
    const user = userEvent.setup()
    await d.decks.add({ id: 'a', name: 'Cũ', archived: false, createdAt: 0 })
    await d.decks.add({ id: 'b', name: 'Mới', archived: false, createdAt: 0 })
    const old = await addNote(d, 'a', { word: '勉強', reading: 'べんきょう', meaning: 'cũ', tags: [], examples: [] })
    renderAt('/import?deck=b')

    await pasteAndContinue(user, sample2)
    await user.click(await screen.findByRole('button', { name: 'Xem trước' }))
    const question = await screen.findByRole('group', { name: '1 từ đã có ở tập khác' })
    expect(within(question).getByRole('radio', { name: 'Giữ ở tập cũ' })).toBeChecked()
    expect(summary('Bỏ qua')).toBe('1')

    await user.click(within(question).getByRole('radio', { name: 'Chuyển sang tập này' }))
    expect(summary('Chuyển tập')).toBe('1')
    expect(summary('Từ mới')).toBe('1')
    await user.click(screen.getByRole('button', { name: 'Xác nhận nhập' }))
    expect(await screen.findByText('Đã chuyển 1 từ sang tập này')).toBeInTheDocument()
    expect((await d.notes.get(old.id))?.deckId).toBe('b')
  })

  it('a new deck needs a name; Quay lại keeps the pasted text', async () => {
    const user = userEvent.setup()
    renderAt()
    await pasteAndContinue(user, sample2)
    await screen.findByRole('heading', { name: 'Bước 2: Chọn tập' })
    // No deck exists yet: "Tạo tập mới" is the only choice.
    expect(screen.getByRole('radio', { name: 'Tạo tập mới' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Thêm vào tập có sẵn' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Xem trước' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy nhập tên tập mới.')
    await user.click(screen.getByRole('button', { name: 'Quay lại' }))
    expect(screen.getByLabelText('Dán văn bản hoặc nội dung file')).toHaveValue(sample2)
  })

  it('a {deck, words} file preselects a new deck with that name', async () => {
    const user = userEvent.setup()
    renderAt()
    await pasteAndContinue(user, JSON.stringify({ deck: 'N3 Bài 5', words: [{ word: '水', meaning: 'nước' }] }))
    expect(await screen.findByLabelText('Tên tập mới')).toHaveValue('N3 Bài 5')
  })
})

describe('ImportPage — nguồn khác', () => {
  it('reads a chosen .csv file (BOM stripped) and moves to step 2', async () => {
    const user = userEvent.setup()
    renderAt()
    const file = new File(['﻿word;meaning\n水;nước\n'], 'tu.csv', { type: 'text/csv' })
    await user.upload(screen.getByLabelText(/Chọn file/), file)
    await screen.findByRole('heading', { name: 'Bước 2: Chọn tập' })
    await user.type(screen.getByLabelText('Tên tập mới'), 'CSV')
    await user.click(screen.getByRole('button', { name: 'Xem trước' }))
    await screen.findByRole('table', { name: 'Xem trước các mục' })
    expect(bodyRows()).toHaveLength(1)
    expect(within(bodyRows()[0]).getByRole('textbox', { name: 'Từ (Mục 1)' })).toHaveValue('水')
  })

  it('links the two sample files', () => {
    renderAt()
    expect(screen.getByRole('link', { name: /Tải file mẫu JSON/ })).toHaveAttribute('href', 'samples/sample-2.json')
    expect(screen.getByRole('link', { name: /Tải mẫu văn bản tự do/ })).toHaveAttribute(
      'href',
      'samples/sample-freetext.txt',
    )
  })

  it('"Dùng bộ mẫu N5" imports the 15 words into "Mẫu N5"', async () => {
    const user = userEvent.setup()
    renderAt()
    await user.click(screen.getByRole('button', { name: 'Dùng bộ mẫu N5' }))
    expect(await screen.findByText('Đã nhập bộ mẫu N5 vào tập "Mẫu N5"')).toBeInTheDocument()
    expect(await d.notes.count()).toBe(15)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('a pasted backup opens the restore dialog instead of the wizard', async () => {
    const user = userEvent.setup()
    await d.decks.add({ id: 'a', name: 'Sao lưu', archived: false, createdAt: 0 })
    const backup = JSON.stringify(await exportBackup(d))
    renderAt()
    await pasteAndContinue(user, backup)
    const dialog = await screen.findByRole('dialog', { name: 'Thay toàn bộ dữ liệu hiện tại?' })
    expect(screen.queryByRole('heading', { name: 'Bước 2: Chọn tập' })).not.toBeInTheDocument()

    await d.decks.add({ id: 'b', name: 'Sau sao lưu', archived: false, createdAt: 0 })
    await user.click(within(dialog).getByRole('button', { name: 'Thay toàn bộ dữ liệu' }))
    expect(await screen.findByText('Trang /decks')).toBeInTheDocument()
    expect(await screen.findByText('Đã khôi phục dữ liệu từ file sao lưu')).toBeInTheDocument()
    expect((await d.decks.toArray()).map((x) => x.name)).toEqual(['Sao lưu'])
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('a broken JSON file shows the error and stays on step 1', async () => {
    const user = userEvent.setup()
    renderAt()
    await user.upload(screen.getByLabelText(/Chọn file/), new File(['[{"word": '], 'hong.json'))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^File JSON bị lỗi/)
    expect(screen.getByRole('heading', { name: 'Bước 1: Chọn nguồn' })).toBeInTheDocument()
    expect(await d.decks.count()).toBe(0)
  })
})

describe('ImportPage — sửa trong bảng', () => {
  it('"Dùng gợi ý" applies one suggestion; "Áp dụng mọi gợi ý" applies all', async () => {
    const off = registerValidator({
      codes: ['test-suggest'],
      run: (it) =>
        it.kind === 'kanjiReadings' && it.word === ''
          ? [
              {
                code: 'test-suggest',
                message: `${itemLabel(it)}: có thể là chữ 抱`,
                suggestion: { field: 'word', value: '抱', label: '抱' },
              },
            ]
          : [],
    })
    try {
      const user = userEvent.setup()
      renderAt()
      await toPreviewInNewDeck(user, `${freeText}\nほう\nいだ.く\n`, 'Gợi ý')
      expect(screen.getByRole('button', { name: 'Áp dụng mọi gợi ý (2)' })).toBeInTheDocument()
      await user.click(within(bodyRows()[0]).getByRole('button', { name: 'Dùng gợi ý: 抱' }))
      expect(within(bodyRows()[0]).getByRole('textbox', { name: 'Từ (Dòng 1)' })).toHaveValue('抱')
      expect(within(bodyRows()[0]).getByText('Cảnh báo')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Áp dụng mọi gợi ý (1)' }))
      expect(screen.queryByRole('button', { name: /Áp dụng mọi gợi ý/ })).not.toBeInTheDocument()
      // Both blocks now claim 抱: the later one wins, the first is skipped as a duplicate in the file.
      expect(summary('Lỗi')).toBe('0')
      expect(summary('Bỏ qua')).toBe('1')
    } finally {
      off()
    }
  })

  it('keeps about 10 000 rows virtual and re-plans after an edit', async () => {
    const user = userEvent.setup()
    const words = Array.from({ length: 10_000 }, (_, i) => ({ word: `語${i}`, reading: 'ご', meaning: `nghĩa ${i}` }))
    words[0] = { word: '語0', reading: 'ご', meaning: '' }
    renderAt()
    await toPreviewInNewDeck(user, JSON.stringify(words), 'Lớn')
    expect(bodyRows().length).toBeLessThan(100)
    expect(summary('Lỗi')).toBe('1')
    const meaning = within(bodyRows()[0]).getByRole('textbox', { name: 'Nghĩa (Mục 1)' })
    await user.type(meaning, 'ngôn ngữ')
    await user.tab()
    await waitFor(() => expect(summary('Lỗi')).toBe('0'))
    expect(summary('Từ mới')).toBe('10.000')
  }, 30_000)
})
