import { expect, test, type Locator, type Page } from './fixtures'
import { loadSampleN5, studyCard } from './helpers'

const WIDTH = 360

// An iPhone user agent also shows the install hint banner on Học hôm nay, so it is measured too.
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

test.use({ viewport: { width: WIDTH, height: 740 }, userAgent: IPHONE_UA, hasTouch: true })

/** Each route with something that only renders once its data has loaded (not the "Đang tải…" state). */
const ROUTES: { path: string; heading: string; loaded: (page: Page) => Locator }[] = [
  { path: '/', heading: 'Học hôm nay', loaded: (p) => studyCard(p) },
  { path: '/decks', heading: 'Kho từ', loaded: (p) => p.getByRole('link', { name: /^Mẫu N5 15 từ/ }) },
  { path: '/import', heading: 'Nhập thẻ', loaded: (p) => p.getByLabel('Dán văn bản hoặc nội dung file') },
  { path: '/stats', heading: 'Thống kê', loaded: (p) => p.getByRole('heading', { name: 'Lịch học 1 năm' }) },
  { path: '/settings', heading: 'Cài đặt', loaded: (p) => p.getByText('Mọi thay đổi được lưu ngay.') },
  { path: '/about', heading: 'Giới thiệu', loaded: (p) => p.getByRole('table', { name: /Nguồn dữ liệu từ điển/ }) },
  { path: '/notes/new', heading: 'Thêm thẻ', loaded: (p) => p.getByRole('button', { name: 'Lưu', exact: true }) },
  { path: '/quiz', heading: 'Quiz', loaded: (p) => p.getByText('Chưa đủ từ để ra quiz') },
  { path: '/flashcards', heading: 'Lật thẻ tự do', loaded: (p) => studyCard(p) },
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

  // The importer with a preview, including a long unbroken line.
  await page.goto('/#/import')
  await page.getByLabel('Dán văn bản hoặc nội dung file').fill(`猫\tねこ · con mèo\n${'長'.repeat(80)}\t${'a'.repeat(120)}`)
  await expect(page.getByRole('list', { name: 'Số thẻ theo trạng thái' })).toContainText('Mới: 2')
  await expectNoHorizontalOverflow(page, '/import (xem trước)')

  // A deck's word table with two words selected (the floating bulk bar), and a deck dialog.
  await page.goto('/#/decks')
  await page.getByRole('link', { name: /^Mẫu N5/ }).click()
  await page.getByRole('checkbox', { name: /^Chọn / }).first().check()
  const bar = page.getByRole('region', { name: 'Thao tác với các từ đã chọn' })
  await expect(bar).toBeVisible()
  await expectNoHorizontalOverflow(page, '/decks/:id (đã chọn)')
  // Every bulk action is in view without a sideways scroll: the bar's own row, or its ⋯ menu.
  expect(await bar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  for (const name of ['Gắn tag', 'Chuyển tập', 'Tạm ẩn', 'Xóa', 'Bỏ chọn', 'Thao tác khác']) {
    await expect(bar.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
  }
  await bar.getByRole('button', { name: 'Thao tác khác' }).click()
  for (const name of ['Bỏ tag', 'Bỏ tạm ẩn', 'Học lại từ đầu']) {
    await expect(page.getByRole('menuitem', { name })).toBeInViewport({ ratio: 1 })
  }
  await page.keyboard.press('Escape')
  await page.goto('/#/decks')
  await page.getByRole('button', { name: 'Tạo tập mới' }).click()
  await expect(page.getByRole('dialog', { name: 'Tạo tập mới' })).toBeVisible()
  await expectNoHorizontalOverflow(page, '/decks (hộp thoại)')
  await page.keyboard.press('Escape')

  // The deck's word table, and a flipped card with the two grade buttons.
  await page.goto('/#/decks')
  await page.getByRole('link', { name: /^Mẫu N5/ }).click()
  await expect(page.locator('.note-count')).toHaveText('15 từ')
  await expectNoHorizontalOverflow(page, '/decks/:id')

  await page.goto('/#/')
  await page.getByRole('button', { name: 'Lật thẻ' }).click()
  await expect(studyCard(page)).toHaveAccessibleName('Thẻ: mặt sau')
  await expect(page.getByRole('group', { name: 'Chấm điểm' })).toBeVisible()
  await expectNoHorizontalOverflow(page, '/ (mặt sau thẻ)')

  // Chưa thuộc on that card puts it in Từ cần ôn on Thống kê, with its reason and a star.
  await page.keyboard.press('ArrowLeft')
  await page.goto('/#/stats')
  const weak = page.getByRole('list', { name: 'Từ cần ôn' })
  await expect(weak.getByRole('listitem')).toHaveCount(1)
  await expect(weak).toContainText('Chưa thuộc 1/1 lượt · 1 ngày')
  const star = weak.getByRole('button', { name: /^Gắn sao / })
  await star.scrollIntoViewIfNeeded()
  await expect(star).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page, '/stats (Từ cần ôn)')
})
