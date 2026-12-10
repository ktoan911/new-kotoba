import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ErrorBoundary from './ErrorBoundary'

function Boom(): never {
  throw new Error('TypeError: x is undefined at foo.tsx:12')
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('hiện thông báo tiếng Việt và nút Tải lại, không hiện chi tiết lỗi', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Đã có lỗi xảy ra. Hãy tải lại trang.')
    expect(screen.getByRole('button', { name: 'Tải lại' })).toBeInTheDocument()
    expect(screen.queryByText(/foo\.tsx/)).not.toBeInTheDocument()
  })

  it('dùng fallback riêng nếu có', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary fallback={<p>Màn hình khôi phục</p>}>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByText('Màn hình khôi phục')).toBeInTheDocument()
  })

  it('hiện nội dung con khi không có lỗi', () => {
    render(
      <ErrorBoundary>
        <p>Nội dung</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText('Nội dung')).toBeInTheDocument()
  })
})
