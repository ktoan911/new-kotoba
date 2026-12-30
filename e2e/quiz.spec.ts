import { expect, test } from './fixtures'
import { loadSampleN5, studyCard } from './helpers'

test.use({ viewport: { width: 360, height: 640 }, hasTouch: true })

test('Quiz từ các từ vừa học: trả lời hết bài, thấy kết quả, không tràn ngang', async ({ page }) => {
  await loadSampleN5(page)
  for (let i = 0; i < 5; i++) {
    const front = await studyCard(page).locator('.fc-face-front .card-text').textContent()
    // Pressed again while the app still takes it for a double press.
    await expect(async () => {
      await page.keyboard.press('2')
      await expect(studyCard(page).locator('.fc-face-front .card-text')).not.toHaveText(front!, { timeout: 300 })
    }).toPass()
  }
  await page.getByRole('link', { name: 'Quiz' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Quiz' })).toBeVisible()
  await expect(page.locator('.nav-link[aria-current="page"]')).toContainText('Học')
  await page.getByRole('radio', { name: '5', exact: true }).click()
  await page.getByRole('button', { name: 'Bắt đầu 5 từ' }).click()

  // The first is given up, so it is asked again; the others get whatever option comes first.
  const next = page.getByRole('button', { name: 'Tiếp', exact: true })
  const results = page.getByRole('heading', { name: /^Đúng \d\/5 từ$/ })
  await page.getByRole('button', { name: 'Không biết' }).click()
  await next.click()
  const option = page.locator('.quiz-option').first()
  for (let i = 0; i < 25; i++) {
    await expect(results.or(option)).toBeVisible()
    if (await results.isVisible()) break
    await option.click()
    // In view, and not under the tab bar.
    await expect
      .poll(async () => {
        const [button, bar] = await Promise.all([next.boundingBox(), page.locator('.nav').boundingBox()])
        return button!.y >= 0 && button!.y + button!.height <= bar!.y
      })
      .toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await next.click()
  }
  await expect(results).toBeVisible()
  await expect(page.getByRole('button', { name: 'Làm lại từ sai' })).toBeVisible()
})
