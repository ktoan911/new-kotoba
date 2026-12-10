import { expect, test, type Locator, type Page } from '@playwright/test'
import { loadSampleN5 } from './helpers'

const WIDTH = 360

// An iPhone user agent also shows the install hint banner on Học hôm nay, so it is measured too.
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

test.use({ viewport: { width: WIDTH, height: 740 }, userAgent: IPHONE_UA, hasTouch: true })

/** Each route with something that only renders once its data has loaded (not the "Đang tải…" state). */
const ROUTES: { path: string; heading: string; loaded: (page: Page) => Locator }[] = [
  { path: '/', heading: 'Học hôm nay', loaded: (p) => p.getByRole('region', { name: 'Thẻ đang học' }) },
  { path: '/practice', heading: 'Luyện tập', loaded: (p) => p.getByText('Tính năng này có ở giai đoạn 3') },
  { path: '/lookup', heading: 'Tra từ', loaded: (p) => p.getByText('Tính năng này có ở giai đoạn 2') },
  { path: '/decks', heading: 'Kho từ', loaded: (p) => p.getByRole('link', { name: /^Mẫu N5 15 từ/ }) },
  { path: '/import', heading: 'Nhập từ', loaded: (p) => p.getByLabel('Dán văn bản hoặc nội dung file') },
  { path: '/stats', heading: 'Thống kê', loaded: (p) => p.getByRole('heading', { name: 'Lịch học 1 năm' }) },
  { path: '/settings', heading: 'Cài đặt', loaded: (p) => p.getByText('Mọi thay đổi được lưu ngay.') },
  { path: '/about', heading: 'Giới thiệu', loaded: (p) => p.getByRole('table', { name: /Nguồn dữ liệu từ điển/ }) },
  { path: '/notes/new', heading: 'Thêm từ', loaded: (p) => p.getByRole('button', { name: 'Lưu', exact: true }) },
]

async function expectNoHorizontalOverflow(page: Page, where: string) {
  // Measure the loaded screen: StatsPage and SettingsPage show their <h1> while still loading.
  await expect(page.getByRole('status').filter({ hasText: 'Đang tải' })).toHaveCount(0)
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width, `${where}: scrollWidth ${width} > ${WIDTH}`).toBeLessThanOrEqual(WIDTH)
}

test('360×740: không route nào tràn ngang khi có dữ liệu mẫu', async ({ page }) => {
  await loadSampleN5(page)
  await expect(page.getByText('Cài Kotoba lên màn hình chính', { exact: false })).toBeVisible()

  for (const { path, heading, loaded } of ROUTES) {
    await page.goto(`/#${path}`)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expect(loaded(page)).toBeVisible()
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
