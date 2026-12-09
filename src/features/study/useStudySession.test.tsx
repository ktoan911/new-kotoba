import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { clearUndo, undoDepth } from '../../db/study'
import { newId } from '../../lib/ids'
import { useStudySession } from './useStudySession'

let d: KotobaDB

const word = (w: string) => ({ word: w, reading: w, meaning: `nghĩa ${w}`, tags: [], examples: [] })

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
})
