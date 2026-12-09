import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { createDb, setDb, type KotobaDB } from '../db/db'
import { addNote } from '../db/notes'
import { saveSettings } from '../db/settings'
import { newId } from '../lib/ids'
import { useDueCount } from './useLiveQuery'

let d: KotobaDB

function Probe() {
  return <output>{useDueCount()}</output>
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
