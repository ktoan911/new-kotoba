import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { clearAccount, setAccount } from '../../account/account'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote, type NoteInput } from '../../db/notes'
import { getMeta, getSettings, saveSettings, setMeta } from '../../db/settings'
import { clearUndo } from '../../db/study'
import { newId } from '../../lib/ids'
import { dayKey } from '../../lib/srs/day'
import type { KanjiEntry } from '../../lib/kanji/dict'
import StudyPage from './StudyPage'

// Use a small fixture in place of the offline dictionary.
vi.mock('../../lib/kanji/dict', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/kanji/dict')>()),
  loadKanjiDict: async () =>
    new Map<string, KanjiEntry>([
      ['学', {
        source: 'mazii',
        kanji: '学',
        level: '5',
        han_viet: 'HỌC',
        onyomi: 'ガク',
        kunyomi: 'まな.ぶ',
        meaning: 'trường học; cơ sở giáo dục',
        stroke_count: '8',
        composition: [],
        examples: [],
        top_comments: [],
      }],
      ['生', {
        source: 'mazii',
        kanji: '生',
        level: '5',
        han_viet: 'SANH, SINH',
        onyomi: 'セイ ショウ',
        kunyomi: 'い.きる',
        meaning: 'sinh ra; tạo ra',
        stroke_count: '5',
        composition: [],
        examples: [],
        top_comments: [],
      }],
    ]),
}))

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

/** The number of a count chip ("Ôn" / "Mới"). */
function count(label: 'Ôn' | 'Mới'): string {
  const list = screen.getByRole('list', { name: 'Thẻ còn lại hôm nay' })
  const item = within(list)
    .getAllByRole('listitem')
    .find((li) => within(li).queryByText(`${label}:`) !== null)
  if (!item) throw new Error(`không thấy số ${label}`)
  return item.querySelector('.study-count-num')?.textContent ?? ''
}

const card = () => screen.getByRole('group', { name: /^Thẻ: mặt/ })
/** The face on screen (the other one is aria-hidden). */
const shownFace = () => card().querySelector<HTMLElement>('.fc-face[aria-hidden="false"]')!
/** The text of the face on screen. */
const shownText = () => shownFace()?.querySelector('.card-text')?.textContent ?? ''
/** The front of the card on screen, whichever face shows. */
const frontWord = () => card().querySelector('.fc-face-front .card-text')?.textContent ?? ''
const gradeButton = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const logs = () => d.reviewLogs.toArray()
const ratings = async () => (await logs()).sort((a, b) => a.reviewedAt - b.reviewedAt).map((l) => l.rating)

/** A mouse-like drag across the card (jsdom has no layout: the card is given a 400 px width). */
function swipeCard(dx: number) {
  const el = card()
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 400,
    bottom: 300,
    width: 400,
    height: 300,
    toJSON: () => ({}),
  })
  const at = (f: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: 50 + dx * f, clientY: 150 })
  fireEvent.pointerDown(el, at(0))
  for (const f of [0.2, 0.5, 1]) fireEvent.pointerMove(el, at(f))
  fireEvent.pointerUp(el, at(1))
  fireEvent.click(el)
}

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
  vi.restoreAllMocks()
})

describe('StudyPage — kho trống và bộ mẫu', () => {
  it('kho trống có nút Nhập thẻ và Dùng bộ mẫu N5; một chạm bộ mẫu là có thẻ đầu, Mới 10, Ôn 0', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByRole('link', { name: 'Nhập thẻ' })).toHaveAttribute('href', '/import')
    await user.click(screen.getByRole('button', { name: 'Dùng bộ mẫu N5' }))

    await waitFor(() => expect(frontWord()).not.toBe(''))
    expect(await d.notes.count()).toBe(15)
    expect(count('Mới')).toBe('10')
    expect(count('Ôn')).toBe('0')
    expect(screen.getByRole('progressbar', { name: 'Tiến độ hôm nay' })).toHaveAttribute('aria-valuetext', 'Đã ôn 0 lượt, còn 10 thẻ')
  })
})

