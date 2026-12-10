import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote, type NoteInput } from '../../db/notes'
import { getMeta, getSettings, saveSettings } from '../../db/settings'
import { clearUndo } from '../../db/study'
import { newId } from '../../lib/ids'
import { dayKey } from '../../lib/srs/day'
import StudyPage from './StudyPage'

let d: KotobaDB

function Where() {
  const { pathname, search } = useLocation()
  return <p>Trang {pathname + search}</p>
}

function renderPage() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<StudyPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

/** A card whose back is `reading` and `meaning` on two lines. */
const word = (w: string, reading: string, meaning: string, extra: Partial<NoteInput> = {}): NoteInput => ({
  front: w,
  back: `${reading}\n${meaning}`,
  ...extra,
})

async function addDeck(id = 'a', name = 'Bài 1') {
  await d.decks.add({ id, name, archived: false, createdAt: 0 })
}

/** The number shown next to a count label (Mới / Đang học / Cần ôn). */
function count(label: string): string {
  const list = screen.getByRole('list', { name: 'Thẻ còn lại hôm nay' })
  const item = within(list)
    .getAllByRole('listitem')
    .find((li) => within(li).queryByText(label) !== null)
  if (!item) throw new Error(`không thấy số ${label}`)
  return item.querySelector('.study-count-num')?.textContent ?? ''
}

const card = () => screen.getByRole('region', { name: 'Thẻ đang học' })
/** The text of the face shown first (the front, unless "Hiện mặt sau trước"). */
const frontWord = () => card().querySelector('.card-front .card-text')?.textContent ?? ''
const gradeButton = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const logs = () => d.reviewLogs.toArray()

function stubVoices(langs: string[]) {
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => langs.map((lang) => ({ lang, name: lang })),
    speak: vi.fn(),
    cancel: vi.fn(),
  })
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      lang = ''
      rate = 1
      voice: unknown = null
      constructor(public text: string) {}
    },
  )
  return synth
}

beforeEach(() => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  clearUndo()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('StudyPage — kho trống và bộ mẫu', () => {
  it('kho trống có nút Nhập thẻ và Dùng bộ mẫu N5; bấm bộ mẫu thì hiện thẻ đầu và ba số đếm', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByRole('link', { name: 'Nhập thẻ' })).toHaveAttribute('href', '/import')
    await user.click(screen.getByRole('button', { name: 'Dùng bộ mẫu N5' }))

    await waitFor(() => expect(frontWord()).not.toBe(''))
    expect(count('Mới')).toBe('10')
    expect(count('Đang học')).toBe('0')
    expect(count('Cần ôn')).toBe('0')
  })
})

