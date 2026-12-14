import { expect, test, type Page, type Route } from '@playwright/test'
import { loadSampleN5 } from './helpers'

// Groq is mocked: CI has no key and a real call costs quota. The service worker is blocked so every
// request reaches page.route.
test.use({ serviceWorkers: 'block' })

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization,content-type',
  'access-control-allow-methods': 'POST',
}

const FEEDBACK = {
  status: 'can_sua',
  correctedJa: 'コーヒーをください。',
  notesVi: ['Dùng 「を」 cho thứ mình gọi.'],
  targets: [],
}

/** Mocks Groq; returns the user messages of the chat requests it got. */
async function mockGroq(page: Page, reply: (n: number, route: Route) => Promise<void> | void) {
  const asked: string[] = []
  await page.route('https://api.groq.com/**', async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    asked.push(JSON.parse(req.postData() ?? '{}').messages?.[1]?.content ?? '')
    await reply(asked.length, route)
  })
  return asked
}

const content = (route: Route, data: object) =>
  route.fulfill({
    status: 200,
    headers: { ...CORS, 'content-type': 'application/json' },
    body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(data) }, finish_reason: 'stop' }] }),
  })

async function setUpKey(page: Page) {
  await page.goto('/#/settings')
  await page.getByLabel('Khóa API Groq').fill('gsk_e2e')
  await page.getByRole('button', { name: 'Kiểm tra và lưu' }).click()
  await expect(page.getByText(/Đã thiết lập trên thiết bị này/)).toBeVisible()
}

test('thiết lập khóa Groq rồi Đặt câu từ màn Học; không gửi gì khi mở trang hay khi gõ', async ({ page }) => {
  const asked = await mockGroq(page, (n, route) => content(route, n === 1 ? { ok: true } : FEEDBACK))
  await loadSampleN5(page)
  await expect(page.getByRole('link', { name: 'Luyện giao tiếp' })).toHaveCount(0)

  await setUpKey(page)
  expect(asked).toHaveLength(1) // the probe

  await page.goto('/#/')
  await page.getByRole('link', { name: 'Luyện giao tiếp' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Luyện giao tiếp' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Học hôm nay' }).or(page.locator('.nav-link[aria-current="page"]'))).toContainText('Học')

  const box = page.getByLabel('Câu của bạn')
  await box.fill('コーヒーがください。')
  expect(asked).toHaveLength(1)
  await box.press('Control+Enter')
  const result = page.getByRole('region', { name: 'Góp ý' })
  await expect(result).toContainText('Nên sửa')
  await expect(result).toContainText('コーヒーをください。')
  expect(JSON.parse(asked[1])).toEqual({ sentence: 'コーヒーがください。', targets: [] })

  // Reloading the page sends nothing.
  await page.reload()
  await expect(page.getByLabel('Câu của bạn')).toBeVisible()
  expect(asked).toHaveLength(2)
})

test('Groq từ chối vì gửi quá nhanh: báo rõ, giữ câu đang gõ', async ({ page }) => {
  await mockGroq(page, (n, route) =>
    n === 1 ? content(route, { ok: true }) : route.fulfill({
          status: 429,
          headers: { ...CORS, 'content-type': 'application/json' },
          body: JSON.stringify({ error: { message: 'Rate limit reached on requests per minute (RPM). Please try again in 15s.' } }),
        }),
  )
  await loadSampleN5(page)
  await setUpKey(page)
  await page.goto('/#/luyen')
  await page.getByLabel('Câu của bạn').fill('猫です。')
  await page.getByRole('button', { name: 'Nhận góp ý' }).click()
  await expect(page.getByRole('alert')).toHaveText('Đang gửi quá nhanh. Thử lại sau 15 giây.')
  await expect(page.getByLabel('Câu của bạn')).toHaveValue('猫です。')
})

test.describe('360×740', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('Đặt câu có kết quả không làm trang tràn ngang', async ({ page }) => {
    await mockGroq(page, (n, route) =>
      content(route, n === 1 ? { ok: true } : { ...FEEDBACK, correctedJa: '長'.repeat(60), notesVi: ['a'.repeat(200)] }),
    )
    await loadSampleN5(page)
    await setUpKey(page)
    await page.goto('/#/luyen')
    await page.getByLabel('Câu của bạn').fill('長'.repeat(80))
    await page.getByRole('button', { name: 'Nhận góp ý' }).click()
    await expect(page.getByRole('region', { name: 'Góp ý' })).toBeVisible()
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(360)
  })
})
