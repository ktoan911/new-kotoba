import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Toaster from './Toast'
import { toast } from './toast-store'

describe('Toast', () => {
  afterEach(() => {
    act(() => toast.clear())
    vi.useRealTimers()
  })

  it('bấm Hoàn tác gọi onAction một lần và toast biến mất', async () => {
    const user = userEvent.setup()
    const onAction = vi.fn()
    render(<Toaster />)
    act(() => {
      toast.show({ message: 'Đã xóa 3 từ', actionLabel: 'Hoàn tác', onAction })
    })
    expect(screen.getByText('Đã xóa 3 từ')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hoàn tác' }))

    expect(onAction).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Đã xóa 3 từ')).not.toBeInTheDocument()
  })

  it('thông báo nằm trong vùng aria-live="polite" có sẵn trước khi hiện', () => {
    const { container } = render(<Toaster />)
    const region = container.querySelector('[aria-live="polite"]')
    expect(region).toBeInTheDocument()
    act(() => {
      toast.show({ message: 'Đã lưu' })
    })
    expect(region).toHaveTextContent('Đã lưu')
  })

  it('tự biến mất sau 8 giây theo mặc định', () => {
    vi.useFakeTimers()
    render(<Toaster />)
    act(() => {
      toast.show({ message: 'Đã lưu' })
    })
    act(() => vi.advanceTimersByTime(7999))
    expect(screen.getByText('Đã lưu')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('Đã lưu')).not.toBeInTheDocument()
  })

  it('durationMs: Infinity thì không tự biến mất', () => {
    vi.useFakeTimers()
    render(<Toaster />)
    act(() => {
      toast.show({ message: 'Có bản mới, tải lại?', durationMs: Infinity })
    })
    act(() => vi.advanceTimersByTime(24 * 60 * 60 * 1000))
    expect(screen.getByText('Có bản mới, tải lại?')).toBeInTheDocument()
  })

  it('nút Đóng ẩn toast mà không gọi onAction', async () => {
    const user = userEvent.setup()
    const onAction = vi.fn()
    render(<Toaster />)
    act(() => {
      toast.show({ message: 'Đã xóa 1 từ', actionLabel: 'Hoàn tác', onAction })
    })
    await user.click(screen.getByRole('button', { name: 'Đóng thông báo' }))
    expect(screen.queryByText('Đã xóa 1 từ')).not.toBeInTheDocument()
    expect(onAction).not.toHaveBeenCalled()
  })
})
