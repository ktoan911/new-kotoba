import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { clearAccount, setAccount } from '../../account/account'
import AiSection from './AiSection'

beforeEach(() => localStorage.clear())

describe('AiSection', () => {
  it('signed in: says the server’s key is used and how many AI calls an account gets a day; no key form', () => {
    setAccount({ token: 't'.repeat(24), legacy: false })
    render(<AiSection />)
    expect(
      screen.getByText(
        'Trợ lý AI dùng model Qwen4-35B-A3B trên DeepInfra, qua khóa của máy chủ. Mỗi tài khoản 30 lượt AI mỗi ngày; Trợ lý thường dùng 2–3 lượt cho một yêu cầu.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(document.querySelector('input')).toBeNull()
  })

  it('signed out: renders nothing', () => {
    setAccount({ token: 't'.repeat(24), legacy: false })
    const { container } = render(<AiSection />)
    act(() => clearAccount())
    expect(container).toBeEmptyDOMElement()
  })
})
