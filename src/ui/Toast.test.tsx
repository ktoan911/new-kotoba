import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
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

  it('dừng đếm giờ khi rê chuột lên toast, đếm tiếp phần còn lại khi rời đi', () => {
    vi.useFakeTimers()
    render(<Toaster />)
    act(() => {
      toast.show({ message: 'Đã lưu' })
    })
    act(() => vi.advanceTimersByTime(5000))
    const view = screen.getByText('Đã lưu').closest('.toast')!
    fireEvent.mouseEnter(view)
    act(() => vi.advanceTimersByTime(60_000))
    expect(screen.getByText('Đã lưu')).toBeInTheDocument()

    fireEvent.mouseLeave(view)
    act(() => vi.advanceTimersByTime(2999))
    expect(screen.getByText('Đã lưu')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('Đã lưu')).not.toBeInTheDocument()
  })

  it('dừng đếm giờ khi focus nằm trong toast, đếm tiếp khi focus rời đi', () => {
    vi.useFakeTimers()
    render(
      <>
        <button type="button">Ngoài</button>
        <Toaster />
      </>,
    )
    act(() => {
      toast.show({ message: 'Đã xóa 2 từ', actionLabel: 'Hoàn tác', onAction: () => {} })
    })
    act(() => screen.getByRole('button', { name: 'Hoàn tác' }).focus())
    act(() => vi.advanceTimersByTime(10 * 60_000))
    expect(screen.getByText('Đã xóa 2 từ')).toBeInTheDocument()

    // Moving between the toast's own buttons keeps it paused.
    act(() => screen.getByRole('button', { name: 'Đóng thông báo' }).focus())
    act(() => vi.advanceTimersByTime(60_000))
    expect(screen.getByText('Đã xóa 2 từ')).toBeInTheDocument()

    act(() => screen.getByRole('button', { name: 'Ngoài' }).focus())
    act(() => vi.advanceTimersByTime(14_999))
    expect(screen.getByText('Đã xóa 2 từ')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('Đã xóa 2 từ')).not.toBeInTheDocument()
  })

  it('toast có nút hành động sống lâu hơn (15 giây)', () => {
    vi.useFakeTimers()
    render(<Toaster />)
    act(() => {
      toast.show({ message: 'Đã xóa 1 từ', actionLabel: 'Hoàn tác', onAction: () => {} })
    })
    act(() => vi.advanceTimersByTime(14_999))
    expect(screen.getByText('Đã xóa 1 từ')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText('Đã xóa 1 từ')).not.toBeInTheDocument()
  })

  it('focusAction đưa focus tới nút hành động khi toast hiện', () => {
    render(<Toaster />)
    act(() => {
      toast.show({ message: 'Đã xóa 1 từ', actionLabel: 'Hoàn tác', onAction: () => {}, focusAction: true })
    })
    expect(screen.getByRole('button', { name: 'Hoàn tác' })).toHaveFocus()
  })
})
