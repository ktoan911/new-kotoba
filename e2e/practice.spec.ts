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
  await expect(page.locator('.nav-link[aria-current="page"]')).toContainText('Học')
  await page.getByRole('radio', { name: 'Đặt câu' }).click()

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
  await expect(page.getByRole('radio', { name: 'Nhập vai' })).toBeVisible()
  expect(asked).toHaveLength(2)
})

const TURN = {
  checkVi: 'Sai trợ từ.',
  feedbackStatus: 'can_sua',
  feedbackCorrectedJa: 'コーヒーをください。',
  feedbackNoteVi: 'Dùng 「を」 trước 「ください」.',
  replyJa: 'ホットとアイス、どちらにしますか？',
  meaningVi: 'Nóng hay đá ạ?',
}
const OPENING = { ...TURN, feedbackStatus: 'none', feedbackCorrectedJa: null, feedbackNoteVi: null, replyJa: 'いらっしゃいませ。ご注文は？', meaningVi: 'Xin mời. Quý khách gọi gì ạ?' }

test('nhập vai ở quán cà phê: mở đầu, gửi câu, nhận góp ý và lời đáp, kết thúc có tổng kết', async ({ page }) => {
  const asked = await mockGroq(page, (n, route) => {
    if (n === 1) return content(route, { ok: true })
    return content(route, 'sentence' in JSON.parse(JSON.parse(route.request().postData()!).messages[1].content) ? TURN : OPENING)
  })
  await loadSampleN5(page)
  await setUpKey(page)
  await page.goto('/#/')
  await page.getByRole('link', { name: 'Luyện giao tiếp' }).click()
  await expect(page.getByRole('radio', { name: 'Nhập vai' })).toBeChecked()
  await page.getByRole('button', { name: 'Bắt đầu' }).click()

  const chat = page.getByRole('list', { name: 'Hội thoại' })
  await expect(chat).toContainText('いらっしゃいませ。ご注文は？')
  const box = page.getByRole('textbox', { name: /^Câu tiếng Nhật của bạn/ })
  await box.fill('コーヒーがください。')
  await box.press('Control+Enter')
  await expect(chat).toContainText('ホットとアイス、どちらにしますか？')
  await expect(chat).toContainText('Nên sửa')
  await expect(chat.getByText('コーヒーをください。')).toBeVisible()
  expect(asked).toHaveLength(3)

  await page.getByRole('button', { name: 'Kết thúc' }).click()
  const summary = page.getByRole('region', { name: 'Tổng kết' })
  await expect(summary).toContainText('Bạn đã nói 1 câu.')
  await expect(summary).toContainText('コーヒーをください。')
  expect(asked).toHaveLength(3)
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
  await page.getByRole('radio', { name: 'Đặt câu' }).click()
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
    await page.getByRole('radio', { name: 'Đặt câu' }).click()
    await page.getByLabel('Câu của bạn').fill('長'.repeat(80))
    await page.getByRole('button', { name: 'Nhận góp ý' }).click()
    await expect(page.getByRole('region', { name: 'Góp ý' })).toBeVisible()
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(360)
  })

  test('nhập vai với câu dài không làm trang tràn ngang', async ({ page }) => {
    await mockGroq(page, (n, route) => {
      if (n === 1) return content(route, { ok: true })
      const long = { ...TURN, replyJa: '長'.repeat(80), feedbackNoteVi: 'a'.repeat(200), feedbackCorrectedJa: '長'.repeat(70) }
      return content(route, 'sentence' in JSON.parse(JSON.parse(route.request().postData()!).messages[1].content) ? long : OPENING)
    })
    await loadSampleN5(page)
    await setUpKey(page)
    await page.goto('/#/luyen')
    await page.getByRole('button', { name: 'Bắt đầu' }).click()
    const box = page.getByRole('textbox', { name: /^Câu tiếng Nhật của bạn/ })
    await box.fill('長'.repeat(90))
    await page.getByRole('button', { name: 'Gửi' }).click()
    await expect(page.getByRole('list', { name: 'Hội thoại' })).toContainText('a'.repeat(50))
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(360)
  })
})
