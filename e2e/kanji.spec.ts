import { expect, test, type Page } from '@playwright/test'
import { frontText, loadSampleN5, newCount, studyCard } from './helpers'

/** Selects the whole front text of the study card, as a mouse drag over it would. */
async function selectFront(page: Page): Promise<void> {
  await frontText(page).evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el.firstChild!)
    const sel = document.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

/** The sample's first card is 学生: selecting it and pressing "Tra Hán tự" lists 学 HỌC and 生 SINH. */
async function lookUpFront(page: Page): Promise<void> {
  await expect(frontText(page)).toHaveText('学生')
  await selectFront(page)
  await page.getByRole('button', { name: 'Tra Hán tự' }).click()
  const sheet = page.getByRole('dialog', { name: 'Tra Hán tự' })
  await expect(sheet.getByRole('heading', { name: '学' })).toBeVisible()
  await expect(sheet.getByText('HỌC', { exact: true })).toBeVisible()
  await expect(sheet.getByText(/^SINH(,|$)/)).toBeVisible()
  await expect(sheet.getByText('8 nét')).toBeVisible()
}

test('bôi đen kanji trên thẻ rồi bấm "Tra Hán tự": bảng hiện âm Hán Việt viết hoa; thẻ không lật, không chấm', async ({ page }) => {
  await loadSampleN5(page)
  await expect(newCount(page)).toHaveText('10')
  await lookUpFront(page)

  // The sheet is modal: a tap or a drag where the card is, and the study keys, reach nothing behind it.
  const box = (await studyCard(page).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height / 3, { steps: 8 })
  await page.mouse.up()
  for (const key of ['Space', 'ArrowLeft', 'ArrowRight', '2']) await page.keyboard.press(key)
  await expect(page.getByRole('dialog', { name: 'Tra Hán tự' })).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(studyCard(page)).toHaveAccessibleName('Thẻ: mặt trước')
  await expect(newCount(page)).toHaveText('10')
  await expect(frontText(page)).toHaveText('学生')

  // The 漢 corner button looks up the whole face without selecting.
  await studyCard(page).getByRole('button', { name: 'Tra các chữ Hán trên thẻ' }).click()
  await expect(page.getByRole('dialog', { name: 'Tra Hán tự' }).getByText(/^SINH(,|$)/)).toBeVisible()
})

test('tra Hán tự vẫn chạy khi ngoại tuyến (dữ liệu nằm trong service worker)', async ({ page, context }) => {
  await page.goto('/')
  // The service worker has precached the app, kanji.json included, once it is active.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await loadSampleN5(page)

  await context.setOffline(true)
  await page.reload()
  await expect(studyCard(page)).toBeVisible()
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)

  await lookUpFront(page)
})

test.describe('màn cảm ứng', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('chạm nút "Tra Hán tự" (neo ở mép dưới thẻ, trên chỗ "Lật thẻ") mở bảng; thẻ không lật, không chấm', async ({ page }) => {
    await loadSampleN5(page)
    await expect(newCount(page)).toHaveText('10')
    await expect(frontText(page)).toHaveText('学生')
    await selectFront(page)
    const chip = page.getByRole('button', { name: 'Tra Hán tự' })
    await expect(chip).toBeVisible()
    // On Chrome for Android and iOS Safari the tap's compat mouse events and click may come in a later task
    // than its touchend, and the tap may already have cleared the selection. Played out step by step: the
    // touch is pressed and lifted, the selection goes, and the click comes 300 ms later.
    await chip.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, button: 0, bubbles: true })
    await chip.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, button: 0, bubbles: true })
    await page.evaluate(() => document.getSelection()?.removeAllRanges())
    await page.waitForTimeout(300)
    // The chip is still there, keeping the selected text: the click lands on it, not on "Lật thẻ" below.
    await expect(chip).toBeVisible()
    const box = (await chip.boundingBox())!
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)

    const sheet = page.getByRole('dialog', { name: 'Tra Hán tự' })
    await expect(sheet.getByText('HỌC', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(studyCard(page)).toHaveAccessibleName('Thẻ: mặt trước')
    await expect(newCount(page)).toHaveText('10')
  })
})
