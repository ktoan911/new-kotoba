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

  it('bấm ra nền không đóng, focus vẫn trong hộp thoại và Esc vẫn đóng', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Mở' }))
    const dialog = screen.getByRole('dialog')
    await user.click(dialog.parentElement as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('focus rơi ra ngoài thì Esc vẫn đóng và Shift+Tab đưa focus về trong hộp thoại', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Mở' }))
    const dialog = screen.getByRole('dialog')
    ;(document.activeElement as HTMLElement).blur()
    expect(document.activeElement).toBe(document.body)

    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toHaveFocus()

    ;(document.activeElement as HTMLElement).blur()
    await user.tab()
    expect(dialog).toContainElement(document.activeElement as HTMLElement)

    ;(document.activeElement as HTMLElement).blur()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('trang phía sau bị inert khi hộp thoại mở và hết inert khi đóng', async () => {
    const user = userEvent.setup()
    const { container } = render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Mở' }))
    expect(container).toHaveAttribute('inert')
    expect(screen.getByRole('dialog').closest('[inert]')).toBeNull()
    await user.keyboard('{Escape}')
    expect(container).not.toHaveAttribute('inert')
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
