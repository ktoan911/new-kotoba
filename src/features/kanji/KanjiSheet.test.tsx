import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { KanjiEntry } from '../../lib/kanji/dict'
import KanjiButton from './KanjiButton'
import KanjiSheet from './KanjiSheet'

const loadKanjiDict = vi.hoisted(() => vi.fn<() => Promise<Map<string, KanjiEntry>>>())
vi.mock('../../lib/kanji/dict', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/kanji/dict')>()),
  loadKanjiDict,
}))

const GAKU: KanjiEntry = {
  source: 'mazii',
  kanji: '学',
  level: '5',
  stroke_count: '8',
  han_viet: 'HỌC',
  onyomi: 'ガク',
  kunyomi: 'まな.ぶ',
  meaning: '1. trường học; cơ sở giáo dục\n2. học; nghiên cứu; người học',
  composition: [
    { kanji: '子', han_viet: 'TỬ' },
    { kanji: '龸', han_viet: null },
  ],
  examples: Array.from({ length: 12 }, (_, index) => ({
    word: `学・${Math.max(1, index)}`,
    reading: `がく・${index + 1}`,
    han_viet: `HỌC・${index + 1}`,
    meaning: `Ví dụ số ${index + 1}。\nNghĩa bổ sung`,
  })),
  top_comments: [145, 12, 69, 5, 7].map((like, index) => ({
    username: `Người học ${index + 1}`,
    like,
    dislike: index,
    content: `Bình luận số ${index + 1}。\n<em>Giữ nguyên văn bản</em>`,
  })),
}

const SEI: KanjiEntry = {
  source: 'mazii',
  kanji: '生',
  level: '5',
  stroke_count: '5',
  han_viet: 'SANH, SINH',
  onyomi: 'セイ ショウ',
  kunyomi: 'い.きる う.まれる',
  meaning: 'sinh ra; tạo ra',
  composition: [],
  examples: [],
  top_comments: [],
}

const DICT = new Map<string, KanjiEntry>([
  [GAKU.kanji, GAKU],
  [SEI.kanji, SEI],
])

