import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { getMeta } from '../../db/settings'
import { newId } from '../../lib/ids'
import IosInstallHint from './IosInstallHint'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const HINT = "Cài Kotoba lên màn hình chính: bấm nút Chia sẻ rồi chọn 'Thêm vào Màn hình chính'"

let d: KotobaDB

function setUserAgent(ua: string) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua })
}

describe('IosInstallHint', () => {
  beforeEach(() => {
    d = createDb(`t-${newId()}`)
    setDb(d)
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete (navigator as { userAgent?: string }).userAgent
  })

  it('shows on iPhone Safari and stays closed after Đóng', async () => {
    setUserAgent(IPHONE_SAFARI)
    const { unmount } = render(<IosInstallHint />)
    expect(await screen.findByText(HINT)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    await vi.waitFor(() => expect(screen.queryByText(HINT)).not.toBeInTheDocument())
    expect(await getMeta(d, 'iosInstallHintDismissed')).toBe(true)

    unmount()
    render(<IosInstallHint />)
    // Give the live query time to load before checking the hint stays hidden.
    await new Promise((r) => setTimeout(r, 100))
    expect(screen.queryByText(HINT)).not.toBeInTheDocument()
  })

  it('does not show in the default (jsdom, non-iOS) browser', async () => {
    render(<IosInstallHint />)
    await new Promise((r) => setTimeout(r, 100))
    expect(screen.queryByText(/Cài Kotoba/)).not.toBeInTheDocument()
  })
})
