import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { createDb, setDb, type KotobaDB } from '../db/db'
import { addNote } from '../db/notes'
import { saveSettings } from '../db/settings'
import { grade } from '../db/study'
import { newId } from '../lib/ids'
import { liveQuery } from 'dexie'
import { countDue, useDueCount } from './useLiveQuery'

let d: KotobaDB

function Probe() {
  return <output>{useDueCount()}</output>
}

/**
 * A learner looks at the card for a while. Nothing may read the DB right after the live query's
 * first run: Dexie can attribute such reads to the live query and hide a missing subscription.
 */
const pause = () => new Promise((r) => setTimeout(r, 200))

/** Waits for live-query emissions instead of asserting after a fixed delay (slow CI runners). */
const WAIT = { timeout: 3000, interval: 20 }

/** The card of one kind of the note for `w`. */
async function cardOf(w: string, kind: 'recognize' | 'recall') {
  const note = await d.notes.filter((n) => n.word === w).first()
  const card = await d.cards.where('noteId').equals(note!.id).filter((c) => c.kind === kind).first()
  return card!
}

/** Grades one New card as Easy: its word leaves today's queue, the other word stays. */
async function gradeAny() {
  const [card] = await d.cards.toArray()
  await grade(d, card.id, 4, { durationMs: 1 })
}

const word = (w: string) => ({ word: w, reading: w, meaning: `nghĩa ${w}`, tags: [], examples: [] })

async function addDeck(id: string) {
  await d.decks.add({ id, name: id, archived: false, createdAt: 0 })
}

describe('useDueCount', () => {
  beforeEach(() => {
    d = createDb(`t-${newId()}`)
    setDb(d)
  })

  it('là 0 khi kho trống', async () => {
    render(<Probe />)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('0'))
  })

  it('cập nhật khi DB thay đổi', async () => {
    await addDeck('a')
    await addNote(d, 'a', word('ねこ'))
    render(<Probe />)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1'))

    await act(async () => {
      await addNote(d, 'a', word('いぬ'))
    })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('2'))
  })

  it('giảm ngay sau một lượt chấm, không chờ nhịp mỗi phút', async () => {
    await addDeck('a')
    await addNote(d, 'a', word('ねこ'))
    await addNote(d, 'a', word('いぬ'))
    const seen: number[] = []
    function Recorder() {
      const n = useDueCount()
      if (seen.at(-1) !== n) seen.push(n)
      return <output>{n}</output>
    }
    render(<Recorder />)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('2'))

    await act(async () => {
      await pause()
      await gradeAny()
    })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1'))
    expect(seen.filter((n) => n > 0)).toEqual([2, 1])
  })

  it('countDue trong liveQuery phát lại [2, 1] sau một lượt chấm, kể cả sau khi đổi cài đặt', async () => {
    await addDeck('a')
    await addNote(d, 'a', word('ねこ'))
    await addNote(d, 'a', word('いぬ'))
    const seen: number[] = []
    // A re-run with an unchanged result emits the same number again; compare the distinct values.
    const distinct = () => seen.filter((n, i) => n !== seen[i - 1])
    const emitted = (expected: number[]) => vi.waitFor(() => expect(distinct()).toEqual(expected), WAIT)
    const sub = liveQuery(countDue).subscribe((n) => seen.push(n))
    try {
      await vi.waitFor(() => expect(seen).toEqual([2]), WAIT)

      await pause()
      // Easy on ねこ buries its other card, so ねこ leaves today's queue and いぬ stays.
      await grade(d, (await cardOf('ねこ', 'recognize')).id, 4, { durationMs: 1 })
      await emitted([2, 1])

      // After a settings write re-runs the query, it must still follow gradings (it froze in Chromium).
      const runs = seen.length
      await saveSettings(d, { cardDirection: 'ja-vi' })
      await vi.waitFor(() => expect(seen.length).toBeGreaterThan(runs), WAIT)
      expect(distinct()).toEqual([2, 1])

      // Grade the card the badge still counts (a random New recognize card could be ねこ's buried one).
      await pause()
      await grade(d, (await cardOf('いぬ', 'recognize')).id, 4, { durationMs: 1 })
      await emitted([2, 1, 0])
    } finally {
      sub.unsubscribe()
    }
  })

  it('chỉ đếm các tập đang chọn trong cài đặt', async () => {
    await addDeck('a')
    await addDeck('b')
    await addNote(d, 'a', word('ねこ'))
    await addNote(d, 'b', word('いぬ'))
    await addNote(d, 'b', word('とり'))
    render(<Probe />)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('3'))

    await act(async () => {
      await saveSettings(d, { selectedDeckIds: ['b'] })
    })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('2'))
  })
})
