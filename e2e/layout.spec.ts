import { expect, test, type Page } from '@playwright/test'
import { loadSampleN5 } from './helpers'

const WIDTH = 360

// An iPhone user agent also shows the install hint banner on Học hôm nay, so it is measured too.
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

test.use({ viewport: { width: WIDTH, height: 740 }, userAgent: IPHONE_UA, hasTouch: true })

const ROUTES: { path: string; heading: string }[] = [
  { path: '/', heading: 'Học hôm nay' },
  { path: '/practice', heading: 'Luyện tập' },
  { path: '/lookup', heading: 'Tra từ' },
  { path: '/decks', heading: 'Kho từ' },
  { path: '/import', heading: 'Nhập từ' },
  { path: '/stats', heading: 'Thống kê' },
  { path: '/settings', heading: 'Cài đặt' },
  { path: '/about', heading: 'Giới thiệu' },
  { path: '/notes/new', heading: 'Thêm từ' },
]

async function expectNoHorizontalOverflow(page: Page, where: string) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width, `${where}: scrollWidth ${width} > ${WIDTH}`).toBeLessThanOrEqual(WIDTH)
}

test('360×740: không route nào tràn ngang khi có dữ liệu mẫu', async ({ page }) => {
  await loadSampleN5(page)
  await expect(page.getByText('Cài Kotoba lên màn hình chính', { exact: false })).toBeVisible()

  for (const { path, heading } of ROUTES) {
    await page.goto(`/#${path}`)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expectNoHorizontalOverflow(page, path)
  }

  // The deck's word table, and a flipped card with the four grade buttons.
  await page.goto('/#/decks')
  await page.getByRole('link', { name: /^Mẫu N5/ }).click()
  await expect(page.locator('.note-count')).toHaveText('15 từ')
  await expectNoHorizontalOverflow(page, '/decks/:id')

  await page.goto('/#/')
  await page.getByRole('button', { name: 'Hiện đáp án' }).click()
  await expect(page.getByRole('group', { name: 'Chấm điểm' })).toBeVisible()
  await expectNoHorizontalOverflow(page, '/ (mặt sau thẻ)')
})