describe('StudyPage — lật, chấm, hoàn tác', () => {
  beforeEach(async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Dùng bộ mẫu N5' }))
    await waitFor(() => expect(frontWord()).not.toBe(''))
  })

  it('Space lật thẻ: mặt sau hiện, hai nút Chưa thuộc / Đã thuộc có nhãn khoảng', async () => {
    const user = userEvent.setup()
    const word = frontWord()
    const note = await d.notes.filter((n) => n.front === word).first()
    expect(card().querySelector('.card-front .card-text')).toHaveAttribute('lang', 'ja')
    expect(screen.queryByText(note!.back)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Chưa thuộc/ })).not.toBeInTheDocument()

    await user.keyboard(' ')

    expect(await screen.findByText(note!.back)).toBeInTheDocument()
    const buttons = within(screen.getByRole('group', { name: 'Chấm điểm' })).getAllByRole('button')
    expect(buttons.map((b) => b.querySelector('.grade-label')?.textContent)).toEqual(['Chưa thuộc', 'Đã thuộc'])
    expect(gradeButton('Chưa thuộc')).toHaveTextContent('1 ph')
    expect(gradeButton('Đã thuộc')).toHaveTextContent('10 ph')
  })

  it('phím chấm không chấm khi chưa lật', async () => {
    const user = userEvent.setup()
    const word = frontWord()
    await user.keyboard('2')
    await user.keyboard('{ArrowRight}')
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(0)
    expect(frontWord()).toBe(word)
    expect(count('Mới')).toBe('10')
  })

  it('nhấn 2 (Đã thuộc) sang thẻ kế tiếp và Mới giảm 1; nhấn u quay lại thẻ trước, Mới như cũ', async () => {
    const user = userEvent.setup()
    const first = frontWord()
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Đã thuộc/ })
    await user.keyboard('2')

    await waitFor(() => expect(count('Mới')).toBe('9'))
    expect(frontWord()).not.toBe(first)
    expect(screen.queryByRole('button', { name: /^Đã thuộc/ })).not.toBeInTheDocument()
    const [log] = await logs()
    expect(log.rating).toBe(3)

    await user.keyboard('u')
    await waitFor(() => expect(count('Mới')).toBe('10'))
    expect(frontWord()).toBe(first)
    expect(await logs()).toHaveLength(0)
  })

  it('bấm nút chấm bằng chuột cũng chấm, chạm vào thẻ thì lật', async () => {
    const user = userEvent.setup()
    await user.click(card())
    await user.click(await screen.findByRole('button', { name: /^Chưa thuộc/ }))
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    expect((await logs())[0].rating).toBe(1)
  })

  it('← chấm Chưa thuộc (1), → chấm Đã thuộc (3), phím 1 cũng là Chưa thuộc, 3 và 4 không chấm', async () => {
    const user = userEvent.setup()
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Đã thuộc/ })
    await user.keyboard('3')
    await user.keyboard('4')
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(0)
    await user.keyboard('{ArrowRight}')
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Đã thuộc/ })
    await user.keyboard('{ArrowLeft}')
    await waitFor(async () => expect(await logs()).toHaveLength(2))
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Đã thuộc/ })
    await user.keyboard('1')
    await waitFor(async () => expect(await logs()).toHaveLength(3))
    expect((await logs()).sort((a, b) => a.reviewedAt - b.reviewedAt).map((l) => l.rating)).toEqual([3, 1, 1])
  })

  it('hai lần bấm nút chấm liền nhau chỉ chấm một lần', async () => {
    const user = userEvent.setup()
    const first = frontWord()
    await user.keyboard(' ')
    const good = await screen.findByRole('button', { name: /^Đã thuộc/ })
    fireEvent.click(good)
    fireEvent.click(good)
    fireEvent.keyDown(document.body, { key: '2' })

    await waitFor(() => expect(count('Mới')).toBe('9'))
    expect(frontWord()).not.toBe(first)
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(1)
  })

  it('bỏ qua phím tắt khi đang có hộp thoại mở', async () => {
    const user = userEvent.setup()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    document.body.append(dialog)
    try {
      await user.keyboard(' ')
      expect(screen.queryByRole('button', { name: /^Đã thuộc/ })).not.toBeInTheDocument()
    } finally {
      dialog.remove()
    }
    await user.keyboard(' ')
    expect(await screen.findByRole('button', { name: /^Đã thuộc/ })).toBeInTheDocument()
  })

  it('E mở trang sửa từ đang học', async () => {
    const user = userEvent.setup()
    const note = await d.notes.filter((n) => n.front === frontWord()).first()
    await user.keyboard('e')
    expect(await screen.findByText(`Trang /notes/${note!.id}`)).toBeInTheDocument()
  })
})

