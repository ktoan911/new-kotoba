import { expect, test } from './fixtures'
import { frontText, loadSampleN5, navBadge, newCount, studyCard, tabTo } from './helpers'

// Default settings: 10 new words a day, so the 15-word N5 set starts with Mới = 10.
const NEW_PER_DAY = 10

test('học bộ mẫu N5 chỉ bằng bàn phím: Space lật qua lại, 2 chấm Đã thuộc, U hoàn tác; số Mới, huy hiệu và tiêu đề tab theo ngay', async ({
  page,
}) => {
  await page.goto('/')
  // An assertion, not a click: the flow stays keyboard-only.
  await expect(page.getByRole('button', { name: 'Dùng bộ mẫu N5' })).toBeVisible()
  await tabTo(page, 'Dùng bộ mẫu N5')
  await page.keyboard.press('Enter')

  const card = studyCard(page)
  const flip = page.getByRole('button', { name: 'Lật thẻ' })
  await expect(card).toBeVisible()
  await expect(newCount(page)).toHaveText(String(NEW_PER_DAY))
  await expect(navBadge(page)).toHaveText(String(NEW_PER_DAY))
  await expect(page).toHaveTitle(`(${NEW_PER_DAY}) Kotoba`)

  // Flip back and forth as often as wanted.
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')
  await page.keyboard.press('Space')
  await expect(card).toHaveAccessibleName('Thẻ: mặt sau')
  await page.keyboard.press('Space')
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')
  await page.keyboard.press('Enter')
  await expect(card).toHaveAccessibleName('Thẻ: mặt sau')

  const words: string[] = []
  for (let i = 1; i <= 3; i++) {
    words.push((await frontText(page).textContent()) ?? '')
    if (i > 1) {
      // The same grade again within 350 ms counts as a double press (it would grade an unseen card): a
      // person takes longer than that to read the next card, a script does not.
      await page.waitForTimeout(400)
      await page.keyboard.press('Space')
      await expect(card).toHaveAccessibleName('Thẻ: mặt sau')
    }
    await page.keyboard.press('2')

    // Đã thuộc on a New card moves it to a learning step that is not due yet: it leaves today's count at once,
    // in the header, the nav badge and the tab title, without a reload (a Dexie liveQuery that stopped
    // tracking froze the badge in Chromium only, which fake-indexeddb unit tests cannot catch).
    const left = String(NEW_PER_DAY - i)
    await expect(newCount(page)).toHaveText(left)
    await expect(navBadge(page)).toHaveText(left)
    await expect(page).toHaveTitle(`(${left}) Kotoba`)
    // The next card shows its front, and focus is on "Lật thẻ", so the next Space flips it.
    await expect(card).toHaveAccessibleName('Thẻ: mặt trước')
    await expect(flip).toBeFocused()
  }
  expect(new Set(words).size).toBe(3)

  await page.keyboard.press('u')
  const restored = String(NEW_PER_DAY - 2)
  await expect(newCount(page)).toHaveText(restored)
  await expect(navBadge(page)).toHaveText(restored)
  await expect(page).toHaveTitle(`(${restored}) Kotoba`)
  await expect(frontText(page)).toHaveText(words[2])
  await expect(page.getByText('Hôm nay 2/')).toBeVisible()

  // ← grades "Chưa thuộc" without flipping first: the card stays in today's queue (Ôn).
  await page.keyboard.press('ArrowLeft')
  await expect(newCount(page)).toHaveText(String(NEW_PER_DAY - 3))
  await expect(frontText(page)).not.toHaveText(words[2])
})

