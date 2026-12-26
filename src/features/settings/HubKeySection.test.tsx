import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setAccount } from '../../account/account'
import HubKeySection from './HubKeySection'

const TOKEN = 'a'.repeat(43)
const ops: string[] = []
let online = true

beforeEach(() => {
  ops.length = 0
  online = true
  setAccount({ token: TOKEN, legacy: false })
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    if (!online) throw new TypeError('offline')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`)
    const { op } = JSON.parse(String(init.body)) as { op: string }
    ops.push(op)
    return Response.json(op === 'create' ? { createdAt: 1_790_000_000_000, key: 'ktb_abc' } : { createdAt: null })
  })
})
afterEach(() => vi.unstubAllGlobals())

it('makes a key, shows it once, and revokes it', async () => {
  const user = userEvent.setup()
  render(<HubKeySection />)
  await user.click(await screen.findByRole('button', { name: 'Tạo khóa' }))
  expect(await screen.findByText('ktb_abc')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Thu hồi khóa' }))
  expect(await screen.findByRole('button', { name: 'Tạo khóa' })).toBeInTheDocument()
  expect(screen.queryByText('ktb_abc')).toBeNull()
  expect(ops).toEqual(['status', 'create', 'revoke'])
})

it('says so when offline', async () => {
  online = false
  const user = userEvent.setup()
  render(<HubKeySection />)
  await user.click(screen.getByRole('button', { name: 'Tạo khóa' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Hãy kiểm tra mạng')
})