describe('StudyPage — thời gian', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })

  it('phiên mở qua 4:00 sáng tính giới hạn từ mới theo ngày mới mà không cần tải lại', async () => {
    vi.setSystemTime(new Date(2026, 11, 10, 3, 58))
    await addDeck()
    for (const w of ['いぬ', 'ねこ', 'とり', 'うま', 'さる']) await addNote(d, 'a', word(w, w, `nghĩa ${w}`))
    await saveSettings(d, { newPerDay: 2 })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('2'))

    vi.setSystemTime(new Date(2026, 11, 10, 3, 59))
    await user.keyboard(' ')
    await user.keyboard('2')
    await waitFor(() => expect(count('Mới')).toBe('1'))

    // Same day this would leave 0 new words; after 4:00 the 03:59 log belongs to yesterday.
    vi.setSystemTime(new Date(2026, 11, 10, 4, 1))
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Đã thuộc/ })
    await user.keyboard('2')
    await waitFor(async () => expect(await logs()).toHaveLength(2))
    await waitFor(() => expect(count('Mới')).toBe('1'))
  })

  it('durationMs là thời gian từ lúc hiện thẻ tới lúc chấm, tối đa 60 giây', async () => {
    const t0 = new Date(2026, 11, 10, 10, 0).getTime()
    vi.setSystemTime(t0)
    await addDeck()
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    await addNote(d, 'a', word('ねこ', 'ねこ', 'con mèo'))
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('2'))

    vi.setSystemTime(t0 + 5 * 60_000)
    await user.keyboard(' ')
    await user.keyboard('2')
    await waitFor(() => expect(count('Mới')).toBe('1'))
    vi.setSystemTime(t0 + 5 * 60_000 + 4_000)
    await user.keyboard(' ')
    await user.keyboard('2')
    await waitFor(async () => expect(await logs()).toHaveLength(2))

    const durations = (await logs()).sort((a, b) => a.reviewedAt - b.reviewedAt).map((l) => l.durationMs)
    expect(durations).toEqual([60_000, 4_000])
  })

  it('màn hình hoàn thành: con dấu 済, số lượt, giờ quay lại; Học thêm 5 từ ra thẻ mới', async () => {
    vi.setSystemTime(new Date(2026, 11, 10, 10, 0))
    await addDeck()
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    await addNote(d, 'a', word('ねこ', 'ねこ', 'con mèo'))
    await saveSettings(d, { newPerDay: 1, learningSteps: ['1m', '30m'] })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('1'))
    await user.keyboard(' ')
    await user.keyboard('2')

    const done = await screen.findByRole('region', { name: 'Xong bài hôm nay' })
    expect(within(done).getByText('済')).toBeInTheDocument()
    await waitFor(() => expect(done).toHaveTextContent('1 lượt'))
    expect(done).toHaveTextContent('10:30')
    expect(within(done).queryByRole('link', { name: 'Luyện tập tự do' })).not.toBeInTheDocument()

    await user.click(within(done).getByRole('button', { name: 'Học thêm 5 từ' }))
    await waitFor(() => expect(count('Mới')).toBe('1'))
    expect(frontWord()).not.toBe('')
  })
})

describe('StudyPage — nội dung thẻ', () => {
  it('mặt trước là front (lang="ja"), mặt sau giữ xuống dòng; ảnh cũ hiện dưới mặt sau', async () => {
    await addDeck()
    const note = await addNote(d, 'a', { front: '学生', back: 'がくせい\nhọc sinh' })
    await d.notes.update(note.id, { image: 'data:image/png;base64,AAAA' })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('学生'))
    expect(within(card()).queryByRole('img')).not.toBeInTheDocument()
    await user.keyboard(' ')
    const back = card().querySelector('.card-back .card-text')!
    expect(back.textContent).toBe('がくせい\nhọc sinh')
    expect(back).toHaveClass('card-text-back')
    expect(within(card()).getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,AAAA')
  })

  it('"Hiện mặt sau trước": thẻ mở ở mặt sau, lật ra mặt trước; lịch ôn như cũ', async () => {
    await addDeck()
    await addNote(d, 'a', { front: '猫', back: 'con mèo' })
    await saveSettings(d, { showBackFirst: true })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('con mèo'))
    expect(card().querySelector('.card-front .card-text')).not.toHaveAttribute('lang')
    await user.keyboard(' ')
    const revealed = card().querySelector('.card-back .card-text')!
    expect(revealed).toHaveTextContent('猫')
    expect(revealed).toHaveAttribute('lang', 'ja')
    await user.keyboard('2')
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    expect((await logs())[0].rating).toBe(3)
  })

  it('thẻ quên ≥ 6 lần có nhãn "Hay quên"', async () => {
    await addDeck()
    const note = await addNote(d, 'a', word('猫', 'ねこ', 'con mèo'))
    const [c] = await d.cards.where('noteId').equals(note.id).toArray()
    const day = 86_400_000
    await d.cards.update(c.id, {
      fsrs: {
        ...c.fsrs,
        state: 2,
        lapses: 6,
        reps: 20,
        stability: 3,
        difficulty: 7,
        scheduled_days: 3,
        last_review: Date.now() - 3 * day,
        due: Date.now() - 1000,
      },
    })
    renderPage()
    expect(await screen.findByText('Hay quên')).toBeInTheDocument()
  })

  it('có giọng ja-JP: nút Phát âm và phím P đọc mặt trước', async () => {
    const synth = stubVoices(['ja-JP'])
    await addDeck()
    await addNote(d, 'a', word('猫', 'ねこ', 'con mèo'))
    await saveSettings(d, { speechRate: 0.9 })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('猫'))
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Đã thuộc/ })
    expect(synth.speak).not.toHaveBeenCalled()

    await user.keyboard('p')
    expect(synth.speak).toHaveBeenCalledTimes(1)
    expect(synth.speak.mock.calls[0][0]).toMatchObject({ text: '猫', lang: 'ja-JP', rate: 0.9 })
    await user.click(screen.getByRole('button', { name: 'Phát âm' }))
    expect(synth.speak).toHaveBeenCalledTimes(2)
  })

  it('không có giọng ja-JP thì không có nút Phát âm', async () => {
    stubVoices(['en-US'])
    await addDeck()
    await addNote(d, 'a', word('猫', 'ねこ', 'con mèo'))
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('猫'))
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Đã thuộc/ })
    expect(screen.queryByRole('button', { name: 'Phát âm' })).not.toBeInTheDocument()
  })
})

