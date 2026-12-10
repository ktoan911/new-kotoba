import { expect, type Locator, type Page } from '@playwright/test'

/**
 * A fresh browser context installs the service worker, which shows a 4 s "Đã sẵn sàng dùng ngoại tuyến"
 * toast, and iPhone user agents also get the install hint banner. Neither is part of a flow under test:
 * keyboard steps ignore them and Playwright's clicks wait until a toast no longer covers the target.
 */

/** The "Mới" count in the study header. */
export function newCount(page: Page): Locator {
  return page.locator('.study-count-new .study-count-num')
}

/** The due-count badge on the "Học hôm nay" tab. */
export function navBadge(page: Page): Locator {
  return page.locator('.nav-badge')
}

/** The flashcard on Học hôm nay; its name says which face shows ("Thẻ: mặt trước" / "Thẻ: mặt sau"). */
export function studyCard(page: Page): Locator {
  return page.getByRole('group', { name: /^Thẻ: mặt/ })
}

/** The front text of the card on screen, whichever face shows. */
export function frontText(page: Page): Locator {
  return studyCard(page).locator('.fc-face-front .card-text')
}

/** Opens Học hôm nay on an empty store and adds the bundled 15-word N5 set from the empty state. */
export async function loadSampleN5(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng bộ mẫu N5' }).click()
  await expect(studyCard(page)).toBeVisible()
}

/** Presses Tab until the focused element has the given accessible text (keyboard-only navigation). */
export async function tabTo(page: Page, text: string, maxPresses = 60): Promise<void> {
  for (let i = 0; i < maxPresses; i++) {
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')
    if (focused === text) return
  }
  throw new Error(`Tab never reached "${text}"`)
}