function Harness({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Mở</button>
      <KanjiSheet text={text} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

async function openSheet(text: string) {
  const user = userEvent.setup()
  render(<Harness text={text} />)
  await user.click(screen.getByRole('button', { name: 'Mở' }))
  return { user, dialog: screen.getByRole('dialog', { name: 'Tra Hán tự' }) }
}

beforeEach(() => {
  loadKanjiDict.mockResolvedValue(DICT)
})

afterEach(() => {
  loadKanjiDict.mockReset()
})

describe('KanjiSheet', () => {
  it('shows "Đang tải…" while the dictionary loads', async () => {
    loadKanjiDict.mockReturnValue(new Promise(() => {}))
    const { dialog } = await openSheet('学')
    expect(within(dialog).getByRole('status')).toHaveTextContent('Đang tải…')
  })

  it('shows the main fields and switches between distinct kanji in selection order', async () => {
    const { user, dialog } = await openSheet('学生学です')
    const sheet = within(dialog)
    expect(await sheet.findByRole('heading', { name: '学' })).toHaveAttribute('lang', 'ja')
    const switcher = sheet.getByRole('group', { name: 'Chọn chữ Hán' })
    const choices = within(switcher).getAllByRole('button')
    expect(choices.map((choice) => choice.textContent)).toEqual(['学', '生'])
    const [gaku, sei] = choices
    expect(gaku).toHaveAttribute('aria-pressed', 'true')
    expect(sheet.getByText('HỌC')).toBeVisible()
    expect(sheet.getByText('ガク')).toHaveAttribute('lang', 'ja')
    expect(sheet.getByText('まな.ぶ')).toHaveAttribute('lang', 'ja')
    expect(sheet.getByText('JLPT N5')).toBeVisible()
    expect(sheet.getByText('8 nét')).toBeVisible()
    expect(sheet.getByText(GAKU.meaning, { normalizer: (text) => text })).toBeVisible()

    await user.click(sei)
    expect(sei).toHaveAttribute('aria-pressed', 'true')
    expect(gaku).toHaveAttribute('aria-pressed', 'false')
    expect(sheet.getByRole('heading', { name: '生' })).toBeVisible()
    expect(sheet.getByText('SANH, SINH')).toBeVisible()
    expect(sheet.getByText('セイ').parentElement).toHaveTextContent('セイ ショウ')
    expect(sheet.getByText('い.きる').parentElement).toHaveTextContent('い.きる う.まれる')
    expect(sheet.getByText(SEI.meaning)).toBeVisible()
    expect(sheet.getByText('5 nét')).toBeVisible()
    expect(sheet.queryByText('ガク')).not.toBeInTheDocument()
    await user.click(gaku)
    expect(sheet.getByRole('heading', { name: '学' })).toBeVisible()
    expect(sheet.getByText('8 nét')).toBeVisible()
  })

  it('opens the native sections and keeps every field in source order as plain text', async () => {
    const { user, dialog } = await openSheet('学')
    await within(dialog).findByRole('heading', { name: '学' })

    async function expand(label: string) {
      const details = [...dialog.querySelectorAll('details')].find((section) =>
        section.querySelector('summary')?.textContent?.trim().startsWith(label),
      )
      expect(details).toBeDefined()
      expect(details).not.toHaveAttribute('open')
      await user.click(details!.querySelector('summary')!)
      expect(details).toHaveAttribute('open')
      return details!
    }

    const composition = await expand('Cấu tạo')
    const components = within(composition).getAllByRole('listitem')
    expect(components).toHaveLength(2)
    expect(components[0]).toHaveTextContent('子')
    expect(components[0]).toHaveTextContent('TỬ')
    expect(components[1]).toHaveTextContent(/^龸$/)

    const examples = await expand('Ví dụ')
    const exampleItems = within(examples).getAllByRole('listitem')
    expect(exampleItems).toHaveLength(GAKU.examples.length)
    GAKU.examples.forEach(({ word, reading, han_viet, meaning }, index) => {
      const example = within(exampleItems[index])
      expect(example.getByText(word)).toBeVisible()
      expect(example.getByText(reading)).toBeVisible()
      expect(example.getByText(han_viet)).toBeVisible()
      expect(example.getByText(meaning, { normalizer: (text) => text })).toBeVisible()
    })

    const comments = await expand('Bình luận')
    const commentItems = within(comments).getAllByRole('listitem')
    expect(commentItems).toHaveLength(GAKU.top_comments.length)
    GAKU.top_comments.forEach(({ username, like, dislike, content }, index) => {
      const comment = within(commentItems[index])
      expect(comment.getByText(username)).toBeVisible()
      expect(comment.getByText(`Thích ${like}`)).toBeVisible()
      expect(comment.getByText(`Không thích ${dislike}`)).toBeVisible()
      expect(comment.getByText(content, { normalizer: (text) => text })).toBeVisible()
    })
    expect(comments.querySelector('em')).toBeNull()
  })

  it('formats italic terms in a meaning without rendering arbitrary HTML', async () => {
    const meaning = 'VD: 校倉 (<i>azekura</i> - nhà kho bằng gỗ ghép)\n<i>ken</i> <em>giữ nguyên</em>'
    loadKanjiDict.mockResolvedValueOnce(new Map([['校', { ...GAKU, kanji: '校', meaning }]]))
    const { dialog } = await openSheet('校')
    const term = await within(dialog).findByText('azekura')
    expect(term.tagName).toBe('I')
    expect(term.parentElement?.textContent).toBe('VD: 校倉 (azekura - nhà kho bằng gỗ ghép)\nken <em>giữ nguyên</em>')
    expect(dialog.querySelector('em')).toBeNull()
  })

  it('labels English meanings and omits missing fields for supplemental kanji', async () => {
    const extra: KanjiEntry = {
      source: 'kanjidic2', kanji: '嘘', level: null, stroke_count: '14',
      han_viet: 'HƯ', onyomi: 'キョ コ', kunyomi: 'うそ ふ.く', meaning: 'lie\nfalsehood',
      composition: [], examples: [], top_comments: [],
    }
    loadKanjiDict.mockResolvedValueOnce(new Map([[extra.kanji, extra]]))
    const { dialog } = await openSheet('嘘')
    const sheet = within(dialog)
    expect(await sheet.findByText('HƯ')).toBeVisible()
    expect(sheet.getByText('Nghĩa tiếng Anh')).toBeVisible()
    expect(sheet.getByText('lie, falsehood')).toHaveAttribute('lang', 'en')
    expect(sheet.getByText('14 nét')).toBeVisible()
    expect(sheet.queryByText(/JLPT/)).toBeNull()
    expect(dialog.querySelector('details')).toBeNull()
  })

  it('says "Chưa có dữ liệu cho chữ này" for a kanji the dictionary lacks', async () => {
    const { user, dialog } = await openSheet('学龘')
    const sheet = within(dialog)
    await user.click(await sheet.findByRole('button', { name: /龘/ }))
    expect(sheet.getByRole('heading', { name: '龘' })).toBeVisible()
    expect(sheet.getByText('Chưa có dữ liệu cho chữ này')).toBeVisible()
  })

  it('shows the available fields when readings and detail sections are empty', async () => {
    loadKanjiDict.mockResolvedValueOnce(new Map([[SEI.kanji, { ...SEI, level: '1', onyomi: null, kunyomi: null }]]))
    const { dialog } = await openSheet('生')
    const sheet = within(dialog)
    expect(await sheet.findByText('JLPT N1')).toBeVisible()
    expect(sheet.getByText('SANH, SINH')).toBeVisible()
    expect(sheet.queryByText('On', { exact: true })).not.toBeInTheDocument()
    expect(sheet.queryByText('Kun', { exact: true })).not.toBeInTheDocument()
    expect(dialog.querySelector('details')).toBeNull()
  })

  it('on a load failure says so and "Thử lại" loads again', async () => {
    loadKanjiDict.mockRejectedValueOnce(new Error('Không tải được dữ liệu Hán tự (HTTP 404)'))
    const { user, dialog } = await openSheet('学')
    expect(await within(dialog).findByText(/Không tải được dữ liệu Hán tự/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Thử lại' }))
    expect(await within(dialog).findByText('HỌC')).toBeInTheDocument()
    expect(loadKanjiDict).toHaveBeenCalledTimes(2)
  })

  it('Esc closes it and gives focus back to the opener', async () => {
    const { user } = await openSheet('学')
    await screen.findByText('HỌC')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mở' })).toHaveFocus()
  })
})

describe('KanjiButton', () => {
  it('is hidden for a face without kanji', () => {
    render(<KanjiButton text="がくせい · học sinh" onOpen={() => {}} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('opens the lookup for the whole face', async () => {
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<KanjiButton text="学生" onOpen={onOpen} />)
    await user.click(screen.getByRole('button', { name: 'Tra các chữ Hán trên thẻ' }))
    expect(onOpen).toHaveBeenCalledWith('学生')
  })
})
