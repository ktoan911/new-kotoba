import { expect, test, type Page } from '@playwright/test'
import { frontText } from './helpers'

const DECK = 'Từ của tôi'

// " - " between the faces: the importer guesses it. The first line has no back, so it is skipped
// (a line without a separator after a full card would be read as the rest of that card's back instead).
const FIRST = [
  '金',
  'さんれつ - tham dự',
  '予防 - phòng ngừa',
  '守衛 - bảo vệ',
  '縮小 - thu nhỏ',
  '一致 - nhất trí',
  '潰す - nghiền nát',
  '粗末 - thô sơ',
].join('\n')

// Tab between the faces: one card already in the deck (さんれつ, studied in between) and two new ones.
const THREE_MORE = ['さんれつ\ttham dự, tham gia, có mặt', '勉強\tべんきょう · học tập', '学校\tがっこう · trường học'].join('\n')

/** The count on one status chip of the preview (Mới, Cập nhật, Trùng, Thiếu mặt). */
function chip(page: Page, label: string) {
  return page
    .getByRole('list', { name: 'Số thẻ theo trạng thái' })
    .getByRole('listitem')
    .filter({ hasText: new RegExp(`^${label}:`) })
    .locator('strong')
}

test('dán văn bản vào tập mới rồi nhập thêm 3 dòng vào chính tập đó: không trùng, thẻ cũ giữ tiến độ', async ({ page }) => {
  // 1. Seven cards into a new deck; the line without a back is shown as "Thiếu mặt" and skipped.
  await page.goto('/#/import')
  await page.getByLabel('Dán văn bản hoặc nội dung file').fill(FIRST)
  await expect(page.getByRole('radio', { name: 'Gạch ngang ( - )' })).toBeChecked()
  await expect(chip(page, 'Mới')).toHaveText('7')
  await expect(chip(page, 'Thiếu mặt')).toHaveText('1')
  await expect(page.getByRole('radio', { name: 'Tập mới' })).toBeChecked()
  await page.getByLabel('Tên tập mới').fill(DECK)
  await page.getByRole('button', { name: 'Nhập 7 thẻ' }).click()
  await expect(page.getByText('Đã thêm 7 thẻ, cập nhật 0 thẻ.')).toBeVisible()

  // 2. Study the deck's first card (file order) so it has progress to keep.
  await page.getByRole('button', { name: 'Học ngay' }).click()
  await expect(frontText(page)).toHaveText('さんれつ')
  await page.getByRole('button', { name: 'Lật thẻ' }).click()
  await page.getByRole('button', { name: /^Đã thuộc/ }).click()
  await expect(frontText(page)).not.toHaveText('さんれつ')

  // 3. Three more lines into the same deck: one update, two new cards.
  await page.goto('/#/import')
  await page.getByLabel('Dán văn bản hoặc nội dung file').fill(THREE_MORE)
  await expect(page.getByRole('radio', { name: 'Tab' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Tập có sẵn' })).toBeChecked()
  await page.getByLabel('Tập', { exact: true }).selectOption({ label: DECK })
  await expect(chip(page, 'Mới')).toHaveText('2')
  await expect(chip(page, 'Cập nhật')).toHaveText('1')
  await page.getByRole('button', { name: 'Nhập 3 thẻ' }).click()
  await expect(page.getByText('Đã thêm 2 thẻ, cập nhật 1 thẻ.')).toBeVisible()

  // 4. Kho từ: the deck has 9 distinct cards; さんれつ has the new back and kept its progress.
  await page.getByRole('link', { name: 'Xem trong Kho từ' }).click()
  await expect(page.locator('.note-count')).toHaveText('9 từ')
  const fronts = await page.locator('.note-row:not(.note-head) [data-col="front"]').allTextContents()
  expect(fronts.map((w) => w.trim()).sort()).toEqual(
    ['さんれつ', '予防', '守衛', '縮小', '一致', '潰す', '粗末', '勉強', '学校'].sort(),
  )
  const sanretsu = page.locator('.note-row').filter({ has: page.locator('[data-col="front"]', { hasText: 'さんれつ' }) })
  await expect(sanretsu.locator('[data-col="back"]')).toHaveText('tham dự, tham gia, có mặt')
  await expect(sanretsu.locator('[data-col="next"]')).not.toContainText('—')
})