describe('StudyPage — lật, chấm, hoàn tác', () => {
  beforeEach(async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Dùng bộ mẫu N5' }))
    await waitFor(() => expect(frontWord()).not.toBe(''))
  })

  it('Space / Enter lật qua lại không giới hạn; mặt trước lang="ja"; hai nút chấm có nhãn khoảng', async () => {
    const user = userEvent.setup()
    const word = frontWord()
    const note = await d.notes.filter((n) => n.front === word).first()
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    expect(shownFace().querySelector('.card-text')).toHaveAttribute('lang', 'ja')
    expect(shownText()).toBe(word)

    await user.keyboard(' ')
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    expect(shownText()).toBe(note!.back)
    await user.keyboard(' ')
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    await user.keyboard('{Enter}')
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    await user.keyboard('{Enter}')
    expect(shownText()).toBe(word)

    const buttons = within(screen.getByRole('group', { name: 'Chấm điểm' })).getAllByRole('button')
    expect(buttons.map((b) => b.querySelector('.grade-label')?.textContent)).toEqual(['Chưa thuộc', 'Đã thuộc'])
    expect(gradeButton('Chưa thuộc')).toHaveClass('btn-unknown')
    expect(gradeButton('Chưa thuộc')).toHaveTextContent('1 ph')
    expect(gradeButton('Đã thuộc')).toHaveClass('btn-known')
    expect(gradeButton('Đã thuộc')).toHaveTextContent('10 ph')
    expect(await logs()).toHaveLength(0)
  })

  it('chạm vào thẻ lật qua lại; nút chấm bằng chuột chấm được cả khi chưa lật', async () => {
    const user = userEvent.setup()
    await user.click(card())
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    await user.click(card())
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    await user.click(gradeButton('Chưa thuộc'))
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    expect((await logs())[0].rating).toBe(1)
  })

  it('→ chấm Đã thuộc (3), ← chấm Chưa thuộc (1), 2 và 1 cũng vậy, 3 và 4 không chấm; không cần lật trước', async () => {
    const user = userEvent.setup()
    await user.keyboard('3')
    await user.keyboard('4')
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(0)
    await user.keyboard('{ArrowRight}')
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    await user.keyboard('{ArrowLeft}')
    await waitFor(async () => expect(await logs()).toHaveLength(2))
    await user.keyboard(' ')
    await user.keyboard('2')
    await waitFor(async () => expect(await logs()).toHaveLength(3))
    await user.keyboard('1')
    await waitFor(async () => expect(await logs()).toHaveLength(4))
    expect(await ratings()).toEqual([3, 1, 3, 1])
  })

  it('chấm xong thì thẻ kế tiếp hiện ở mặt trước, Mới giảm 1, nút "Lật thẻ" nhận tiêu điểm; u hoàn tác', async () => {
    const user = userEvent.setup()
    const first = frontWord()
    await user.keyboard(' ')
    await user.keyboard('2')

    await waitFor(() => expect(count('Mới')).toBe('9'))
    expect(frontWord()).not.toBe(first)
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    expect(screen.getByRole('button', { name: 'Lật thẻ' })).toHaveFocus()
    expect((await logs())[0].rating).toBe(3)

    await user.keyboard('u')
    await waitFor(() => expect(count('Mới')).toBe('10'))
    expect(frontWord()).toBe(first)
    expect(await logs()).toHaveLength(0)
  })

  it('z cũng hoàn tác, nút Quay lại thẻ trước cũng vậy', async () => {
    const user = userEvent.setup()
    const first = frontWord()
    await user.keyboard('2')
    await waitFor(() => expect(count('Mới')).toBe('9'))
    await user.keyboard('z')
    await waitFor(() => expect(frontWord()).toBe(first))
    await user.keyboard('2')
    await waitFor(() => expect(count('Mới')).toBe('9'))
    await user.click(screen.getByRole('button', { name: 'Quay lại thẻ trước' }))
    await waitFor(() => expect(frontWord()).toBe(first))
    expect(await logs()).toHaveLength(0)
  })

  it('vuốt phải chấm Đã thuộc (3), vuốt trái chấm Chưa thuộc (1), không lật thẻ', async () => {
    const first = frontWord()
    swipeCard(300)
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    expect(frontWord()).not.toBe(first)
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    swipeCard(-300)
    await waitFor(async () => expect(await logs()).toHaveLength(2))
    expect(await ratings()).toEqual([3, 1])
  })

  it('vuốt ngắn thì thẻ bật về: không chấm, không lật', async () => {
    const first = frontWord()
    swipeCard(40)
    await act(() => new Promise((r) => setTimeout(r, 300)))
    expect(await logs()).toHaveLength(0)
    expect(frontWord()).toBe(first)
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('hoàn tác sau khi vuốt đưa đúng thẻ đó trở lại', async () => {
    const user = userEvent.setup()
    const first = frontWord()
    swipeCard(300)
    await waitFor(() => expect(count('Mới')).toBe('9'))
    expect(frontWord()).not.toBe(first)
    await user.keyboard('u')
    await waitFor(() => expect(frontWord()).toBe(first))
    expect(count('Mới')).toBe('10')
    expect(await logs()).toHaveLength(0)
  })

  it('hai lần bấm phím chấm hay nút chấm liền nhau chỉ chấm một lần', async () => {
    const first = frontWord()
    fireEvent.keyDown(document.body, { key: '2' })
    fireEvent.keyDown(document.body, { key: '2' })
    fireEvent.click(gradeButton('Đã thuộc'))

    await waitFor(() => expect(count('Mới')).toBe('9'))
    expect(frontWord()).not.toBe(first)
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(1)
  })

  it('phím giữ lặp (repeat) không chấm thêm', async () => {
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    fireEvent.keyDown(document.body, { key: 'ArrowRight', repeat: true })
    await waitFor(() => expect(count('Mới')).toBe('9'))
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(1)
  })

  it('bỏ qua phím tắt khi đang có hộp thoại mở hoặc khi đang gõ trong ô chữ', async () => {
    const user = userEvent.setup()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    document.body.append(dialog)
    try {
      await user.keyboard(' ')
      await user.keyboard('2')
      expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    } finally {
      dialog.remove()
    }
    const input = document.createElement('input')
    document.body.append(input)
    try {
      input.focus()
      await user.keyboard(' 2')
      expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    } finally {
      input.remove()
    }
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(0)
    await user.keyboard(' ')
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
  })

  it('E và nút Sửa thẻ mở trang sửa thẻ đang học', async () => {
    const user = userEvent.setup()
    const note = await d.notes.filter((n) => n.front === frontWord()).first()
    expect(screen.getByRole('link', { name: 'Sửa thẻ' })).toHaveAttribute('href', `/notes/${note!.id}`)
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
    await user.keyboard('2')
    await waitFor(() => expect(count('Mới')).toBe('1'))

    // Same day this would leave 0 new words; after 4:00 the 03:59 log belongs to yesterday.
    vi.setSystemTime(new Date(2026, 11, 10, 4, 1))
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
    await user.keyboard('2')
    await waitFor(() => expect(count('Mới')).toBe('1'))
    vi.setSystemTime(t0 + 5 * 60_000 + 4_000)
    await user.keyboard('2')
    await waitFor(async () => expect(await logs()).toHaveLength(2))

    const durations = (await logs()).sort((a, b) => a.reviewedAt - b.reviewedAt).map((l) => l.durationMs)
    expect(durations).toEqual([60_000, 4_000])
  })

  it('màn hình hoàn thành: con dấu 済, số lượt, giờ quay lại; còn từ chưa học thì "Học thêm 10 từ mới" ra thẻ mới', async () => {
    vi.setSystemTime(new Date(2026, 11, 10, 10, 0))
    await addDeck()
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    await addNote(d, 'a', word('ねこ', 'ねこ', 'con mèo'))
    await saveSettings(d, { newPerDay: 1, learningSteps: ['1m', '30m'] })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('1'))
    const first = frontWord()
    await user.keyboard('2')

    const done = await screen.findByRole('region', { name: 'Xong bài hôm nay' })
    expect(within(done).getByText('済')).toBeInTheDocument()
    await waitFor(() => expect(done).toHaveTextContent('1 lượt'))
    expect(done).toHaveTextContent('10:30')
    expect(within(done).getByRole('link', { name: 'Lật thẻ tự do' })).toHaveAttribute('href', '/flashcards')
    expect(screen.queryByRole('link', { name: 'Sửa thẻ' })).not.toBeInTheDocument()

    await user.click(within(done).getByRole('button', { name: 'Học thêm 10 từ mới' }))
    await waitFor(() => expect(count('Mới')).toBe('1'))
    expect(frontWord()).not.toBe(first)
    expect(['いぬ', 'ねこ']).toContain(frontWord())
  })

  it('hết thẻ và không còn từ mới chưa học: không có "Học thêm 10 từ mới"', async () => {
    await addDeck()
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    await saveSettings(d, { learningSteps: ['1m', '30m'] })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('1'))
    await user.keyboard('2')
    const done = await screen.findByRole('region', { name: 'Xong bài hôm nay' })
    expect(within(done).getByRole('link', { name: 'Lật thẻ tự do' })).toBeInTheDocument()
    expect(within(done).queryByRole('button', { name: 'Học thêm 10 từ mới' })).not.toBeInTheDocument()
    // No AI key: no way into Luyện giao tiếp.
    expect(within(done).queryByRole('link', { name: 'Đặt câu với từ vừa học' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Luyện giao tiếp' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Hỏi AI về thẻ này' })).not.toBeInTheDocument()
  })

  it('với khóa AI: nút Luyện giao tiếp ở đầu Học, và màn xong bài mở Đặt câu với từ vừa học', async () => {
    setAccount({ token: 't'.repeat(24), legacy: false })
    try {
      await addDeck()
      const note = await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
      await saveSettings(d, { learningSteps: ['1m', '30m'] })
      const user = userEvent.setup()
      renderPage()
      await waitFor(() => expect(count('Mới')).toBe('1'))
      expect(screen.getByRole('link', { name: 'Luyện giao tiếp' })).toHaveAttribute('href', '/luyen')
      // The card on screen goes with the question to Trợ lý.
      expect(screen.getByRole('link', { name: 'Hỏi AI về thẻ này' })).toHaveAttribute('href', `/tro-ly?the=${note.id}`)
      await user.keyboard('2')
      const done = await screen.findByRole('region', { name: 'Xong bài hôm nay' })
      const link = await within(done).findByRole('link', { name: 'Đặt câu với từ vừa học' })
      expect(link).toHaveAttribute('href', `/luyen?words=${note.id}`)
    } finally {
      clearAccount()
    }
  })
})

