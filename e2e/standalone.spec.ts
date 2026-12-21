import { expect, test } from './fixtures'
import { loadSampleN5 } from './helpers'

// The app opened from the iPhone Home Screen icon (navigator.standalone): the page never scrolls, only
// <main> does, and the tab bar sits under it instead of being position: fixed (features/layout/shell.ts).
test.describe('ứng dụng mở từ icon trên màn hình chính', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true })
    })
  })

  test('chỉ phần nội dung cuộn, thanh tab đứng yên ở đáy; Sửa thẻ vẫn tới dòng trống và quay lại thẻ 1', async ({ page }) => {
    await loadSampleN5(page)
    await expect(page.locator('html')).toHaveAttribute('data-shell', '')

    await page.goto('/#/decks')
    await page.getByRole('link', { name: /^Mẫu N5 15 từ/ }).click()
    await page.getByRole('link', { name: 'Thêm thẻ' }).click()
    const newRow = page.getByRole('listitem', { name: 'Thẻ mới' })
    await expect(newRow.getByRole('textbox', { name: 'Mặt trước' })).toBeFocused()
    await expect(newRow.locator('.card-row-num')).toHaveText('16')

    // The long list scrolled <main>, not the page.
    const scroll = () =>
      page.evaluate(() => ({
        page: document.documentElement.scrollHeight - window.innerHeight,
        windowY: window.scrollY,
        main: document.getElementById('main')!.scrollTop,
      }))
    const atEnd = await scroll()
    expect(atEnd.page).toBeLessThanOrEqual(0)
    expect(atEnd.windowY).toBe(0)
    expect(atEnd.main).toBeGreaterThan(0)

    const nav = page.locator('.nav')
    const navBottom = async () => {
      const box = await nav.boundingBox()
      return box!.y + box!.height
    }
    expect(await navBottom()).toBe(844)

    // Back to the top: the first rows are rendered again, and the bar has not moved.
    await page.evaluate(() => document.getElementById('main')!.scrollTo(0, 0))
    await expect(page.getByRole('listitem', { name: 'Thẻ 1', exact: true })).toBeVisible()
    expect(await navBottom()).toBe(844)
    expect((await scroll()).windowY).toBe(0)

    // iOS keeps the viewport short after the keyboard closes: the column keeps the tallest height, so the
    // bar stays at the foot of the screen instead of jumping up.
    const appHeight = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim())
    expect(await appHeight()).toBe('844px')
    await page.setViewportSize({ width: 390, height: 780 })
    await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(780)
    expect(await appHeight()).toBe('844px')
    expect(await navBottom()).toBe(844)
    // A rotation starts over with the new orientation.
    await page.setViewportSize({ width: 844, height: 390 })
    await expect.poll(appHeight).toBe('390px')
    await page.setViewportSize({ width: 390, height: 844 })
    await expect.poll(appHeight).toBe('844px')
    expect(await navBottom()).toBe(844)

    // Another screen starts at its top.
    await page.evaluate(() => document.getElementById('main')!.scrollTo(0, 400))
    await nav.getByRole('link', { name: /Thống kê/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Thống kê' })).toBeVisible()
    expect((await scroll()).main).toBe(0)
  })

  test('Học hôm nay vừa màn hình; chuông mở tấm Thông báo và dẫn tới Sao lưu', async ({ page }) => {
    await loadSampleN5(page)
    await expect(page.getByRole('button', { name: /^Đã thuộc/ })).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.nav')).toBeInViewport({ ratio: 1 })
    await page.getByRole('button', { name: 'Thông báo' }).click()
    const sheet = page.getByRole('dialog', { name: 'Thông báo' })
    await sheet.getByRole('link', { name: 'Sao lưu' }).click()
    await expect(page).toHaveURL(/#\/settings/)
  })

  test.describe('iOS 26 báo viewport ngắn hơn màn hình một thanh trạng thái', () => {
    // 393×852 screen; the viewport the app is told about stops 59 px short.
    test.use({ viewport: { width: 393, height: 793 }, screen: { width: 393, height: 852 } })

    test('cột ứng dụng vẫn cao bằng màn hình: thanh tab nằm sát đáy, không chừa khoảng trống', async ({ page }) => {
      await loadSampleN5(page)
      await expect(page.locator('html')).toHaveAttribute('data-shell', '')
      const appHeight = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim())
      expect(await appHeight()).toBe('852px')
      const box = await page.locator('.nav').boundingBox()
      expect(box!.y + box!.height).toBe(852)
      // Landscape: the screen's short side.
      await page.setViewportSize({ width: 852, height: 360 })
      await expect.poll(appHeight).toBe('393px')
    })
  })
})
