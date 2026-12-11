import { expect, test } from '@playwright/test'
import { loadSampleN5 } from './helpers'

test('Kho từ → Thêm thẻ mở trang Sửa thẻ ở dòng trống; sửa một thẻ, gõ liền hai thẻ bằng Enter, xóa rồi hoàn tác', async ({ page }) => {
  await loadSampleN5(page)
  await page.goto('/#/decks')
  await page.getByRole('link', { name: /^Mẫu N5 15 từ/ }).click()
  await page.getByRole('link', { name: 'Thêm thẻ' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Sửa thẻ' })).toBeVisible()
  const newRow = page.getByRole('listitem', { name: 'Thẻ mới' })
  await expect(newRow.getByRole('textbox', { name: 'Mặt trước' })).toBeFocused()
  await expect(newRow.locator('.card-row-num')).toHaveText('16')

  // Only rows near the viewport are rendered: back to the top to edit the first card.
  await page.evaluate(() => window.scrollTo(0, 0))
  const first = page.getByRole('listitem', { name: 'Thẻ 1', exact: true })
  const firstBack = first.getByRole('textbox', { name: 'Mặt sau' })
  await firstBack.fill('đã sửa')
  await first.getByRole('textbox', { name: 'Mặt trước' }).click()
  const saved = page.getByRole('status').filter({ hasText: 'Đã lưu' })
  await page.getByRole('listitem', { name: 'Thẻ 2', exact: true }).getByRole('textbox', { name: 'Mặt trước' }).click()
  await expect(saved).toBeVisible()
  await page.reload()
  await expect(page.getByRole('listitem', { name: 'Thẻ 1', exact: true }).getByRole('textbox', { name: 'Mặt sau' })).toHaveValue('đã sửa')
  await page.getByRole('button', { name: 'Thêm thẻ mới' }).click()
  await expect(newRow.getByRole('textbox', { name: 'Mặt trước' })).toBeFocused()

  await page.keyboard.type('一方')
  await page.keyboard.press('Enter')
  await page.keyboard.type('いっぽう · mặt khác')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('listitem', { name: 'Thẻ 16', exact: true }).getByRole('textbox', { name: 'Mặt trước' })).toHaveValue('一方')
  await expect(newRow.getByRole('textbox', { name: 'Mặt trước' })).toBeFocused()
  await page.keyboard.type('一人前')
  await page.keyboard.press('Enter')
  await page.keyboard.type('いちにんまえ')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Mẫu N5 · 17 thẻ')).toBeVisible()

  await page.getByRole('button', { name: 'Xóa thẻ 17' }).click()
  await expect(page.getByText('Mẫu N5 · 16 thẻ')).toBeVisible()
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(page.getByText('Mẫu N5 · 17 thẻ')).toBeVisible()
})

test.describe('360 px', () => {
  test.use({ viewport: { width: 360, height: 740 } })
  test('trang Sửa thẻ không tràn ngang', async ({ page }) => {
    await loadSampleN5(page)
    await page.goto('/#/decks')
    await page.getByRole('link', { name: /^Mẫu N5 15 từ/ }).click()
    await page.getByRole('link', { name: 'Sửa thẻ' }).click()
    await expect(page.getByRole('listitem', { name: 'Thẻ 1', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await page.screenshot({ path: 'test-results/editor-360.png' })
  })
})
