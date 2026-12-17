import { expect, test, type Locator, type Page } from './fixtures'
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

/** The sample's first card is 学生. The lookup opens on 学. */
async function lookUpFront(page: Page): Promise<Locator> {
  await expect(frontText(page)).toHaveText('学生')
  await selectFront(page)
  await page.getByRole('button', { name: 'Tra Hán tự' }).click()
  const sheet = page.getByRole('dialog', { name: 'Tra Hán tự' })
  await expect(sheet.getByRole('heading', { name: '学' })).toBeVisible()
  await expect(sheet.getByText('HỌC', { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(sheet.getByText('8 nét')).toBeVisible()
  return sheet
}

async function expectMaziiDetails(sheet: Locator) {
  await expect(sheet.getByText('JLPT N5')).toBeVisible()
  await expect(sheet.getByText('ガク', { exact: true })).toBeVisible()
  await expect(sheet.getByText('まな.ぶ', { exact: true })).toBeVisible()
  const meaning = sheet.getByText(/^1\. trường học; cơ sở giáo dục/)
  await expect(meaning).toBeVisible()
  expect(await meaning.textContent()).toContain('cơ sở giáo dục\nVD: 学園 (học viện)')
  await expect(meaning).toHaveCSS('white-space', /^(pre-wrap|pre-line|break-spaces)$/)

  async function expand(label: string, count: number) {
    const details = sheet.locator('details').filter({
      has: sheet.page().locator('summary').filter({ hasText: label }),
    })
    await expect(details).not.toHaveAttribute('open')
    await details.locator('summary').click()
    await expect(details).toHaveAttribute('open', '')
    const items = details.getByRole('listitem')
    await expect(items).toHaveCount(count)
    return items
  }

  const composition = await expand('Cấu tạo', 2)
  await expect(composition.first()).toContainText('TỬ')
  await expect(composition.last()).toHaveText('龸')

  const examples = await expand('Ví dụ', 12)
  await expect(examples.first().getByText('がく', { exact: true })).toBeVisible()
  const lastExample = examples.last()
  for (const text of ['停学', 'ていがく', 'ĐÌNH HỌC', 'sự đình chỉ học tập']) {
    await expect(lastExample.getByText(text, { exact: true })).toBeVisible()
  }

  const comments = await expand('Bình luận', 5)
  const firstComment = comments.first()
  await expect(firstComment.getByText('tamsinhtinh1205', { exact: true })).toBeVisible()
  await expect(firstComment.getByText('Thích 145', { exact: true })).toBeVisible()
  await expect(firstComment.getByText('Không thích 9', { exact: true })).toBeVisible()
  const comment = firstComment.getByText(/^hoàn cảnh: Đứa Con 子/)
  expect(await comment.textContent()).toContain('\n==> là đang Học (学) bài.\n')
  await expect(comment).toHaveCSS('white-space', /^(pre-wrap|pre-line|break-spaces)$/)
  await expect(comments.last().getByText('Niềm Tin', { exact: true })).toBeVisible()
}

async function switchToSei(sheet: Locator) {
  await sheet.getByRole('button', { name: '生', exact: true }).click()
  await expect(sheet.getByRole('heading', { name: '生' })).toBeVisible()
  await expect(sheet.getByText('SANH, SINH', { exact: true })).toBeVisible()
  await expect(sheet.getByText('セイ ショウ', { exact: true })).toBeVisible()
  await expect(sheet.getByText('5 nét')).toBeVisible()
}

test('bôi đen kanji rồi bấm "Tra Hán tự": xem dữ liệu Mazii và chuyển chữ, thẻ không lật hay chấm', async ({ page }) => {
  await loadSampleN5(page)
  await expect(newCount(page)).toHaveText('10')
  const sheet = await lookUpFront(page)
  await expectMaziiDetails(sheet)
  await switchToSei(sheet)

  // The sheet is modal: a tap or a drag where the card is, and the study keys, reach nothing behind it.
  const box = (await studyCard(page).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height / 3, { steps: 8 })
  await page.mouse.up()
  for (const key of ['Space', 'ArrowLeft', 'ArrowRight', '2']) await page.keyboard.press(key)
  await expect(sheet).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(studyCard(page)).toHaveAccessibleName('Thẻ: mặt trước')
  await expect(newCount(page)).toHaveText('10')
  await expect(frontText(page)).toHaveText('学生')

  // The 漢 corner button looks up the whole face without selecting.
  await studyCard(page).getByRole('button', { name: 'Tra các chữ Hán trên thẻ' }).click()
  await expect(sheet.getByRole('heading', { name: '学' })).toBeVisible()
  await switchToSei(sheet)
})

test('tra Hán tự vẫn chạy khi ngoại tuyến (dữ liệu nằm trong service worker)', async ({ page, context }) => {
  await page.goto('/')
  // Once active, the service worker has precached the app and both dictionary files.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await loadSampleN5(page)

  await context.setOffline(true)
  await page.reload()
  await expect(studyCard(page)).toBeVisible()
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)

  const sheet = await lookUpFront(page)
  await expectMaziiDetails(sheet)
  await switchToSei(sheet)
})

test('ngoại tuyến có thể chuyển giữa chữ Mazii, chữ bổ sung và chữ chưa có dữ liệu', async ({ page, context }) => {
  await page.goto('/#/import')
  await page.getByLabel('Dán văn bản hoặc nội dung file').fill('学嘘𠮟龘\tThử tra Hán tự')
  await page.getByLabel('Tên tập mới').fill('Tra chữ')
  await page.getByRole('button', { name: 'Nhập 1 thẻ' }).click()
  await page.getByRole('button', { name: 'Học ngay' }).click()
  await expect(frontText(page)).toHaveText('学嘘𠮟龘')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await page.reload()
  await studyCard(page).getByRole('button', { name: 'Tra các chữ Hán trên thẻ' }).click()

  const sheet = page.getByRole('dialog', { name: 'Tra Hán tự' })
  const select = (char: string) => sheet.getByRole('button', { name: char, exact: true }).click()
  await expect(sheet.getByText('JLPT N5')).toBeVisible()
  await select('嘘')
  await expect(sheet.getByText('HƯ', { exact: true })).toBeVisible()
  await expect(sheet.getByText('lie, falsehood')).toHaveAttribute('lang', 'en')
  await expect(sheet.getByText(/JLPT/)).toHaveCount(0)
  await expect(sheet.locator('details')).toHaveCount(0)
  await select('𠮟')
  await expect(sheet.getByText('SẤT')).toBeVisible()
  await expect(sheet.getByText('しか.る')).toBeVisible()
  await select('龘')
  await expect(sheet.getByText('Chưa có dữ liệu cho chữ này')).toBeVisible()
  await select('学')
  await expect(sheet.getByText(/^1\. trường học; cơ sở giáo dục/)).toBeVisible()
})

test.describe('màn cảm ứng', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`ở 360 px (${colorScheme}), cuộn bình luận vẫn chuyển chữ được`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await loadSampleN5(page)
      await studyCard(page).getByRole('button', { name: 'Tra các chữ Hán trên thẻ' }).tap()
      const sheet = page.getByRole('dialog', { name: 'Tra Hán tự' })
      await expect(sheet.getByRole('heading', { name: '学' })).toBeVisible()
      await sheet.locator('summary').filter({ hasText: 'Bình luận' }).tap()
      await expect(sheet.getByText('tamsinhtinh1205', { exact: true })).toBeInViewport()
      const lastComment = sheet.getByText('Niềm Tin', { exact: true })
      await lastComment.scrollIntoViewIfNeeded()
      await expect(lastComment).toBeInViewport()

      const switcher = sheet.getByRole('group', { name: 'Chọn chữ Hán' })
      await expect(switcher).toBeInViewport({ ratio: 1 })
      const content = sheet.getByRole('region', { name: '学' })
      expect(await content.evaluate((element) => element.scrollWidth)).toBe(
        await content.evaluate((element) => element.clientWidth),
      )
      await switcher.getByRole('button', { name: '生', exact: true }).tap()
      await expect(sheet.getByRole('heading', { name: '生' })).toBeInViewport()
    })
  }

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
    await expect(sheet.getByText('HỌC', { exact: true }).filter({ visible: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(studyCard(page)).toHaveAccessibleName('Thẻ: mặt trước')
    await expect(newCount(page)).toHaveText('10')
  })
})
