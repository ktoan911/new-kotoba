import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fakeAccountServer } from '../sync/fakeAccountServer'
import { getAccount, page } from './account'
import LoginScreen from './LoginScreen'

let server: ReturnType<typeof fakeAccountServer>
const reload = vi.fn()
const realReload = page.reload

beforeEach(() => {
  localStorage.clear()
  server = fakeAccountServer({ legacyPassword: 'mật-khẩu-chủ-app' })
  reload.mockReset()
  page.reload = reload
})

afterEach(() => {
  page.reload = realReload
})

function setup() {
  const user = userEvent.setup()
  render(<LoginScreen fetchFn={server.fetch} />)
  return { user, field: screen.getByLabelText('Mật khẩu') }
}

describe('LoginScreen', () => {
  it('signs in with a known password (Enter submits) and starts the app again', async () => {
    const token = server.create('mật-khẩu-chủ-app')
    const { user, field } = setup()
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute('type', 'password')
    await user.type(field, 'mật-khẩu-chủ-app{Enter}')
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(getAccount()).toEqual({ token, legacy: true })
    expect(screen.getByRole('button', { name: 'Đang đăng nhập…' })).toBeDisabled()
  })

  it('shows and hides the password', async () => {
    const { user, field } = setup()
    await user.type(field, 'bí mật')
    await user.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }))
    expect(field).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Ẩn mật khẩu' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Ẩn mật khẩu' }))
    expect(field).toHaveAttribute('type', 'password')
  })

  it('an unknown password asks before creating an account; Tạo tài khoản mới creates it', async () => {
    const { user, field } = setup()
    await user.type(field, 'mật khẩu mới')
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))
    expect(await screen.findByText('Chưa có tài khoản với mật khẩu này.')).toBeInTheDocument()
    expect(getAccount()).toBeNull()
    expect(reload).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản mới' }))
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(getAccount()).toEqual({ token: server.tokenOf('mật khẩu mới'), legacy: false })
    expect(server.calls.map((c) => c.body)).toEqual([
      { password: 'mật khẩu mới', create: false },
      { password: 'mật khẩu mới', create: true },
    ])
  })

  it('Nhập lại clears the field for another try, and typing hides the question', async () => {
    const { user, field } = setup()
    await user.type(field, 'gõ nhầm{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Nhập lại' }))
    expect(field).toHaveValue('')
    expect(field).toHaveFocus()
    expect(screen.queryByText('Chưa có tài khoản với mật khẩu này.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeEnabled()

    await user.type(field, 'gõ nhầm{Enter}')
    await screen.findByText('Chưa có tài khoản với mật khẩu này.')
    await user.type(field, 'x')
    expect(screen.queryByText('Chưa có tài khoản với mật khẩu này.')).toBeNull()
  })

  it('other errors show under the field', async () => {
    const { user, field } = setup()
    await user.type(field, 'abc{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Mật khẩu cần ít nhất 4 ký tự.')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(server.calls).toHaveLength(0)

    server.setOffline(true)
    await user.clear(field)
    await user.type(field, 'abcd{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ. Cần mạng để đăng nhập.')
    expect(getAccount()).toBeNull()
  })

  it('says what a password is here', () => {
    setup()
    expect(screen.getByText(/Mật khẩu chính là tài khoản: ai biết mật khẩu là vào được, và không có cách lấy lại\./)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Kotoba' })).toBeInTheDocument()
  })
})
