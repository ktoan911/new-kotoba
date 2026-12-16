import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { setStarred } from '../../db/starred'
import { clearUndo } from '../../db/study'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import BrowsePage from '../browse/BrowsePage'
import DeckEditorPage from '../deck/DeckEditorPage'
import DecksPage from '../deck/DecksPage'
import StudyPage from './StudyPage'

let d: KotobaDB

function Where() {
  const { pathname, search } = useLocation()
  return <p>Trang {pathname + search}</p>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<StudyPage />} />
        <Route path="/decks/:id" element={<DecksPage />} />
        <Route path="/decks/:id/edit" element={<DeckEditorPage />} />
        <Route path="/flashcards/:deckId" element={<BrowsePage />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <Toaster />
    </MemoryRouter>,
  )
}

const card = () => screen.getByRole('group', { name: /^Thẻ: mặt/ })
const starred = async () => (await d.notes.where('starredAt').above(0).toArray()).map((n) => n.front).sort()

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  clearUndo()
  toast.clear()
  await d.decks.bulkAdd([
    { id: 'n2', name: 'N2', archived: false, createdAt: 0 },
    { id: 'n3', name: 'N3', archived: false, createdAt: 0 },
  ])
  await addNote(d, 'n2', { front: '潰す', back: 'つぶす' }, 1)
  await addNote(d, 'n2', { front: '粗末', back: 'そまつ' }, 2)
  await addNote(d, 'n3', { front: '迷い', back: 'まよい' }, 3)
})

describe('☆ Gắn sao', () => {
  it('stars the card on screen in Học without flipping or grading it, and takes the star off again', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await screen.findByText('潰す')
    const star = within(card()).getByRole('button', { name: 'Gắn sao' })
    // StarButton is disabled until its own IndexedDB query resolves, even when the card is visible.
    await waitFor(() => expect(star).toBeEnabled())
    expect(star).toHaveAttribute('aria-pressed', 'false')
    await user.click(star)
    await waitFor(() => expect(star).toHaveAttribute('aria-pressed', 'true'))
    expect(await starred()).toEqual(['潰す'])
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    await user.click(star)
    await waitFor(() => expect(star).toHaveAttribute('aria-pressed', 'false'))
    expect(await starred()).toEqual([])
  })

  it('stars a card in Lật thẻ, and the star switch shows only starred cards', async () => {
    const user = userEvent.setup()
    renderAt('/flashcards/n2')
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Tiếp/ }))
    const star = within(card()).getByRole('button', { name: 'Gắn sao' })
    await waitFor(() => expect(star).toBeEnabled())
    await user.click(star)
    await waitFor(async () => expect(await starred()).toEqual(['粗末']))
    await user.click(screen.getByRole('button', { name: 'Chỉ thẻ gắn sao' }))
    expect(await screen.findByText('1 / 1')).toBeInTheDocument()
    expect(within(card()).getAllByText('粗末').length).toBeGreaterThan(0)
  })

  it('stars a row in Sửa thẻ, and Kho từ filters the starred words', async () => {
    Element.prototype.scrollIntoView ??= () => {}
    const user = userEvent.setup()
    const view = renderAt('/decks/n2/edit')
    const star = await screen.findByRole('button', { name: 'Gắn sao thẻ 2' })
    await waitFor(() => expect(star).toBeEnabled())
    await user.click(star)
    await waitFor(async () => expect(await starred()).toEqual(['粗末']))
    view.unmount()

    // jsdom has no layout: give the word table's scroll box a height, as the stylesheet does.
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
    renderAt('/decks/n2')
    await screen.findByText('潰す')
    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'starred')
    await waitFor(() => expect(screen.queryByText('潰す')).not.toBeInTheDocument())
    expect(screen.getByText('粗末')).toBeInTheDocument()
    expect(screen.getByText('(gắn sao)')).toBeInTheDocument()
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
  })

  it('Lật thẻ with no starred card says how to star one', async () => {
    renderAt('/flashcards/n2?starred')
    expect(await screen.findByText('Chưa có thẻ gắn sao')).toBeInTheDocument()
  })
})

describe('Chỉ học từ gắn sao', () => {
  it('is set per deck from Kho từ; Học then shows only that deck’s starred words, and the banner turns it off', async () => {
    const notes = (await d.notes.toArray()).sort((a, b) => a.createdAt - b.createdAt)
    await setStarred(d, notes[1].id, true) // 粗末 in N2
    const user = userEvent.setup()
    const view = renderAt('/decks/n2')

    await user.click(await screen.findByRole('button', { name: /Gắn sao \(1\)/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Từ gắn sao — N2' })
    expect(within(dialog).getByText('Tập này có 1 từ gắn sao.')).toBeInTheDocument()
    await user.selectOptions(within(dialog).getByLabelText('Chỉ học từ gắn sao trong'), '2')
    await user.click(within(dialog).getByRole('button', { name: 'Chỉ học từ gắn sao' }))
    expect(await screen.findByText(/Chỉ học từ gắn sao đến hết ngày/)).toBeInTheDocument()
    expect((await d.decks.get('n2'))?.starredOnlyUntil).toBeGreaterThan(Date.now())
    view.unmount()

    renderAt('/')
    expect(await screen.findByText(/Tập "N2" chỉ học từ gắn sao/)).toBeInTheDocument()
    // N2 gives only 粗末 (the starred one); N3 is untouched.
    const seen = new Set<string>()
    for (let i = 0; i < 2; i++) {
      await waitFor(() => expect(card()).toBeInTheDocument())
      seen.add(card().querySelector('.card-text')?.textContent ?? '')
      await user.click(screen.getByRole('button', { name: /^Đã thuộc/ }))
    }
    expect(seen).toEqual(new Set(['粗末', '迷い']))

    await user.click(screen.getByRole('button', { name: 'Học lại mọi từ' }))
    await waitFor(async () => expect(await d.decks.get('n2')).not.toHaveProperty('starredOnlyUntil'))
    expect(await screen.findByText('潰す')).toBeInTheDocument()
  })

  it('cannot be turned on for a deck without stars', async () => {
    const user = userEvent.setup()
    renderAt('/decks/n3')
    await user.click(await screen.findByRole('button', { name: 'Gắn sao' }))
    const dialog = await screen.findByRole('dialog', { name: 'Từ gắn sao — N3' })
    expect(within(dialog).getByText(/chưa có từ nào gắn sao/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Chỉ học từ gắn sao' })).toBeDisabled()
  })
})
