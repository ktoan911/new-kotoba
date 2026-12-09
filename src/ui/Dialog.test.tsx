import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Dialog from './Dialog'

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  const close = () => {
    onClose()
    setOpen(false)
  }
  return (
    <>
      <button onClick={() => setOpen(true)}>Mở</button>
      <Dialog
        open={open}
        title="Xóa tập"
        onClose={close}
        actions={
          <>
            <button onClick={close}>Hủy</button>
            <button>Xác nhận</button>
          </>
        }
      >
        <input aria-label="Tên tập" />
      </Dialog>
    </>
  )
}

describe('Dialog', () => {
  it('không hiện gì khi đóng', () => {
    render(<Dialog open={false} title="Xóa tập" onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('là hộp thoại modal có tên và đưa focus vào bên trong', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Mở' }))
    const dialog = screen.getByRole('dialog', { name: 'Xóa tập' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('textbox', { name: 'Tên tập' })).toHaveFocus()
  })

  it('giữ focus trong hộp thoại khi nhấn Tab và Shift+Tab', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Mở' }))
    await user.tab()
    expect(screen.getByRole('button', { name: 'Hủy' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Đóng' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toHaveFocus()
  })

  it('Esc đóng và trả focus về nút đã mở', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    const opener = screen.getByRole('button', { name: 'Mở' })
    await user.click(opener)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('nút Đóng gọi onClose', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Mở' }))
    await user.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
