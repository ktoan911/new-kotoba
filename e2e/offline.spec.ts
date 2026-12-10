import { expect, test } from '@playwright/test'
import { loadSampleN5, newCount } from './helpers'

test('sau lần tải đầu, tắt mạng rồi tải lại vẫn thấy thẻ và chấm được', async ({ page, context }) => {
  await page.goto('/')
  // The service worker has precached the app once it is active.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await loadSampleN5(page)
  await expect(newCount(page)).toHaveText('10')

  await context.setOffline(true)
  await page.reload()

  const card = page.getByRole('region', { name: 'Thẻ đang học' })
  await expect(card).toBeVisible()
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  await page.getByRole('button', { name: 'Hiện đáp án' }).click()
  await page.getByRole('button', { name: /^Đã thuộc/ }).click()
  await expect(newCount(page)).toHaveText('9')
})
