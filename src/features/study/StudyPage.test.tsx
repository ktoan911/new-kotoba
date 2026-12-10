import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote, type NoteInput } from '../../db/notes'
import { getMeta, getSettings, saveSettings } from '../../db/settings'
import { clearUndo, grade, undoDepth } from '../../db/study'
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

const word = (w: string, reading: string, meaning: string, extra: Partial<NoteInput> = {}): NoteInput => ({
  word: w,
  reading,
  meaning,
  tags: [],
  examples: [],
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
/** The Japanese word on the front of a recognize card. */
const frontWord = () => card().querySelector('.char-grid')?.textContent ?? ''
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
  it('kho trống có nút Nhập từ và Dùng bộ mẫu N5; bấm bộ mẫu thì hiện thẻ đầu và ba số đếm', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByRole('link', { name: 'Nhập từ' })).toHaveAttribute('href', '/import')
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

  it('Space lật thẻ: mặt sau hiện nghĩa, bốn nút có nhãn khoảng', async () => {
    const user = userEvent.setup()
    const word = frontWord()
    const note = await d.notes.where('word').equals(word).first()
    expect(screen.queryByText(note!.meaning)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Quên/ })).not.toBeInTheDocument()

    await user.keyboard(' ')

    expect(await screen.findByText(note!.meaning)).toBeInTheDocument()
    expect(gradeButton('Quên')).toHaveTextContent('1 ph')
    expect(gradeButton('Khó')).toHaveTextContent('6 ph')
    expect(gradeButton('Nhớ')).toHaveTextContent('10 ph')
    expect(gradeButton('Dễ')).toHaveTextContent(/ngày/)
  })

  it('1–4 không chấm khi chưa lật', async () => {
    const user = userEvent.setup()
    const word = frontWord()
    await user.keyboard('3')
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(0)
    expect(frontWord()).toBe(word)
    expect(count('Mới')).toBe('10')
  })

  it('nhấn 3 sang thẻ kế tiếp và Mới giảm 1; nhấn u quay lại thẻ trước, Mới như cũ', async () => {
    const user = userEvent.setup()
    const first = frontWord()
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Nhớ/ })
    await user.keyboard('3')

    await waitFor(() => expect(count('Mới')).toBe('9'))
    expect(frontWord()).not.toBe(first)
    expect(screen.queryByRole('button', { name: /^Nhớ/ })).not.toBeInTheDocument()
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
    await user.click(await screen.findByRole('button', { name: /^Dễ/ }))
    await waitFor(() => expect(count('Mới')).toBe('9'))
    expect((await logs())[0].rating).toBe(4)
  })

  it('hai lần bấm nút chấm liền nhau chỉ chấm một lần', async () => {
    const user = userEvent.setup()
    const first = frontWord()
    await user.keyboard(' ')
    const good = await screen.findByRole('button', { name: /^Nhớ/ })
    fireEvent.click(good)
    fireEvent.click(good)
    fireEvent.keyDown(document.body, { key: '3' })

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
      expect(screen.queryByRole('button', { name: /^Nhớ/ })).not.toBeInTheDocument()
    } finally {
      dialog.remove()
    }
    await user.keyboard(' ')
    expect(await screen.findByRole('button', { name: /^Nhớ/ })).toBeInTheDocument()
  })

  it('E mở trang sửa từ đang học', async () => {
    const user = userEvent.setup()
    const note = await d.notes.where('word').equals(frontWord()).first()
    await user.keyboard('e')
    expect(await screen.findByText(`Trang /notes/${note!.id}`)).toBeInTheDocument()
  })
})

