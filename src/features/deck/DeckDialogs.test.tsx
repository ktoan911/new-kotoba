import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { listDecksWithCounts, type DeckWithCounts } from '../../db/decks'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import Toaster from '../../ui/Toast'
import { toast } from '../../ui/toast-store'
import { DeckFormDialog, DeleteDeckDialog, MergeDeckDialog, NewPerDayDialog } from './DeckDialogs'

let d: KotobaDB

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  toast.clear()
  await d.decks.bulkAdd([
    { id: 'a', name: 'N3', archived: false, createdAt: 0 },
    { id: 'a1', name: 'Bài 5', parentId: 'a', archived: false, createdAt: 0 },
    { id: 'b', name: 'N4', archived: false, createdAt: 0 },
  ])
  await addNote(d, 'a', { word: '勉強', reading: 'べんきょう', meaning: 'học tập', tags: [], examples: [] })
  await addNote(d, 'a1', { word: '水', reading: 'みず', meaning: 'nước', tags: [], examples: [] })
})

async function decks(): Promise<{ all: DeckWithCounts[]; byId: (id: string) => DeckWithCounts }> {
  const all = await listDecksWithCounts(d)
  return { all, byId: (id) => all.find((x) => x.id === id)! }
}

describe('DeleteDeckDialog', () => {
  it('offers "Xóa luôn các từ" or "Chuyển các từ sang tập…"; moving needs a target before Xác nhận', async () => {
    const user = userEvent.setup()
    const { all, byId } = await decks()
    render(<DeleteDeckDialog deck={byId('a')} decks={all} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Xóa tập "N3"?' })
    const confirm = within(dialog).getByRole('button', { name: 'Xác nhận' })
    expect(within(dialog).getByRole('radio', { name: 'Xóa luôn các từ' })).toBeInTheDocument()
    expect(confirm).toBeDisabled()

    await user.click(within(dialog).getByRole('radio', { name: 'Chuyển các từ sang tập…' }))
    expect(confirm).toBeDisabled()

    const target = within(dialog).getByLabelText('Tập nhận các từ')
    // The deck being deleted and its subdecks cannot receive the words.
    expect(within(target).queryByRole('option', { name: 'N3' })).not.toBeInTheDocument()
    expect(within(target).queryByRole('option', { name: 'N3 › Bài 5' })).not.toBeInTheDocument()
    await user.selectOptions(target, 'N4')
    expect(confirm).toBeEnabled()

    await user.click(within(dialog).getByRole('radio', { name: 'Xóa luôn các từ' }))
    expect(confirm).toBeEnabled()
  })

  it('moving keeps the words (with their cards) in the target and deletes the subtree', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { all, byId } = await decks()
    render(
      <>
        <DeleteDeckDialog deck={byId('a')} decks={all} onClose={onClose} />
        <Toaster />
      </>,
    )
    const cards = await d.cards.count()
    await user.click(screen.getByRole('radio', { name: 'Chuyển các từ sang tập…' }))
    await user.selectOptions(screen.getByLabelText('Tập nhận các từ'), 'N4')
    await user.click(screen.getByRole('button', { name: 'Xác nhận' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect((await d.decks.toArray()).map((x) => x.id)).toEqual(['b'])
    expect((await d.notes.toArray()).every((n) => n.deckId === 'b')).toBe(true)
    expect(await d.cards.count()).toBe(cards)
    expect(await screen.findByText('Đã xóa tập "N3"')).toBeInTheDocument()
  })

  it('"Xóa luôn các từ" deletes the words of the whole subtree', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { all, byId } = await decks()
    render(<DeleteDeckDialog deck={byId('a')} decks={all} onClose={onClose} />)
    await user.click(screen.getByRole('radio', { name: 'Xóa luôn các từ' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(await d.notes.count()).toBe(0)
    expect(await d.cards.count()).toBe(0)
  })
})

describe('DeckFormDialog', () => {
  it('creates a deck under a parent, with description and colour; the name is required', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    const { all } = await decks()
    render(<DeckFormDialog decks={all} onClose={() => {}} onSaved={onDone} />)
    const dialog = screen.getByRole('dialog', { name: 'Tạo tập mới' })

    await user.click(within(dialog).getByRole('button', { name: 'Tạo tập' }))
    expect(within(dialog).getByText('Hãy nhập tên tập.')).toBeInTheDocument()
    expect(await d.decks.count()).toBe(3)

    await user.type(within(dialog).getByLabelText('Tên tập'), 'Bài 6')
    await user.selectOptions(within(dialog).getByLabelText('Tập cha'), 'N3')
    await user.type(within(dialog).getByLabelText('Mô tả'), 'Từ bài 6')
    await user.click(within(dialog).getByRole('radio', { name: 'Đỏ son' }))
    await user.click(within(dialog).getByRole('button', { name: 'Tạo tập' }))

    await waitFor(() => expect(onDone).toHaveBeenCalled())
    const created = (await d.decks.toArray()).find((x) => x.name === 'Bài 6')
    expect(created).toMatchObject({ parentId: 'a', description: 'Từ bài 6', color: '#cf3b26' })
    expect(onDone).toHaveBeenCalledWith(created!.id)
  })

  it('edits name, description and colour; the parent list leaves out the deck and its subdecks', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { all, byId } = await decks()
    render(<DeckFormDialog deck={byId('a')} decks={all} onClose={onClose} />)
    const dialog = screen.getByRole('dialog', { name: 'Sửa tập "N3"' })
    const parent = within(dialog).getByLabelText('Tập cha')
    expect(within(parent).queryByRole('option', { name: 'N3' })).not.toBeInTheDocument()
    expect(within(parent).queryByRole('option', { name: 'N3 › Bài 5' })).not.toBeInTheDocument()

    const name = within(dialog).getByLabelText('Tên tập')
    await user.clear(name)
    await user.type(name, 'JLPT N3')
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect((await d.decks.get('a'))?.name).toBe('JLPT N3')
  })

  it('shows the database error in the dialog (a name with ›)', async () => {
    const user = userEvent.setup()
    const { all } = await decks()
    render(<DeckFormDialog decks={all} onClose={() => {}} />)
    await user.type(screen.getByLabelText('Tên tập'), 'A › B')
    await user.click(screen.getByRole('button', { name: 'Tạo tập' }))
    expect(await screen.findByText('Tên tập không được chứa dấu ›.')).toBeInTheDocument()
  })
})

describe('NewPerDayDialog', () => {
  it('sets a per-deck limit and clears it back to the global setting', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { byId } = await decks()
    const { unmount } = render(<NewPerDayDialog deck={byId('b')} onClose={onClose} />)
    await user.type(screen.getByLabelText('Số từ mới mỗi ngày'), '15')
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect((await d.decks.get('b'))?.newPerDay).toBe(15)
    unmount()

    const fresh = await decks()
    render(<NewPerDayDialog deck={fresh.byId('b')} onClose={onClose} />)
    await user.clear(screen.getByLabelText('Số từ mới mỗi ngày'))
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2))
    expect((await d.decks.get('b'))?.newPerDay).toBeUndefined()
  })

  it('refuses a number outside 0–999', async () => {
    const user = userEvent.setup()
    const { byId } = await decks()
    render(<NewPerDayDialog deck={byId('b')} onClose={() => {}} />)
    await user.type(screen.getByLabelText('Số từ mới mỗi ngày'), '1000')
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    expect(screen.getByText('Hãy nhập số nguyên từ 0 đến 999, hoặc để trống.')).toBeInTheDocument()
  })
})

describe('MergeDeckDialog', () => {
  it('merges the deck into the chosen one', async () => {
    const user = userEvent.setup()
    const onMerged = vi.fn()
    const { all, byId } = await decks()
    render(<MergeDeckDialog deck={byId('b')} decks={all} onClose={() => {}} onMerged={onMerged} />)
    const dialog = screen.getByRole('dialog', { name: 'Gộp tập "N4" vào…' })
    const merge = within(dialog).getByRole('button', { name: 'Gộp' })
    expect(merge).toBeDisabled()
    await user.selectOptions(within(dialog).getByLabelText('Tập đích'), 'N3 › Bài 5')
    await user.click(merge)
    await waitFor(() => expect(onMerged).toHaveBeenCalledWith('a1'))
    expect(await d.decks.get('b')).toBeUndefined()
  })
})
