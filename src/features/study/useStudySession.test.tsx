import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useSessionDueCount } from '../../hooks/sessionDueCount'
import { toast } from '../../ui/toast-store'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { saveSettings } from '../../db/settings'
import { clearUndo, undoDepth } from '../../db/study'
import { newId } from '../../lib/ids'
import { useStudySession } from './useStudySession'

let d: KotobaDB

const word = (w: string) => ({ front: w, back: `nghĩa ${w}` })

async function startSession() {
  await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
  await addNote(d, 'a', word('いぬ'))
  await addNote(d, 'a', word('ねこ'))
  const hook = renderHook(() => useStudySession())
  await waitFor(() => expect(hook.result.current.card).toBeDefined())
  act(() => hook.result.current.flip())
  return hook
}

describe('useStudySession', () => {
  beforeEach(() => {
    d = createDb(`t-${newId()}`)
    setDb(d)
    clearUndo()
  })

  // A click or key handler rendered before the reload committed still holds the old card: grading
  // through it must not grade that card a second time.
  it('rate từ handler cũ (thẻ đã chấm) bị bỏ qua', async () => {
    const { result } = await startSession()
    const first = result.current.card!.id
    const staleRate = result.current.rate

    await act(() => staleRate(3))
    await waitFor(() => expect(result.current.card?.id).not.toBe(first))
    await act(() => staleRate(3))

    expect(await d.reviewLogs.count()).toBe(1)
    expect((await d.cards.get(first))!.fsrs.reps).toBe(1)
  })

  it('rate từ handler cũ sau khi hoàn tác bị bỏ qua', async () => {
    const { result } = await startSession()
    await act(() => result.current.rate(3))
    await waitFor(() => expect(result.current.counts.new).toBe(1))
    act(() => result.current.flip())
    const staleRate = result.current.rate

    await act(() => result.current.undo())
    await waitFor(() => expect(result.current.counts.new).toBe(2))
    await act(() => staleRate(3))

    expect(await d.reviewLogs.count()).toBe(0)
  })
  it('undo từ handler cũ chỉ hoàn tác một lượt dù bấm hai lần', async () => {
    const { result } = await startSession()
    await act(() => result.current.rate(4))
    await waitFor(() => expect(result.current.counts.new).toBe(1))
    act(() => result.current.flip())
    await act(() => result.current.rate(4))
    await waitFor(() => expect(result.current.done).toBe(true))
    expect(undoDepth()).toBe(2)
    const staleUndo = result.current.undo

    await act(() => staleUndo())
    await act(() => staleUndo())

    expect(await d.reviewLogs.count()).toBe(1)
    expect(undoDepth()).toBe(1)
  })

  // Spec §9: grading answers in under 50 ms, whatever the size of the store.
  it('shows the next card at once, before the grade is written; the write and one rebuild follow', async () => {
    const { result } = await startSession()
    const first = result.current.card!.id
    let pending!: Promise<void>
    act(() => {
      pending = result.current.rate(3)
    })
    expect(result.current.card?.id).not.toBe(first)
    expect(result.current.flipped).toBe(false)
    expect(result.current.counts.new).toBe(1)
    expect(result.current.canUndo).toBe(true)
    expect(await d.reviewLogs.count()).toBe(0)
    await act(() => pending)
    expect(await d.reviewLogs.count()).toBe(1)
    expect(result.current.counts.new).toBe(1)
  })

  it('the rebuild after a grade keeps the card on screen, flipped, when it is still due', async () => {
    const { result } = await startSession()
    let pending!: Promise<void>
    act(() => {
      pending = result.current.rate(3)
    })
    const second = result.current.card!.id
    act(() => result.current.flip())
    await act(() => pending)
    expect(result.current.card?.id).toBe(second)
    expect(result.current.flipped).toBe(true)
  })

  it('a grade shows the next review at once, and the counts follow', async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    const n1 = await addNote(d, 'a', word('いぬ'))
    const n2 = await addNote(d, 'a', word('ねこ'))
    // Both cards are reviews due now, いぬ first.
    for (const c of await d.cards.toArray()) {
      const order = c.noteId === n1.id ? 0 : 10
      const reviewed = Date.now() - 4 * 86_400_000
      const fsrs = { ...c.fsrs, state: 2 as const, reps: 3, stability: 5, difficulty: 5, scheduled_days: 3 }
      await d.cards.update(c.id, { fsrs: { ...fsrs, last_review: reviewed, due: Date.now() - 60_000 + order } })
    }
    // Reviews by due time here (no mixing).
    await saveSettings(d, { shuffleReviews: false })
    const { result } = renderHook(() => useStudySession())
    await waitFor(() => expect(result.current.card?.noteId).toBe(n1.id))
    expect(result.current.counts.review).toBe(2)
    act(() => result.current.flip())
    let pending!: Promise<void>
    act(() => {
      pending = result.current.rate(3)
    })
    expect(result.current.card?.noteId).toBe(n2.id)
    expect(result.current.counts.review).toBe(1)
    await act(() => pending)
    expect(result.current.card?.noteId).toBe(n2.id)
    expect(result.current.counts.review).toBe(1)
  })

  it('a grade that cannot be written shows a message and the queue from the DB, and grading goes on', async () => {
    const { result } = await startSession()
    const first = result.current.card!
    await d.cards.delete(first.id) // the write will not find the card
    const shown = vi.spyOn(toast, 'show')
    await act(() => result.current.rate(3))
    expect(shown).toHaveBeenCalledWith({ message: 'Không lưu được lượt chấm. Hãy thử lại.' })
    await waitFor(() => expect(result.current.card).toBeDefined())
    expect(result.current.card?.id).not.toBe(first.id)
    act(() => result.current.flip())
    await act(() => result.current.rate(3))
    expect(await d.reviewLogs.count()).toBe(1)
    shown.mockRestore()
  })

  it('flip turns the card back and forth as often as wanted', async () => {
    const { result } = await startSession()
    expect(result.current.flipped).toBe(true)
    act(() => result.current.flip())
    expect(result.current.flipped).toBe(false)
    act(() => result.current.flip())
    act(() => result.current.flip())
    expect(result.current.flipped).toBe(false)
  })

  it('unseenNew counts the new cards that the daily limit left out', async () => {
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    for (const w of ['いぬ', 'ねこ', 'とり']) await addNote(d, 'a', word(w))
    await saveSettings(d, { newPerDay: 1 })
    const { result } = renderHook(() => useStudySession())
    await waitFor(() => expect(result.current.counts.new).toBe(1))
    expect(result.current.unseenNew).toBe(2)
  })

  it('publishes its count for the nav badge while open, and stops when closed', async () => {
    const badge = renderHook(() => useSessionDueCount())
    const session = await startSession()
    await waitFor(() => expect(badge.result.current).toBe(2))
    act(() => {
      void session.result.current.rate(3)
    })
    expect(badge.result.current).toBe(1)
    await waitFor(async () => expect(await d.reviewLogs.count()).toBe(1))
    session.unmount()
    expect(badge.result.current).toBeUndefined()
  })
})
