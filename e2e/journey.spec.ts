import { expect, test, type Page } from '@playwright/test'
import { frontText, loadSampleN5, newCount, studyCard } from './helpers'

// The full path of a new user. Pieces are covered in depth by study, import, browse, kanji, offline and
// layout; this spec only checks that the hand-offs between screens hold together.

const PASTED = '猫\tcon mèo\n犬\tcon chó'

/** The count on one status chip of the import preview. */
function chip(page: Page, label: string) {
  return page
    .getByRole('list', { name: 'Số thẻ theo trạng thái' })
    .getByRole('listitem')
    .filter({ hasText: new RegExp(`^${label}:`) })
    .locator('strong')
}

test('app trống: "Dùng bộ mẫu N5", lật qua lại, vuốt phải, chấm bằng ←, hoàn tác', async ({ page }) => {
  await loadSampleN5(page)
  await expect(newCount(page)).toHaveText('10')
  const card = studyCard(page)

  await page.getByRole('button', { name: 'Lật thẻ' }).click()
  await expect(card).toHaveAccessibleName('Thẻ: mặt sau')
  await page.getByRole('button', { name: 'Lật thẻ' }).click()
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')

  // Swipe right (from an empty part of the card): graded "Đã thuộc".
  const box = (await card.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 30, y)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) await page.mouse.move(box.x + 30 + step * 35, y + step)
  await page.mouse.up()
  await expect(newCount(page)).toHaveText('9')

  // ← = "Chưa thuộc" on the next card, then U takes it back.
  const second = await frontText(page).textContent()
  await page.keyboard.press('ArrowLeft')
  await expect(newCount(page)).toHaveText('8')
  await expect(frontText(page)).not.toHaveText(second ?? '')
  await page.keyboard.press('u')
  await expect(newCount(page)).toHaveText('9')
  await expect(frontText(page)).toHaveText(second ?? '')
})

test('dán 猫/犬 vào tập mới, học hết, "Lật thẻ tự do" từ màn xong; dán lại thì cả hai là "Trùng"', async ({ page }) => {
  await page.goto('/#/import')
  await page.getByLabel('Dán văn bản hoặc nội dung file').fill(PASTED)
  await expect(page.getByRole('radio', { name: 'Tab' })).toBeChecked()
  await expect(chip(page, 'Mới')).toHaveText('2')
  await page.getByLabel('Tên tập mới').fill('Thú vật')
  await page.getByRole('button', { name: 'Nhập 2 thẻ' }).click()
  await expect(page.getByText('Đã thêm 2 thẻ, cập nhật 0 thẻ.')).toBeVisible()

  // Study both cards: a new card is shown a second time after its first "Đã thuộc" (learning step), so it
  // takes two grades each. The same grade twice within 350 ms is a double press and ignored, hence the pause.
  await page.getByRole('button', { name: 'Học ngay' }).click()
  for (let grades = 1; grades <= 4; grades++) {
    await expect(studyCard(page)).toBeVisible()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByText(`Hôm nay ${grades}/`)).toBeVisible()
    await page.waitForTimeout(400)
  }
  await expect(page.getByRole('heading', { name: 'Xong bài hôm nay' })).toBeVisible()

  await page.getByRole('link', { name: 'Lật thẻ tự do' }).click()
  await expect(page).toHaveURL(/#\/flashcards$/)
  await expect(page.locator('.browse-count')).toHaveText('1 / 2')

  // The same text again: nothing new.
  await page.goto('/#/import')
  await page.getByLabel('Dán văn bản hoặc nội dung file').fill(PASTED)
  await page.getByRole('radio', { name: 'Tập có sẵn' }).check()
  await page.getByLabel('Tập', { exact: true }).selectOption({ label: 'Thú vật' })
  await expect(chip(page, 'Trùng')).toHaveText('2')
  await expect(chip(page, 'Mới')).toHaveText('0')
})
