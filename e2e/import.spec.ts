import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const SAMPLE = readFileSync(new URL('../public/samples/sample-freetext.txt', import.meta.url), 'utf8')
const DECK = 'Từ của tôi'

// One word already in the deck (さんれつ, studied in between) and two new ones.
const THREE_MORE = ['さんれつ,tham dự, tham gia, có mặt', '勉強,べんきょう học tập MIỄN CƯỜNG', '学校,がっこう trường học HỌC HIỆU'].join(
  '\n',
)

/** Step 1 of Nhập từ: paste the text and go on to step 2. */
async function pasteSource(page: Page, text: string) {
  await page.goto('/#/import')
  await page.getByLabel('Dán văn bản hoặc nội dung file').fill(text)
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(page.getByRole('heading', { name: 'Bước 2: Chọn tập' })).toBeVisible()
}

/** The preview summary count for one label (Từ mới, Cập nhật, Lỗi…). */
function summary(page: Page, label: string) {
  return page.locator('.pv-summary-item').filter({ has: page.getByText(label, { exact: true }) }).locator('dd')
}

test('tạo tập mới từ văn bản tự do mẫu rồi nhập thêm 3 dòng vào chính tập đó: không trùng, từ cũ giữ tiến độ', async ({
  page,
}) => {
  // 1. The sample text into a new deck: 7 words; the reading block without its kanji is an error row.
  await pasteSource(page, SAMPLE)
  await page.getByRole('radio', { name: 'Tạo tập mới' }).check()
  await page.getByLabel('Tên tập mới').fill(DECK)
  await page.getByRole('button', { name: 'Xem trước' }).click()
  await expect(summary(page, 'Từ mới')).toHaveText('7')
  await expect(summary(page, 'Lỗi')).toHaveText('1')
  await page.getByRole('button', { name: 'Xác nhận nhập' }).click()
  await expect(page.getByText('Đã thêm 7 từ')).toBeVisible()

  // 2. Study the deck's first word (file order) so it has progress to keep.
  await page.getByRole('button', { name: 'Học ngay' }).click()
  const card = page.getByRole('region', { name: 'Thẻ đang học' })
  await expect(card.locator('.card-front .char-grid')).toHaveText('さんれつ')
  await page.getByRole('button', { name: 'Hiện đáp án' }).click()
  await page.getByRole('button', { name: /^Dễ/ }).click()
  await expect(card.locator('.card-front .char-grid')).not.toHaveText('さんれつ')

  // 3. Three more lines into the same deck: one update, two new words.
  await pasteSource(page, THREE_MORE)
  await page.getByRole('radio', { name: 'Thêm vào tập có sẵn' }).check()
  await page.getByRole('radio', { name: DECK }).check()
  await page.getByRole('button', { name: 'Xem trước' }).click()
  await expect(summary(page, 'Từ mới')).toHaveText('2')
  await expect(summary(page, 'Cập nhật')).toHaveText('1')
  await expect(page.getByRole('radio', { name: 'Cập nhật nội dung, giữ tiến độ' })).toBeChecked()
  await page.getByRole('button', { name: 'Xác nhận nhập' }).click()
  await expect(page.getByText('Đã thêm 2 từ')).toBeVisible()
  await expect(page.getByText('Đã cập nhật 1 từ')).toBeVisible()

  // 4. Kho từ: the deck has 9 distinct words; さんれつ has the new meaning and kept its progress.
  await page.getByRole('link', { name: 'Xem trong Kho từ' }).click()
  await expect(page.locator('.note-count')).toHaveText('9 từ')
  const words = await page.locator('.note-row:not(.note-head) [data-col="word"]').allTextContents()
  expect(words.map((w) => w.trim()).sort()).toEqual(
    ['さんれつ', '予防', '守衛', '縮小', '一致', '潰す', '粗末', '勉強', '学校'].sort(),
  )
  const sanretsu = page.locator('.note-row').filter({ has: page.locator('[data-col="word"]', { hasText: 'さんれつ' }) })
  await expect(sanretsu.locator('[data-col="meaning"]')).toHaveText('tham dự, tham gia, có mặt')
  // Its recall card is still New (so the word's status stays "Mới"), but the graded card keeps its schedule.
  await expect(sanretsu.locator('[data-col="next"]')).not.toContainText('—')
  await expect(page.getByRole('link', { name: new RegExp(`^${DECK}`) })).toContainText('9 từ')
})
