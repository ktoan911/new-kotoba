import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import DeckEditorPage from './DeckEditorPage'

let d: KotobaDB

function renderAt(path = '/decks/a/edit') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/decks/:id/edit" element={<DeckEditorPage />} />
      </Routes>
      <Toaster />
    </MemoryRouter>,
  )
}

const row = (name: string) => screen.getByRole('listitem', { name })
const front = (name: string) => within(row(name)).getByRole('textbox', { name: 'Mặt trước' })
const back = (name: string) => within(row(name)).getByRole('textbox', { name: 'Mặt sau' })
const notesOf = async () => (await d.notes.where('deckId').equals('a').sortBy('createdAt')).map((n) => [n.front, n.back])

beforeEach(async () => {
  // jsdom has no layout, so no scrolling.
  Element.prototype.scrollIntoView = () => {}
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
  await d.decks.bulkAdd([
    { id: 'a', name: 'N2', archived: false, createdAt: 0 },
    { id: 'b', name: 'Khác', archived: false, createdAt: 0 },
  ])
  await addNote(d, 'a', { front: '潰す', back: 'つぶす' }, 1)
  await addNote(d, 'a', { front: '粗末', back: 'そまつ' }, 2)
  await addNote(d, 'b', { front: '猫', back: 'ねこ' }, 3)
})

describe('DeckEditorPage', () => {
  it("lists the deck's cards numbered in the order they were added, then an empty row", async () => {
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Sửa thẻ' })).toBeInTheDocument()
    expect(screen.getByText('N2 · 2 thẻ')).toBeInTheDocument()
    const rows = within(screen.getByRole('list', { name: 'Các thẻ của tập N2' })).getAllByRole('listitem')
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['Thẻ 1', 'Thẻ 2', 'Thẻ mới'])
    expect(front('Thẻ 1')).toHaveValue('潰す')
    expect(back('Thẻ 2')).toHaveValue('そまつ')
    expect(front('Thẻ 1')).toHaveAttribute('lang', 'ja')
    expect(front('Thẻ mới')).toHaveValue('')
    expect(screen.queryByText('猫')).not.toBeInTheDocument()
  })

  it('adds cards one after another from the empty row: Enter moves to the back, Enter again saves', async () => {
    const user = userEvent.setup()
    renderAt()
    await screen.findByRole('heading', { name: 'Sửa thẻ' })
    await user.click(front('Thẻ mới'))
    await user.keyboard('一方{Enter}')
    expect(back('Thẻ mới')).toHaveFocus()
    await user.keyboard('いっぽう{Shift>}{Enter}{/Shift}mặt khác{Enter}')
    await waitFor(async () =>
      expect(await notesOf()).toEqual([
        ['潰す', 'つぶす'],
        ['粗末', 'そまつ'],
        ['一方', 'いっぽう\nmặt khác'],
      ]),
    )
    expect(await screen.findByRole('listitem', { name: 'Thẻ 3' })).toBeInTheDocument()
    expect(front('Thẻ mới')).toHaveValue('')
    expect(front('Thẻ mới')).toHaveFocus()

    await user.keyboard('一人前{Enter}いちにんまえ{Enter}')
    await waitFor(async () => expect(await notesOf()).toHaveLength(4))
  })

  it('saves an edited card when focus leaves it, and keeps its progress', async () => {
    const user = userEvent.setup()
    renderAt()
    const card = await d.cards.toCollection().first()
    await user.click(await screen.findByDisplayValue('つぶす'))
    await user.keyboard(', giết, làm mất')
    await user.click(front('Thẻ 2'))
    await waitFor(async () => expect((await notesOf())[0]).toEqual(['潰す', 'つぶす, giết, làm mất']))
    expect(await d.cards.get(card!.id)).toEqual(card)
  })

  it('does not save a card with an empty face and says so', async () => {
    const user = userEvent.setup()
    renderAt()
    await user.clear(await screen.findByDisplayValue('そまつ'))
    await user.click(front('Thẻ 1'))
    expect(await within(row('Thẻ 2')).findByRole('alert')).toHaveTextContent('Cần cả hai mặt. Thẻ này chưa được lưu.')
    expect(back('Thẻ 2')).toHaveAttribute('aria-invalid', 'true')
    expect((await notesOf())[1]).toEqual(['粗末', 'そまつ'])

    await user.click(front('Thẻ mới'))
    await user.keyboard('一方')
    await user.click(front('Thẻ 1'))
    expect(await within(row('Thẻ mới')).findByRole('alert')).toBeInTheDocument()
    expect(await notesOf()).toHaveLength(2)
  })

  it('deletes a card, and "Hoàn tác" brings it back', async () => {
    const user = userEvent.setup()
    renderAt()
    await user.click(await screen.findByRole('button', { name: 'Xóa thẻ 1' }))
    await waitFor(async () => expect(await notesOf()).toEqual([['粗末', 'そまつ']]))
    await user.click(await screen.findByRole('button', { name: 'Hoàn tác' }))
    await waitFor(async () => expect(await notesOf()).toHaveLength(2))
    expect(await screen.findByDisplayValue('潰す')).toBeInTheDocument()
  })

  it('?add opens with the caret in the empty row', async () => {
    renderAt('/decks/a/edit?add')
    await waitFor(() => expect(front('Thẻ mới')).toHaveFocus())
  })

  it('dòng thẻ mới báo từ đã có ở tập khác; thẻ cũ không tự báo', async () => {
    const user = userEvent.setup()
    renderAt()
    await screen.findByRole('heading', { name: 'Sửa thẻ' })
    expect(screen.queryByText('Từ này đã có trong Kho từ:')).not.toBeInTheDocument()
    await user.type(front('Thẻ mới'), '猫')
    expect(await within(row('Thẻ mới')).findByText('Từ này đã có trong Kho từ:')).toBeInTheDocument()
    expect(row('Thẻ mới')).toHaveTextContent('Tập Khác: ねこ')
  })

  it('says so when the deck does not exist', async () => {
    renderAt('/decks/zzz/edit')
    expect(await screen.findByText('Không tìm thấy tập')).toBeInTheDocument()
  })
})
