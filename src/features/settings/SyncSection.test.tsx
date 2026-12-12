import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import { resetSyncForTest } from '../../sync/sync'
import { fakeTurso } from '../../test/fakeTurso'
import SyncSection from './SyncSection'

const URL = 'libsql://kotoba-me.aws-ap-northeast-1.turso.io'
let d: KotobaDB
let server: ReturnType<typeof fakeTurso>

beforeEach(async () => {
  server = fakeTurso('secret')
  resetSyncForTest(server.fetch)
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.add({ id: 'x', name: 'N2', archived: false, createdAt: 0 })
  await addNote(d, 'x', { front: '潰す', back: 'つぶす' })
})

async function fill(url: string, token: string) {
  const user = userEvent.setup()
  render(<SyncSection />)
  await user.type(screen.getByLabelText('URL cơ sở dữ liệu'), url)
  await user.type(screen.getByLabelText('Token'), token)
  await user.click(screen.getByRole('button', { name: 'Kết nối và đồng bộ' }))
  return user
}

describe('SyncSection', () => {
  it('connects, sends this device’s cards to Turso and shows the last sync', async () => {
    const user = await fill(URL, 'secret')
    expect(await screen.findByText('kotoba-me.aws-ap-northeast-1.turso.io')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Lần đồng bộ gần nhất')
    const rows = server.db.prepare('SELECT tbl FROM kotoba_records ORDER BY seq').all()
    expect(rows.map((r) => r.tbl)).toEqual(['decks', 'notes', 'cards'])
    expect(JSON.parse(localStorage.getItem('kotoba.sync')!)).toEqual({ url: URL, token: 'secret' })

    await user.click(screen.getByRole('button', { name: 'Ngắt kết nối' }))
    expect(await screen.findByLabelText('Token')).toBeInTheDocument()
    expect(localStorage.getItem('kotoba.sync')).toBeNull()
    expect(await d.notes.count()).toBe(1)
  })

  it('keeps nothing when the token is wrong, and says why', async () => {
    await fill(URL, 'wrong')
    expect(await screen.findByRole('alert')).toHaveTextContent('Token không đúng hoặc đã hết hạn.')
    expect(localStorage.getItem('kotoba.sync')).toBeNull()
    expect(screen.getByLabelText('Token')).toBeInTheDocument()
  })

  it('refuses a URL that is not a Turso database', async () => {
    await fill('https://example.com', 'secret')
    expect(await screen.findByRole('alert')).toHaveTextContent('URL không hợp lệ')
    expect(server.requests).toBe(0)
  })
})
