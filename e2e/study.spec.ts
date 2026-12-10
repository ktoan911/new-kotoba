import { expect, test } from '@playwright/test'
import { navBadge, newCount, tabTo } from './helpers'

// Default settings: 10 new words a day, so the 15-word N5 set starts with Mới = 10.
const NEW_PER_DAY = 10

test('học bộ mẫu N5 chỉ bằng bàn phím: Space lật, 2 chấm Đã thuộc, U hoàn tác; số Mới, huy hiệu và tiêu đề tab theo ngay', async ({
  page,
}) => {
  await page.goto('/')
  // An assertion, not a click: the flow stays keyboard-only.
  await expect(page.getByRole('button', { name: 'Dùng bộ mẫu N5' })).toBeVisible()
  await tabTo(page, 'Dùng bộ mẫu N5')
  await page.keyboard.press('Enter')

  const card = page.getByRole('region', { name: 'Thẻ đang học' })
  const show = page.getByRole('button', { name: 'Hiện đáp án' })
  const grades = page.getByRole('group', { name: 'Chấm điểm' })
  await expect(card).toBeVisible()
  await expect(newCount(page)).toHaveText(String(NEW_PER_DAY))
  await expect(navBadge(page)).toHaveText(String(NEW_PER_DAY))
  await expect(page).toHaveTitle(`(${NEW_PER_DAY}) Kotoba`)

  await tabTo(page, 'Hiện đáp án')
  const words: string[] = []
  for (let i = 1; i <= 3; i++) {
    words.push((await card.locator('.card-front .card-text').textContent()) ?? '')
    await page.keyboard.press('Space')
    await expect(grades).toBeVisible()
    await page.keyboard.press('2')

    // Đã thuộc on a New card moves it to a learning step that is not due yet: it leaves today's count at once,
    // in the header, the nav badge and the tab title, without a reload (a Dexie liveQuery that stopped
    // tracking froze the badge in Chromium only, which fake-indexeddb unit tests cannot catch).
    const left = String(NEW_PER_DAY - i)
    await expect(newCount(page)).toHaveText(left)
    await expect(navBadge(page)).toHaveText(left)
    await expect(page).toHaveTitle(`(${left}) Kotoba`)
    // Focus returns to "Hiện đáp án", so the next Space flips the next card.
    await expect(show).toBeFocused()
  }
  expect(new Set(words).size).toBe(3)

  await page.keyboard.press('u')
  const restored = String(NEW_PER_DAY - 2)
  await expect(newCount(page)).toHaveText(restored)
  await expect(navBadge(page)).toHaveText(restored)
  await expect(page).toHaveTitle(`(${restored}) Kotoba`)
  await expect(card.locator('.card-front .card-text')).toHaveText(words[2])
  await expect(page.getByText('Hôm nay 2/')).toBeVisible()
})