describe('StudyPage — chế độ gõ', () => {
  beforeEach(async () => {
    await addDeck()
    await addNote(d, 'a', word('勉強', 'べんきょう', 'học, học tập'))
    await saveSettings(d, { studyMode: 'type', cardDirection: 'vi-ja' })
  })

  it('gõ benkyou cho thẻ recall: hiện kana, đọc "Đúng" và gợi ý Nhớ', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('học, học tập')).toBeInTheDocument()
    const input = screen.getByRole('textbox', { name: /Gõ cách đọc/ })
    await user.type(input, 'benkyou')
    expect(screen.getByText('べんきょう')).toBeInTheDocument()

    await user.keyboard('{Enter}')
    const live = card().querySelector('[aria-live="polite"]')
    await waitFor(() => expect(live).toHaveTextContent('Đúng'))
    expect(screen.queryByRole('button', { name: /^Nhớ/ })).not.toBeInTheDocument()

    await user.keyboard('{Enter}')
    const good = await screen.findByRole('button', { name: /^Nhớ/ })
    expect(good).toHaveAttribute('data-suggested', 'true')
    expect(gradeButton('Quên')).not.toHaveAttribute('data-suggested')
    expect(good).toHaveFocus()

    await user.keyboard('{Enter}')
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    expect((await logs())[0]).toMatchObject({ rating: 3, typedAnswer: 'benkyou' })
  })

  it('gõ sai thì đọc "Sai" và gợi ý Quên', async () => {
    const user = userEvent.setup()
    renderPage()
    const input = await screen.findByRole('textbox', { name: /Gõ cách đọc/ })
    await user.type(input, 'taberu{Enter}')
    await waitFor(() => expect(card().querySelector('[aria-live="polite"]')).toHaveTextContent('Sai'))
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('button', { name: /^Quên/ })).toHaveAttribute('data-suggested', 'true')
    expect(gradeButton('Nhớ')).not.toHaveAttribute('data-suggested')
  })

  it('thẻ đầu tiên: ô nhập có focus ngay, U không hoàn tác lượt chấm cũ dù ô mất focus', async () => {
    const other = await addNote(d, 'a', word('学校', 'がっこう', 'trường học'))
    const [otherCard] = await d.cards.where('noteId').equals(other.id).toArray()
    await grade(d, otherCard.id, 4, { durationMs: 1 })
    expect(undoDepth()).toBe(1)
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('học, học tập')).toBeInTheDocument()
    const input = screen.getByRole('textbox', { name: /Gõ cách đọc/ })
    await waitFor(() => expect(input).toHaveFocus())

    await user.keyboard('ue')
    expect(input).toHaveValue('ue')
    input.blur()
    fireEvent.keyDown(document.body, { key: 'u' })
    fireEvent.keyDown(document.body, { key: 'e' })
    await act(() => new Promise((r) => setTimeout(r, 50)))

    expect(undoDepth()).toBe(1)
    expect(await logs()).toHaveLength(1)
    expect(screen.getByText('học, học tập')).toBeInTheDocument()
    expect(screen.queryByText(/^Trang /)).not.toBeInTheDocument()
  })

  it('phím tắt không chạy khi đang gõ trong ô nhập', async () => {
    const user = userEvent.setup()
    renderPage()
    const input = await screen.findByRole('textbox', { name: /Gõ cách đọc/ })
    await user.type(input, 'u 3e')
    expect(input).toHaveValue('u 3e')
    expect(screen.queryByRole('button', { name: /^Nhớ/ })).not.toBeInTheDocument()
    expect(screen.getByText('học, học tập')).toBeInTheDocument()
    expect(await logs()).toHaveLength(0)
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
    await user.keyboard('3')
    await waitFor(() => expect(count('Mới')).toBe('1'))

    // Same day this would leave 0 new words; after 4:00 the 03:59 log belongs to yesterday.
    vi.setSystemTime(new Date(2026, 11, 10, 4, 1))
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Nhớ/ })
    await user.keyboard('3')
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
    await user.keyboard('3')
    await waitFor(() => expect(count('Mới')).toBe('1'))
    vi.setSystemTime(t0 + 5 * 60_000 + 4_000)
    await user.keyboard(' ')
    await user.keyboard('3')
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
    await user.keyboard('3')

    const done = await screen.findByRole('region', { name: 'Xong bài hôm nay' })
    expect(within(done).getByText('済')).toBeInTheDocument()
    await waitFor(() => expect(done).toHaveTextContent('1 lượt'))
    expect(done).toHaveTextContent('10:30')
    expect(within(done).getByRole('link', { name: 'Luyện tập tự do' })).toHaveAttribute('href', '/practice')

    await user.click(within(done).getByRole('button', { name: 'Học thêm 5 từ' }))
    await waitFor(() => expect(count('Mới')).toBe('1'))
    expect(frontWord()).not.toBe('')
  })
})