describe('StudyPage — nội dung thẻ', () => {
  it('mặt sau giữ xuống dòng; ảnh cũ hiện trên mặt sau', async () => {
    await addDeck()
    const note = await addNote(d, 'a', { front: '学生', back: 'がくせい\nhọc sinh' })
    await d.notes.update(note.id, { image: 'data:image/png;base64,AAAA' })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(shownText()).toBe('学生'))
    expect(within(shownFace()).queryByRole('img')).not.toBeInTheDocument()
    await user.keyboard(' ')
    const back = shownFace().querySelector('.card-text')!
    expect(back.textContent).toBe('がくせい\nhọc sinh')
    expect(back).toHaveClass('card-text-back')
    // Only the Japanese run is tagged; the Vietnamese stays in the page language and font.
    expect([...back.querySelectorAll('[lang="ja"]')].map((e) => e.textContent)).toEqual(['がくせい'])
    expect(back).not.toHaveAttribute('lang')
    expect(within(shownFace()).getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,AAAA')
  })

  it('"Hiện mặt sau trước": thẻ mở ở mặt sau, lật ra mặt trước; lịch ôn như cũ', async () => {
    await addDeck()
    await addNote(d, 'a', { front: '猫', back: 'con mèo' })
    await saveSettings(d, { showBackFirst: true })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(shownText()).toBe('con mèo'))
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    expect(shownFace().querySelector('.card-text')).not.toHaveAttribute('lang')
    await user.keyboard(' ')
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    expect(shownText()).toBe('猫')
    expect(shownFace().querySelector('.card-text')).toHaveAttribute('lang', 'ja')
    await user.keyboard('2')
    await waitFor(async () => expect(await logs()).toHaveLength(1))
    expect((await logs())[0].rating).toBe(3)
  })

  it('mặt trước dài thì chữ nhỏ lại', async () => {
    await addDeck()
    const short = await addNote(d, 'a', { front: '猫', back: 'con mèo' })
    const long = await addNote(d, 'a', { front: '日本語を勉強するのはとても楽しいです', back: 'học tiếng Nhật rất vui' })
    await d.notes.update(long.id, { createdAt: short.createdAt + 1000 })
    renderPage()
    await waitFor(() => expect(shownText()).toBe('猫'))
    expect(shownFace().querySelector('.card-text')).toHaveAttribute('data-size', 'xl')
    fireEvent.keyDown(document.body, { key: '2' })
    await waitFor(() => expect(shownText()).toBe('日本語を勉強するのはとても楽しいです'))
    expect(shownFace().querySelector('.card-text')).toHaveAttribute('data-size', 'md')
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

  it('có giọng ja-JP: nút loa ở góc và phím P đọc chữ Nhật của mặt đang hiện; mặt không có chữ Nhật thì không có loa', async () => {
    const synth = stubVoices(['ja-JP'])
    await addDeck()
    const cat = await addNote(d, 'a', { front: '猫', back: 'ねこ\ncon mèo' })
    const dog = await addNote(d, 'a', { front: '犬', back: 'con chó' })
    await d.notes.update(dog.id, { createdAt: cat.createdAt + 1000 })
    await saveSettings(d, { speechRate: 0.9 })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(shownText()).toBe('猫'))

    await user.keyboard('p')
    expect(synth.speak).toHaveBeenCalledTimes(1)
    expect(synth.speak.mock.calls[0][0]).toMatchObject({ text: '猫', lang: 'ja-JP', rate: 0.9 })
    await user.keyboard(' ')
    await user.click(within(card()).getByRole('button', { name: 'Phát âm' }))
    expect(synth.speak).toHaveBeenCalledTimes(2)
    expect(synth.speak.mock.calls[1][0]).toMatchObject({ text: 'ねこ' })
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')

    await user.keyboard('2')
    await waitFor(() => expect(shownText()).toBe('犬'))
    await user.keyboard(' ')
    expect(within(card()).queryByRole('button', { name: 'Phát âm' })).not.toBeInTheDocument()
    await user.keyboard('p')
    expect(synth.speak).toHaveBeenCalledTimes(2)
  })

  it('không có giọng ja-JP thì không có nút Phát âm', async () => {
    stubVoices(['en-US'])
    await addDeck()
    await addNote(d, 'a', word('猫', 'ねこ', 'con mèo'))
    renderPage()
    await waitFor(() => expect(shownText()).toBe('猫'))
    expect(screen.queryByRole('button', { name: 'Phát âm' })).not.toBeInTheDocument()
  })
})

