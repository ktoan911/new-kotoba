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

const DICT = new Map<string, KanjiEntry>([
  ['学', { char: '学', hanViet: ['học'], on: ['ガク'], kun: ['まな.ぶ'], meanings: ['study', 'learning', 'science'], strokes: 8 }],
  ['生', { char: '生', hanViet: ['sinh', 'sanh'], on: ['セイ', 'ショウ'], kun: ['い.きる', 'う.まれる'], meanings: ['life'], strokes: 5 }],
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

  it('shows each kanji: big char in Japanese, Hán Việt in capitals, On, Kun, meanings and strokes', async () => {
    const { dialog } = await openSheet('学生です')
    const items = await within(dialog).findAllByRole('listitem')
    expect(items).toHaveLength(2)

    const gaku = items[0]
    const char = within(gaku).getByRole('heading', { name: '学' })
    expect(char).toHaveAttribute('lang', 'ja')
    expect(gaku).toHaveTextContent('HỌC')
    expect(within(gaku).getByText('ガク')).toHaveAttribute('lang', 'ja')
    expect(within(gaku).getByText('まな.ぶ')).toHaveAttribute('lang', 'ja')
    expect(within(gaku).getByText('On')).toBeInTheDocument()
    expect(within(gaku).getByText('Kun')).toBeInTheDocument()
    expect(within(gaku).getByText('study, learning, science')).toBeInTheDocument()
    expect(within(gaku).getByText('8 nét')).toBeInTheDocument()

    expect(items[1]).toHaveTextContent('SINH, SANH')
    expect(within(items[1]).getByText('ショウ')).toBeInTheDocument()
    expect(within(items[1]).getByText('5 nét')).toBeInTheDocument()
  })

  it('says "Chưa có dữ liệu cho chữ này" for a kanji the dictionary lacks', async () => {
    const { dialog } = await openSheet('学鬱')
    const items = await within(dialog).findAllByRole('listitem')
    expect(within(items[1]).getByRole('heading', { name: '鬱' })).toBeInTheDocument()
    expect(items[1]).toHaveTextContent('Chưa có dữ liệu cho chữ này')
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
