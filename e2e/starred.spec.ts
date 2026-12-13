import { expect, test } from '@playwright/test'
import { frontText, loadSampleN5, studyCard } from './helpers'

test('Gắn sao khi học, rồi chỉ học từ gắn sao của tập trong vài ngày', async ({ page }) => {
  await loadSampleN5(page)
  const word = (await frontText(page).textContent()) ?? ''
  const star = studyCard(page).getByRole('button', { name: 'Gắn sao' })
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  // Starring neither flips nor grades the card.
  await expect(studyCard(page)).toHaveAccessibleName('Thẻ: mặt trước')
  await expect(frontText(page)).toHaveText(word)

  await page.goto('/#/decks')
  await page.locator('.deck-nav').getByRole('link', { name: /Mẫu N5/ }).first().click()
  await page.getByRole('button', { name: 'Gắn sao (1)' }).click()
  const dialog = page.getByRole('dialog', { name: 'Từ gắn sao — Mẫu N5' })
  await dialog.getByLabel('Chỉ học từ gắn sao trong').selectOption('3')
  await dialog.getByRole('button', { name: 'Chỉ học từ gắn sao' }).click()
  await expect(page.getByText(/Chỉ học từ gắn sao đến hết ngày/)).toBeVisible()

  await page.goto('/#/')
  await expect(page.locator(".banner").getByText(/Tập "Mẫu N5" chỉ học từ gắn sao/)).toBeVisible()
  await expect(frontText(page)).toHaveText(word)
  await expect(page.locator('.nav-badge')).toHaveText('1')

  await page.getByRole('button', { name: 'Học lại mọi từ' }).click()
  await expect(page.locator(".banner").getByText(/Tập "Mẫu N5" chỉ học từ gắn sao/)).toHaveCount(0)
  await expect(page.locator('.nav-badge')).toHaveText('10')
})

test.describe('360×640', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true })

  test('đầu tập với Gắn sao và Sửa thẻ không làm trang tràn ngang', async ({ page }) => {
    await loadSampleN5(page)
    await page.goto('/#/decks')
    await page.locator('.deck-nav').getByRole('link', { name: /Mẫu N5/ }).first().click()
    await expect(page.getByRole('button', { name: 'Gắn sao' })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('link', { name: 'Sửa thẻ' })).toBeInViewport({ ratio: 1 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