describe('StudyPage — tra Hán tự', () => {
  beforeEach(async () => {
    await addDeck()
    await addNote(d, 'a', word('学生', 'がくせい', 'học sinh'))
  })

  /** Selects characters [from, to) of the front text, as a mouse drag or a long press would. */
  function selectFront(from: number, to: number) {
    act(() => {
      const text = card().querySelector('.fc-face-front .card-text')!.firstChild!
      const range = document.createRange()
      range.setStart(text, from)
      range.setEnd(text, to)
      const sel = document.getSelection()!
      sel.removeAllRanges()
      sel.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
    })
  }

  it('nút 漢 tra mọi chữ Hán của mặt đang hiện; mặt không có kanji thì không có nút', async () => {
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(shownText()).toBe('学生'))
    await user.click(within(card()).getByRole('button', { name: 'Tra các chữ Hán trên thẻ' }))
    const sheet = screen.getByRole('dialog', { name: 'Tra Hán tự' })
    expect(await within(sheet).findByRole('heading', { name: '学' })).toBeVisible()
    expect(within(sheet).getByText('trường học; cơ sở giáo dục')).toBeVisible()
    await user.click(within(sheet).getByRole('button', { name: /生/ }))
    expect(within(sheet).getByRole('heading', { name: '生' })).toBeVisible()
    expect(within(sheet).getByText('sinh ra; tạo ra')).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(within(card()).getByRole('button', { name: 'Lật thẻ' }))
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    expect(within(card()).queryByRole('button', { name: 'Tra các chữ Hán trên thẻ' })).not.toBeInTheDocument()
  })

  it('khi bảng mở: thẻ nằm dưới lớp phủ (inert), Space, ←, →, 1, 2 không lật không chấm; Esc đóng rồi phím tắt chạy lại', async () => {
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(shownText()).toBe('学生'))
    const opener = within(card()).getByRole('button', { name: 'Tra các chữ Hán trên thẻ' })
    await user.click(opener)
    await screen.findByText('HỌC')

    // The page behind the sheet is inert: no tap or swipe reaches the card.
    const cardEl = document.querySelector<HTMLElement>('.fc')!
    expect(cardEl.closest('[inert]')).not.toBeNull()
    for (const key of [' ', '{ArrowLeft}', '{ArrowRight}', '1', '2', '{Enter}']) await user.keyboard(key)
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(cardEl).toHaveAccessibleName('Thẻ: mặt trước')
    expect(await logs()).toHaveLength(0)

    await user.keyboard('{Escape}')
    expect(cardEl.closest('[inert]')).toBeNull()
    expect(opener).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    await waitFor(async () => expect(await ratings()).toEqual([3]))
  })

  it('bôi đen kanji trên thẻ hiện nút "Tra Hán tự"; bấm nút mở bảng chữ đã chọn, không lật, không chấm', async () => {
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(shownText()).toBe('学生'))
    expect(screen.queryByRole('button', { name: 'Tra Hán tự' })).not.toBeInTheDocument()

    await waitFor(() => expect(count('Mới')).toBe('1'))
    selectFront(0, 1)
    await user.click(await screen.findByRole('button', { name: 'Tra Hán tự' }))
    const sheet = screen.getByRole('dialog', { name: 'Tra Hán tự' })
    expect(await within(sheet).findByText('HỌC')).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /生/ })).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('heading', { name: '生' })).not.toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(await logs()).toHaveLength(0)

    // The selection is let go once the sheet opens, so the chip does not come back over the card.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Tra Hán tự' })).not.toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('bôi đen chỉ kana thì không có nút "Tra Hán tự"', async () => {
    await d.notes.clear()
    await d.cards.clear()
    await addNote(d, 'a', word('ねこ', 'ねこ', 'con mèo'))
    renderPage()
    await waitFor(() => expect(shownText()).toBe('ねこ'))
    selectFront(0, 2)
    expect(screen.queryByRole('button', { name: 'Tra Hán tự' })).not.toBeInTheDocument()
    expect(within(card()).queryByRole('button', { name: 'Tra các chữ Hán trên thẻ' })).not.toBeInTheDocument()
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

  it('giữ lời nhắc đến giờ học trên trang và đưa nhắc sao lưu vào chuông Thông báo', async () => {
    await addDeck()
    await addNote(d, 'a', word('いぬ', 'いぬ', 'con chó'))
    // 04:00 is when the study day starts, so its reminder has always passed.
    await saveSettings(d, { reminderTime: '04:00' })
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText(/Đến giờ học rồi/)).toBeInTheDocument()
    const bell = await screen.findByRole('button', { name: 'Thông báo' })
    await waitFor(() => expect(bell).toHaveTextContent('1'))
    expect(screen.queryByText(/sao lưu dữ liệu/)).not.toBeInTheDocument()

    const reminder = screen.getByText(/Đến giờ học rồi/).closest('.banner') as HTMLElement
    await user.click(within(reminder).getByRole('button', { name: 'Đóng' }))
    await waitFor(() => expect(screen.queryByText(/Đến giờ học rồi/)).not.toBeInTheDocument())
    expect(await getMeta(d, 'reminderDismissed')).toBe(dayKey(Date.now(), 4))

    await user.click(bell)
    const dialog = within(screen.getByRole('dialog', { name: 'Thông báo' }))
    expect(dialog.getByText(/chưa sao lưu dữ liệu/)).toBeVisible()
    expect(dialog.getByRole('link', { name: 'Sao lưu' })).toHaveAttribute('href', '/settings#backup')
    await user.keyboard('2{ArrowLeft}{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(bell).toHaveFocus()
    expect(await logs()).toHaveLength(0)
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

  it('gom cả hai lời nhắc vào chuông và cập nhật số lượng khi các điều kiện thay đổi', async () => {
    const user = userEvent.setup()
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
    await setMeta(d, 'lastBackupAt', Date.now() - 15 * 86_400_000)
    renderPage()
    const bell = await screen.findByRole('button', { name: 'Thông báo' })
    await waitFor(() => expect(bell).toHaveTextContent('2'))
    expect(screen.queryByText(/giảm số từ mới/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Đã lâu chưa sao lưu/)).not.toBeInTheDocument()

    await user.click(bell)
    const dialog = within(screen.getByRole('dialog', { name: 'Thông báo' }))
    expect(dialog.getByText(/dồn tới 25 thẻ ôn/)).toBeVisible()
    expect(dialog.getByRole('link', { name: 'Chỉnh số từ mới' })).toHaveAttribute('href', '/settings#review')
    expect(dialog.getByText(/Đã lâu chưa sao lưu/)).toBeVisible()
    await setMeta(d, 'lastBackupAt', Date.now())
    await waitFor(() => expect(bell).toHaveTextContent('1'))
    expect(dialog.queryByRole('link', { name: 'Sao lưu' })).toBeNull()
    expect(dialog.getByText(/giảm số từ mới/)).toBeVisible()

    await d.cards.where('fsrs.state').equals(2).delete()
    expect(await dialog.findByText('Bạn không có thông báo nào.')).toBeVisible()
    expect(bell).toHaveTextContent(/^$/)
    await user.click(dialog.getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('StudyPage — quay lại thẻ trước', () => {
  it('quay lại thẻ trước đưa đúng thẻ vừa chấm về mặt trước, lùi được nhiều thẻ, dù hàng đợi xếp lại khác', async () => {
    // 3 reviews then a new card (REVIEWS_PER_NEW = 3): after the new card is graded, a rebuilt queue starts
    // with the next reviews again, so only the focus brings that new card back.
    await addDeck()
    const user = userEvent.setup()
    const day = 86_400_000
    const words = ['一', '二', '三', '四', '五', '六', '七']
    for (const [i, w] of words.entries()) {
      const note = await addNote(d, 'a', word(w, w, `số ${i + 1}`))
      await d.notes.update(note.id, { createdAt: i })
      if (i === 3 || i === 6) continue // 四 and 七 stay new
      const [c] = await d.cards.where('noteId').equals(note.id).toArray()
      await d.cards.update(c.id, {
        fsrs: { ...c.fsrs, state: 2, reps: 3, stability: 5, difficulty: 5, scheduled_days: 5, last_review: Date.now() - 5 * day, due: Date.now() - (10 - i) * 1000 },
      })
    }
    // Reviews by due time here (no mixing).
    await saveSettings(d, { shuffleReviews: false })
    renderPage()
    await waitFor(() => expect(frontWord()).toBe('一'))
    const seen: string[] = []
    for (let i = 0; i < 5; i++) {
      seen.push(frontWord())
      const before = frontWord()
      // Đã thuộc and Chưa thuộc in turn: the same grade twice within 350 ms counts as a double press.
      await user.keyboard(i % 2 === 0 ? '2' : '1')
      await waitFor(() => expect(frontWord()).not.toBe(before))
    }
    expect(seen).toEqual(['一', '二', '三', '四', '五'])

    const back = screen.getByRole('button', { name: 'Quay lại thẻ trước' })
    for (const w of ['五', '四', '三']) {
      await user.click(back)
      await waitFor(() => expect(frontWord()).toBe(w))
      expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    }
    expect(await logs()).toHaveLength(2)
  })
})

describe('StudyPage — Lộ trình học', () => {
  async function seedWords(n: number, deckId = 'a') {
    for (let i = 0; i < n; i++) {
      const note = await addNote(d, deckId, word(`語${i}`, `ご${i}`, `từ ${i}`))
      await d.notes.update(note.id, { createdAt: i })
    }
  }

  it('học một tập: lộ trình hôm nay tự hiện ở trang chủ, và Học theo kế hoạch', async () => {
    await addDeck()
    await seedWords(6)
    await saveSettings(d, { newPerDay: 2 })
    await d.decks.update('a', { roadmap: { batch: 4, days: [] } })
    renderPage()
    // "Tất cả các tập" with a single deck is that deck.
    expect(await screen.findByText('Lộ trình hôm nay: học từ mới')).toBeInTheDocument()
    expect(screen.getByText(/Buổi 1 · Ngày học từ mới · Bài 1/)).toBeInTheDocument()
    expect(screen.getByText(/Học 4 từ mới/)).toBeInTheDocument()
    // The plan's 4 new words, past the global limit of 2.
    await waitFor(() => expect(count('Mới')).toBe('4'))
    const plan = (await d.decks.get('a'))!.roadmap!.days
    expect(plan).toHaveLength(1)
    expect(plan[0].newIds).toHaveLength(4)
  })

  it('chọn từ hai tập trở lên thì không có lộ trình, chỉ mời chọn một tập', async () => {
    await addDeck()
    await addDeck('b', 'Bài 2')
    await seedWords(3)
    await seedWords(3, 'b')
    await saveSettings(d, { selectedDeckIds: ['a', 'b'] })
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(count('Mới')).toBe('6'))
    expect(screen.queryByText(/Lộ trình hôm nay/)).not.toBeInTheDocument()
    expect((await d.decks.get('a'))!.roadmap).toBeUndefined()

    await user.click(screen.getByText('Lộ trình: chọn một tập để học'))
    await user.click(await screen.findByRole('button', { name: 'Bài 2' }))
    expect(await screen.findByText(/Lộ trình hôm nay/)).toBeInTheDocument()
    expect((await getSettings(d)).selectedDeckIds).toEqual(['b'])
    await waitFor(() => expect(count('Mới')).toBe('3'))
  })
})
