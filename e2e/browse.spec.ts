import { expect, test } from '@playwright/test'
import { loadSampleN5, studyCard } from './helpers'

test('Lật thẻ tự do: mở từ Kho từ, đi tới lui, lật bằng Space, trộn; không đổi lịch học', async ({ page }) => {
  await loadSampleN5(page)
  await page.goto('/#/decks')
  await page.getByRole('link', { name: /^Lật thẻ Mẫu N5/ }).click()

  const card = studyCard(page)
  const count = page.locator('.browse-count')
  const front = card.locator('.fc-face-front .card-text')
  await expect(count).toHaveText('1 / 15')
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')
  const first = await front.textContent()

  await page.keyboard.press('Space')
  await expect(card).toHaveAccessibleName('Thẻ: mặt sau')
  await page.keyboard.press('Space')
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')

  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await expect(count).toHaveText('2 / 15')
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')
  await expect(front).not.toHaveText(first ?? '')
  await page.keyboard.press('ArrowLeft')
  await expect(count).toHaveText('1 / 15')
  await expect(front).toHaveText(first ?? '')

  await page.getByRole('button', { name: 'Trộn thẻ' }).click()
  await expect(page.getByRole('button', { name: 'Trộn thẻ' })).toHaveAttribute('aria-pressed', 'true')
  await expect(count).toHaveText('1 / 15')

  // Browsing leaves today's queue untouched: Mới is still 10.
  await page.goto('/#/')
  await expect(page.locator('.study-count-new .study-count-num')).toHaveText('10')
})