describe('StudyPage — nội dung thẻ', () => {
  it('mặt sau: Hán Việt (ẩn khi tắt), câu ví dụ tô đậm từ, chip chữ Hán không bấm được', async () => {
    await addDeck()
    await addNote(
      d,
      'a',
      word('学生', 'がくせい', 'học sinh', {
        hanviet: 'HỌC SINH',
        examples: [{ jp: '私は学生です。', vi: 'Tôi là sinh viên.' }],
      }),
    )
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('学生'))
    await user.keyboard(' ')

    expect(await screen.findByText('HỌC SINH')).toBeInTheDocument()
    const bold = card().querySelector('b')
    expect(bold).toHaveTextContent('学生')
    expect(bold?.parentElement).toHaveTextContent('私は学生です。')
    expect(screen.getByText('Tôi là sinh viên.')).toBeInTheDocument()
    const chips = within(card()).getByRole('list', { name: 'Chữ Hán' })
    expect(within(chips).getAllByRole('listitem').map((c) => c.textContent)).toEqual(['学', '生'])
    expect(within(chips).queryAllByRole('button')).toHaveLength(0)
    expect(within(chips).queryAllByRole('link')).toHaveLength(0)

    await act(() => saveSettings(d, { showHanviet: false }))
    await waitFor(() => expect(screen.queryByText('HỌC SINH')).not.toBeInTheDocument())
  })

  it('mẹo nhớ chỉ có sau khi lật, đóng sẵn; thẻ vừa bấm Quên quay lại thì mẹo tự mở', async () => {
    await addDeck()
    await addNote(d, 'a', word('猫', 'ねこ', 'con mèo', { mnemonic: 'Mèo kêu "neko neko"' }))
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('猫'))
    expect(screen.queryByText(/neko neko/)).not.toBeInTheDocument()

    await user.keyboard(' ')
    expect(await screen.findByText('Mẹo nhớ')).toBeVisible()
    expect(screen.getByText(/neko neko/)).not.toBeVisible()

    await user.keyboard('1')
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Quên/ })).not.toBeInTheDocument())
    // Learning card due in 1 min comes back at once (learn-ahead), with its mnemonic open on the back.
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Quên/ })
    expect(screen.getByText(/neko neko/)).toBeVisible()
  })

  it('thẻ quên ≥ 6 lần có nhãn "Hay quên" và liên kết "Viết mẹo nhớ"', async () => {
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
    expect(screen.getByRole('link', { name: 'Viết mẹo nhớ' })).toHaveAttribute(
      'href',
      `/notes/${note.id}?focus=mnemonic`,
    )
  })

  it('có giọng ja-JP: nút Phát âm, phím P và tự phát khi lật nếu bật', async () => {
    const synth = stubVoices(['ja-JP'])
    await addDeck()
    await addNote(d, 'a', word('猫', 'ねこ', 'con mèo'))
    await saveSettings(d, { autoPlayAudio: true, speechRate: 0.9 })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('猫'))
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Nhớ/ })
    expect(synth.speak).toHaveBeenCalledTimes(1)
    expect(synth.speak.mock.calls[0][0]).toMatchObject({ text: 'ねこ', lang: 'ja-JP', rate: 0.9 })

    await user.keyboard('p')
    expect(synth.speak).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('button', { name: 'Phát âm' }))
    expect(synth.speak).toHaveBeenCalledTimes(3)
  })

  it('không có giọng ja-JP thì không có nút Phát âm', async () => {
    stubVoices(['en-US'])
    await addDeck()
    await addNote(d, 'a', word('猫', 'ねこ', 'con mèo'))
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('猫'))
    await user.keyboard(' ')
    await screen.findByRole('button', { name: /^Nhớ/ })
    expect(screen.queryByRole('button', { name: 'Phát âm' })).not.toBeInTheDocument()
  })
})

describe('StudyPage — bộ lọc và dải nhắc', () => {
  it('chọn tập, kiểu ôn và chiều thẻ lưu vào cài đặt', async () => {
    await addDeck('a', 'Bài 1')
    await addDeck('b', 'Bài 2')
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    await addNote(d, 'b', word('ねこ', 'ねこ', 'con mèo'))
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('2'))

    await user.click(screen.getByText('Tùy chọn học'))
    expect(screen.getByRole('checkbox', { name: 'Tất cả các tập' })).toBeChecked()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Kiểu ôn' }), 'Gõ đáp án')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Chiều thẻ' }), 'Việt → Nhật')
    await user.click(screen.getByRole('checkbox', { name: 'Bài 2' }))

    await waitFor(() => expect(count('Mới')).toBe('1'))
    const s = await getSettings(d)
    expect(s).toMatchObject({ studyMode: 'type', cardDirection: 'vi-ja', selectedDeckIds: ['b'] })
    expect(await screen.findByText('con mèo')).toBeInTheDocument()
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
