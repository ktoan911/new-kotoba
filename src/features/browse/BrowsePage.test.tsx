import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { saveSettings } from '../../db/settings'
import { newId } from '../../lib/ids'
import * as shuffleLib from '../../lib/shuffle'
import type { KanjiEntry } from '../../lib/kanji/dict'
import BrowsePage from './BrowsePage'

vi.mock('../../lib/kanji/dict', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/kanji/dict')>()),
  loadKanjiDict: async () =>
    new Map<string, KanjiEntry>([
      ['水', {
        source: 'mazii',
        kanji: '水',
        level: '5',
        han_viet: 'THỦY',
        onyomi: 'スイ',
        kunyomi: 'みず みず-',
        meaning: 'vùng nước; biển, sông',
        stroke_count: '4',
        composition: [],
        examples: [],
        top_comments: [],
      }],
    ]),
}))

let d: KotobaDB

function renderPage(path = '/flashcards/a') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/flashcards" element={<BrowsePage />} />
        <Route path="/flashcards/:deckId" element={<BrowsePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const card = () => screen.getByRole('group', { name: /^Thẻ: mặt/ })
const counter = () => screen.getByLabelText(/^Thẻ \d+ trên/)

async function fill(n: number) {
  await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
  for (let i = 1; i <= n; i++) await addNote(d, 'a', { front: `từ${i}`, back: `nghĩa${i}` }, i)
}

beforeEach(() => {
  d = createDb(`t-${newId()}`)
  setDb(d)
})

describe('BrowsePage', () => {
  it('shows "1 / N" and the front; -> and the next button advance and reset to the front', async () => {
    await fill(3)
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('1 / 3')).toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    await user.keyboard(' ')
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    await user.keyboard('{ArrowRight}')
    expect(counter()).toHaveTextContent('2 / 3')
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    await user.click(screen.getByRole('button', { name: /Tiếp/ }))
    expect(counter()).toHaveTextContent('3 / 3')
    expect(screen.getByRole('button', { name: /Tiếp/ })).toBeDisabled()
    await user.keyboard('{ArrowLeft}')
    expect(counter()).toHaveTextContent('2 / 3')
    await user.click(screen.getByRole('button', { name: /Trước/ }))
    expect(counter()).toHaveTextContent('1 / 3')
    expect(screen.getByRole('button', { name: /Trước/ })).toBeDisabled()
  })

  it('Space flips both ways', async () => {
    await fill(2)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('1 / 2')
    await user.keyboard(' ')
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    await user.keyboard(' ')
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('with showBackFirst a new card starts on the back', async () => {
    await fill(2)
    await saveSettings(d, { showBackFirst: true })
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('1 / 2')
    await waitFor(() => expect(screen.getByText('nghĩa1')).toBeVisible())
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    await user.keyboard('{ArrowRight}')
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    await user.keyboard(' ')
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('shortcuts are ignored while a text field has focus', async () => {
    await fill(2)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('1 / 2')
    const input = document.createElement('input')
    document.body.append(input)
    input.focus()
    await user.keyboard('{ArrowRight} ')
    expect(counter()).toHaveTextContent('1 / 2')
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    input.remove()
  })

  it('the shuffle toggle reorders, returns to 1, and switches back to the original order', async () => {
    await fill(3)
    vi.spyOn(shuffleLib, 'shuffle').mockImplementation((xs) => [...xs].reverse())
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('1 / 3')
    await user.keyboard('{ArrowRight}')
    const first = () => card().querySelector('.fc-face-front .card-text')
    expect(first()).toHaveTextContent('từ2')
    await user.click(screen.getByRole('button', { name: 'Trộn thẻ' }))
    expect(counter()).toHaveTextContent('1 / 3')
    expect(first()).toHaveTextContent('từ3')
    await user.click(screen.getByRole('button', { name: 'Trộn thẻ' }))
    expect(first()).toHaveTextContent('từ1')
    vi.restoreAllMocks()
  })

  it('an empty deck shows an empty state linking to the import', async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    renderPage()
    expect(await screen.findByText('Chưa có thẻ để lật')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nhập thẻ' })).toHaveAttribute('href', '/import')
  })

  it('without a deck id it browses the selected decks', async () => {
    await fill(2)
    renderPage('/flashcards')
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
  })

  it('writes no review log and leaves the schedule alone', async () => {
    await fill(2)
    const before = await d.cards.toArray()
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('1 / 2')
    await user.keyboard(' {ArrowRight} {ArrowLeft}')
    fireEvent.click(card())
    expect(await d.reviewLogs.count()).toBe(0)
    expect(await d.cards.toArray()).toEqual(before)
  })

  it('the 漢 button looks up the shown face; while the sheet is open ←, → and Space do nothing', async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    await addNote(d, 'a', { front: '水', back: 'みず · nước' }, 1)
    await addNote(d, 'a', { front: 'ねこ', back: 'con mèo' }, 2)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('1 / 2')
    await user.click(within(card()).getByRole('button', { name: 'Tra các chữ Hán trên thẻ' }))
    const sheet = screen.getByRole('dialog', { name: 'Tra Hán tự' })
    expect(await within(sheet).findByText('THỦY')).toBeVisible()
    expect(within(sheet).getByText('vùng nước; biển, sông')).toBeVisible()
    await user.keyboard('{ArrowRight} {ArrowLeft}')
    expect(counter()).toHaveTextContent('1 / 2')
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    await user.keyboard('{Escape}')
    await user.keyboard('{ArrowRight}')
    expect(counter()).toHaveTextContent('2 / 2')
    expect(within(card()).queryByRole('button', { name: 'Tra các chữ Hán trên thẻ' })).not.toBeInTheDocument()
  })
})
