import { expect, test, type Page } from './fixtures'
import { studyCard } from './helpers'

// Sign-in by password (spec 2026-12-15 accounts §5.2). The app's server is the fake of ./fixtures.

const field = (page: Page) => page.getByLabel('Mật khẩu', { exact: true })
const loginHeading = (page: Page) => page.getByRole('heading', { name: 'Kotoba', level: 1 })
const sampleButton = (page: Page) => page.getByRole('button', { name: 'Dùng bộ mẫu N5' })

async function signIn(page: Page, password: string, create = false) {
  await field(page).fill(password)
  await field(page).press('Enter')
  if (create) await page.getByRole('button', { name: 'Tạo tài khoản mới' }).click()
}

async function signOut(page: Page) {
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await page.getByRole('dialog', { name: 'Đăng xuất?' }).getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(loginHeading(page)).toBeVisible()
}

test.describe('signed out', () => {
  test.use({ signedIn: false })

  test.describe('at 360 px', () => {
    test.use({ viewport: { width: 360, height: 640 }, hasTouch: true })

    for (const colorScheme of ['light', 'dark'] as const) {
      test(`the sign-in screen fits without sideways scrolling (${colorScheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme })
        await page.goto('/')
        await expect(loginHeading(page)).toBeVisible()
        await expect(field(page)).toBeFocused()
        await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeVisible()
        await expect(page.getByText(/Mật khẩu chính là tài khoản/)).toBeVisible()
        // Nothing of the app behind it: no tabs, no database.
        await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toHaveCount(0)
        expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => n?.startsWith('kotoba')))).toEqual([])

        await field(page).fill('chưa có')
        await field(page).press('Enter')
        await expect(page.getByText('Chưa có tài khoản với mật khẩu này.')).toBeVisible()
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect(overflow).toBe(0)
      })
    }
  })

  test('an unknown password asks first; Nhập lại retries; Tạo tài khoản mới opens an empty app', async ({ page, api }) => {
    api.register('đúng rồi')
    await page.goto('/')
    await signIn(page, 'gõ nhầm')
    await expect(page.getByText('Chưa có tài khoản với mật khẩu này.')).toBeVisible()
    await page.getByRole('button', { name: 'Nhập lại' }).click()
    await expect(field(page)).toHaveValue('')
    await expect(field(page)).toBeFocused()

    await signIn(page, 'abc')
    await expect(page.getByText('Mật khẩu cần ít nhất 4 ký tự.')).toBeVisible()

    await signIn(page, 'mật khẩu mới', true)
    await expect(sampleButton(page)).toBeVisible()
    await expect(loginHeading(page)).toHaveCount(0)
    // gõ nhầm, mật khẩu mới, then mật khẩu mới with create ("abc" never left the page)
    expect(api.hits.account).toBe(3)
  })

  test('two accounts on one browser never see each other’s decks', async ({ page, api }) => {
    const a = api.register('mật-khẩu-chủ-app', true)
    await page.goto('/')
    await signIn(page, 'mật-khẩu-chủ-app')
    await sampleButton(page).click()
    await expect(studyCard(page)).toBeVisible()
    // The sample went up to account A.
    await expect.poll(() => api.rows(a.token).filter((r) => r.tbl === 'notes').length).toBe(15)

    await signOut(page)
    await signIn(page, 'người khác', true)
    await expect(sampleButton(page)).toBeVisible()
    await page.goto('/#/decks')
    await expect(page.getByText('Mẫu N5')).toHaveCount(0)

    await signOut(page)
    await signIn(page, 'mật-khẩu-chủ-app')
    await expect(studyCard(page)).toBeVisible()
    await page.goto('/#/decks')
    await expect(page.getByText('Mẫu N5').first()).toBeVisible()
  })

  test('a new device of an account pulls its decks from the server', async ({ page, api }) => {
    const a = api.register('máy cũ')
    await page.goto('/')
    await signIn(page, 'máy cũ')
    await sampleButton(page).click()
    await expect.poll(() => api.rows(a.token).filter((r) => r.tbl === 'notes').length).toBe(15)

    // Another browser: nothing on it but the same server.
    const other = await page.context().browser()!.newContext()
    await other.route('**/api/account', (r) => api.account(r))
    await other.route('**/api/sync', (r) => api.sync(r))
    const phone = await other.newPage()
    await phone.goto('/')
    await signIn(phone, 'máy cũ')
    await expect(studyCard(phone)).toBeVisible()
    await other.close()
  })
})

test('Đăng xuất in Cài đặt goes back to the sign-in screen, and stays there after a reload', async ({ page }) => {
  await page.goto('/#/settings')
  await expect(page.getByText('Đã đăng nhập · Tài khoản chính')).toBeVisible()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  const dialog = page.getByRole('dialog', { name: 'Đăng xuất?' })
  await expect(dialog).toContainText('vẫn nằm trên máy')
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  await expect(dialog).toHaveCount(0)

  await signOut(page)
  expect(await page.evaluate(() => localStorage.getItem('kotoba.account'))).toBeNull()
  await page.reload()
  await expect(loginHeading(page)).toBeVisible()
})

test('another account that claims to be the owner’s gets its own empty database, not the owner’s', async ({ page }) => {
  // Signed in as the owner (the fixture): the sample goes into `kotoba`, which this account now owns.
  await page.goto('/')
  await sampleButton(page).click()
  await expect(studyCard(page)).toBeVisible()

  await page.evaluate(() => localStorage.setItem('kotoba.account', JSON.stringify({ token: 'forgedtoken'.padEnd(24, '0'), legacy: true })))
  await page.reload()
  await expect(sampleButton(page)).toBeVisible()
  await page.goto('/#/decks')
  await expect(page.getByText('Mẫu N5')).toHaveCount(0)
  await page.goto('/#/settings')
  await expect(page.getByText('Đã đăng nhập', { exact: true })).toBeVisible()
  const stored = await page.evaluate(() => localStorage.getItem('kotoba.account'))
  expect(JSON.parse(stored ?? 'null')).toMatchObject({ legacy: false })
})