describe('StudyPage — bộ lọc và dải nhắc', () => {
  it('chọn tập lưu vào cài đặt; không còn ô chọn kiểu ôn hay chiều thẻ', async () => {
    await addDeck('a', 'Bài 1')
    await addDeck('b', 'Bài 2')
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    await addNote(d, 'b', word('ねこ', 'ねこ', 'con mèo'))
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('2'))

    await user.click(screen.getByText('Tùy chọn học'))
    expect(screen.getByRole('checkbox', { name: 'Tất cả các tập' })).toBeChecked()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Bài 2' }))

    await waitFor(() => expect(count('Mới')).toBe('1'))
    const s = await getSettings(d)
    expect(s).toMatchObject({ selectedDeckIds: ['b'] })
    expect(screen.getByRole('checkbox', { name: 'Tất cả các tập' })).not.toBeChecked()
  })

  it('dải nhắc học đóng được trong ngày; dải nhắc sao lưu khi chưa sao lưu', async () => {
    await addDeck()
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    // 04:00 is when the study day starts, so its reminder has always passed.
    await saveSettings(d, { reminderTime: '04:00' })
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText(/Đến giờ học rồi/)).toBeInTheDocument()
    expect(screen.getByText(/sao lưu/)).toBeInTheDocument()

    const reminder = screen.getByText(/Đến giờ học rồi/).closest('.banner') as HTMLElement
    await user.click(within(reminder).getByRole('button', { name: 'Đóng' }))
    await waitFor(() => expect(screen.queryByText(/Đến giờ học rồi/)).not.toBeInTheDocument())
    expect(await getMeta(d, 'reminderDismissed')).toBe(dayKey(Date.now(), 4))
  })

  it('dải nhắc học tự hiện khi qua giờ nhắc lúc app đang mở, kể cả sau nửa đêm', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 10, 23, 58))
    await addDeck()
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    await saveSettings(d, { reminderTime: '23:59' })
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('1'))
    expect(screen.queryByText(/Đến giờ học rồi/)).not.toBeInTheDocument()

    // Nothing changes in the database: the minute tick alone brings the reminder.
    act(() => vi.advanceTimersByTime(60_000))
    expect(await screen.findByText(/Đến giờ học rồi/)).toBeInTheDocument()
    // After midnight the study day (until 04:00) is still the same one: the reminder stays.
    act(() => vi.advanceTimersByTime(2 * 60_000))
    expect(screen.getByText(/Đến giờ học rồi/)).toBeInTheDocument()
  })

  it('dải cảnh báo dồn thẻ khi một ngày tới có quá nhiều thẻ ôn', async () => {
    await addDeck()
    const note = await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    const [c] = await d.cards.where('noteId').equals(note.id).toArray()
    const tomorrow = Date.now() + 86_400_000
    await d.cards.bulkAdd(
      Array.from({ length: 25 }, () => ({
        ...c,
        id: newId(),
        fsrs: { ...c.fsrs, state: 2 as const, reps: 3, due: tomorrow },
      })),
    )
    renderPage()
    expect(await screen.findByText(/dồn/)).toBeInTheDocument()
  })
})