test('bằng chuột: chạm lật qua lại, nút chấm, kéo thẻ sang phải để chấm Đã thuộc', async ({ page }) => {
  await loadSampleN5(page)
  const card = studyCard(page)

  await card.click({ position: { x: 30, y: 80 } })
  await expect(card).toHaveAccessibleName('Thẻ: mặt sau')
  await card.click({ position: { x: 30, y: 80 } })
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')

  await page.getByRole('button', { name: /^Chưa thuộc/ }).click()
  await expect(newCount(page)).toHaveText(String(NEW_PER_DAY - 1))

  // A drag from an empty part of the card (a drag over the text would select it).
  const word = await frontText(page).textContent()
  const box = (await card.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 30, y)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) await page.mouse.move(box.x + 30 + step * 35, y + step)
  // While dragged, the "Đã thuộc" label shows on the card.
  await expect(card.locator('.fc-label-right')).toHaveCSS('opacity', '1')
  await page.mouse.up()

  await expect(newCount(page)).toHaveText(String(NEW_PER_DAY - 2))
  await expect(frontText(page)).not.toHaveText(word ?? '')
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')

  // A short drag springs back: nothing is graded and the card does not flip.
  const next = await frontText(page).textContent()
  await page.mouse.move(box.x + 30, y)
  await page.mouse.down()
  await page.mouse.move(box.x + 70, y, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  await expect(newCount(page)).toHaveText(String(NEW_PER_DAY - 2))
  await expect(frontText(page)).toHaveText(next ?? '')
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')
})

test('bôi đen chữ trên thẻ bằng chuột không lật; bấm lên chữ bên cạnh để bỏ vùng chọn cũng không lật; chạm lần nữa thì lật', async ({
  page,
}) => {
  await loadSampleN5(page)
  const card = studyCard(page)
  // The glyphs of the front word (the <p> spans the card's width; the text sits in the middle).
  const text = await frontText(page).evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el.firstChild!)
    const r = range.getBoundingClientRect()
    return { left: r.left, right: r.right, y: r.top + r.height / 2 }
  })
  // Select the first half of the word…
  const middle = (text.left + text.right) / 2
  await page.mouse.move(text.left + 2, text.y)
  await page.mouse.down()
  await page.mouse.move(middle - 2, text.y, { steps: 6 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).not.toBe('')
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')
  await expect(newCount(page)).toHaveText(String(NEW_PER_DAY))

  // …then click its other half: that only clears the selection. The browser clears it on mousedown, before
  // the click event, so the card must remember that something was selected when the press began.
  await page.mouse.click(text.right - 4, text.y)
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')
  await expect(card).toHaveAccessibleName('Thẻ: mặt trước')
  await card.click({ position: { x: 30, y: 80 } })
  await expect(card).toHaveAccessibleName('Thẻ: mặt sau')
})

test.describe('360×640', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true })

  test('thẻ và hai nút chấm nằm gọn trong màn hình, trang không cuộn', async ({ page }) => {
    // Mid-morning, before the reminder time: past it, the "Đến giờ học rồi!" banner sits above the card too.
    await page.clock.setFixedTime(new Date('2026-06-01T10:00:00'))
    await loadSampleN5(page)
    await expect(page.getByRole('button', { name: 'Thông báo', exact: true })).toHaveText('1')
    await expect(page.getByText(/chưa sao lưu dữ liệu/)).toHaveCount(0)
    const known = page.getByRole('button', { name: /^Đã thuộc/ })
    await expect(known).toBeInViewport({ ratio: 1 })
    const nav = await page.locator('.nav').boundingBox()
    const buttons = await known.boundingBox()
    expect(buttons!.y + buttons!.height).toBeLessThanOrEqual(nav!.y)
    const overflow = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('chuông dẫn tới đúng mục Sao lưu và bỏ số nhắc sau khi tải file', async ({ page }) => {
    await loadSampleN5(page)
    const bell = page.getByRole('button', { name: 'Thông báo', exact: true })
    await expect(bell).toHaveText('1')
    await bell.tap()
    const dialog = page.getByRole('dialog', { name: 'Thông báo' })
    await expect(dialog.getByText(/chưa sao lưu dữ liệu/)).toBeInViewport()
    await dialog.getByRole('link', { name: 'Sao lưu' }).tap()
    const backup = page.getByRole('button', { name: 'Sao lưu', exact: true })
    await expect(backup).toBeInViewport({ ratio: 1 })
    const download = page.waitForEvent('download')
    await backup.tap()
    expect((await download).suggestedFilename()).toMatch(/^kotoba-backup-.*\.json$/)
    await page.getByRole('link', { name: /^Học\b/ }).tap()
    await expect(bell).toHaveAccessibleDescription('0 thông báo')
    await expect(bell).toHaveText('')
    await bell.tap()
    await expect(dialog.getByText('Bạn không có thông báo nào.')).toBeVisible()
  })
})
