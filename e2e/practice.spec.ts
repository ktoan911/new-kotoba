import { expect, test, type Page, type Route } from './fixtures'
import { loadSampleN5 } from './helpers'

// The app's AI function (/api/ai, which forwards to DeepInfra) is mocked with OpenAI-style replies: CI has no
// key and a real call costs quota. The fixture signs in. The service worker is blocked so every request
// reaches page.route.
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

/** Mocks /api/ai; returns the user messages of the requests it got (each checked for the account and no model). */
async function mockAi(page: Page, reply: (n: number, route: Route) => Promise<void> | void) {
  const asked: string[] = []
  await page.route('**/api/ai', async (route) => {
    const req = route.request()
    const body = JSON.parse(req.postData() ?? '{}')
    expect(req.headers().authorization).toMatch(/^Bearer [A-Za-z0-9_-]{20,}$/)
    expect(body).not.toHaveProperty('model')
    asked.push(body.messages?.[1]?.content ?? '')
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

test('đã đăng nhập: Đặt câu từ màn Học qua /api/ai; không gửi gì khi mở trang hay khi gõ', async ({ page }) => {
  const asked = await mockAi(page, (_n, route) => content(route, FEEDBACK))
  await loadSampleN5(page)
  expect(asked).toHaveLength(0)

  await page.goto('/#/')
  await page.getByRole('link', { name: 'Luyện giao tiếp' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Luyện giao tiếp' })).toBeVisible()
  await expect(page.locator('.nav-link[aria-current="page"]')).toContainText('Học')
  await page.getByRole('radio', { name: 'Đặt câu' }).click()

  const box = page.getByLabel('Câu của bạn')
  await box.fill('コーヒーがください。')
  expect(asked).toHaveLength(0)
  await box.press('Control+Enter')
  const result = page.getByRole('region', { name: 'Góp ý' })
  await expect(result).toContainText('Nên sửa')
  await expect(result).toContainText('コーヒーをください。')
  expect(JSON.parse(asked[0])).toEqual({ sentence: 'コーヒーがください。', targets: [] })

  // Reloading the page sends nothing.
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Nhập vai' })).toBeVisible()
  expect(asked).toHaveLength(1)
})

const TURN = {
  checkVi: 'Sai trợ từ.',
  replyJa: '修理のご依頼ですね。お部屋番号をお願いできますか。',
  replyVi: 'Anh/chị muốn nhờ sửa nhỉ. Cho tôi xin số phòng.',
  replyKana: 'しゅうりのごいらいですね。おへやばんごうをおねがいできますか。',
  coachStatus: 'nen_sua',
  coachBetterJa: 'エアコンの修理をお願いしたいんですが。',
  coachNoteVi: 'Dùng 「を」 trước 「お願いします」.',
  stepsDone: [2],
  finished: false,
  suggestions: [{ ja: '203号室です。', vi: 'Phòng 203.' }],
}
const OPENING = { ...TURN, checkVi: '', replyJa: 'はい、さくら管理でございます。', replyVi: 'Vâng, công ty quản lý Sakura xin nghe.', replyKana: 'はい、さくらかんりでございます。', coachStatus: 'none', coachBetterJa: null, coachNoteVi: null, stepsDone: [] }
const DEBRIEF = {
  outcome: 'mot_phan',
  outcomeVi: 'Bạn đã nói được điều hoà hỏng.',
  strengthsVi: ['Nói rõ 「冷たい風が出ない」.'],
  fixes: [{ turn: 1, hintVi: 'Xem lại trợ từ đi với 「お願いします」.', betterJa: 'エアコンの修理をお願いしたいんですが。', whyVi: '「を」 đánh dấu việc mình nhờ.' }],
  phrases: [{ ja: '修理に来ていただけますか', kana: 'しゅうりにきていただけますか', vi: 'Nhờ thợ đến sửa (lịch sự)' }],
  nextVi: 'Hẹn giờ thợ đến mà bạn có mặt được.',
}

/** The kind of request: its schema name, and whether a turn carries a learner line. */
function kind(route: Route): 'debrief' | 'turn' | 'opening' {
  const body = JSON.parse(route.request().postData()!)
  if (body.response_format?.json_schema?.name === 'kaiwa_debrief') return 'debrief'
  return 'line' in JSON.parse(body.messages[1].content) ? 'turn' : 'opening'
}

test('nhập vai báo điều hoà hỏng: thẻ vai, mở đầu, gửi câu, góp ý gập lại, tổng kết có tự sửa và lưu cụm thành thẻ', async ({ page }) => {
  const asked = await mockAi(page, (_n, route) => {
    const k = kind(route)
    return content(route, k === 'debrief' ? DEBRIEF : k === 'turn' ? TURN : OPENING)
  })
  await loadSampleN5(page)
  await page.goto('/#/')
  await page.getByRole('link', { name: 'Luyện giao tiếp' }).click()
  await expect(page.getByRole('radio', { name: 'Nhập vai' })).toBeChecked()
  await page.getByRole('radio', { name: /Điều hoà trong phòng bị hỏng/ }).check()
  await page.getByRole('button', { name: 'Xem thẻ vai' }).click()
  await expect(page.getByRole('heading', { name: /Thẻ vai: Điều hoà trong phòng bị hỏng/ })).toBeVisible()
  expect(asked).toHaveLength(0)
  await page.getByRole('button', { name: 'Bắt đầu' }).click()

  const chat = page.getByRole('list', { name: 'Hội thoại' })
  await expect(chat).toContainText('はい、さくら管理でございます。')
  const box = page.getByRole('textbox', { name: /^Câu của bạn/ })
  await box.fill('エアコンの修理がお願いします。')
  await box.press('Control+Enter')
  await expect(chat).toContainText('修理のご依頼ですね。')
  await expect(chat).toContainText('Nên sửa')
  await expect(chat.getByText('エアコンの修理をお願いしたいんですが。')).toBeHidden()
  await expect(page.getByRole('list', { name: 'Các bước' }).locator('li.is-done')).toHaveCount(1)
  expect(asked).toHaveLength(2)

  await page.getByRole('button', { name: 'Kết thúc' }).click()
  const summary = page.getByRole('region', { name: /Tổng kết/ })
  await expect(summary).toContainText('Xong một phần')
  await expect(summary).toContainText('Xem lại trợ từ')
  await expect(summary.getByText('エアコンの修理をお願いしたいんですが。')).toHaveCount(0)
  await summary.getByRole('button', { name: 'Xem cách nói hay hơn' }).click()
  await expect(summary.getByText('エアコンの修理をお願いしたいんですが。')).toBeVisible()
  await summary.getByRole('button', { name: 'Lưu 1 cụm thành thẻ' }).click()
  await expect(summary).toContainText('Đã lưu 1 thẻ vào tập “Hội thoại”')
  expect(asked).toHaveLength(3)
})

test('AI từ chối vì gửi quá nhanh: báo rõ, giữ câu đang gõ', async ({ page }) => {
  await mockAi(page, (_n, route) =>
    route.fulfill({
          status: 429,
          headers: { ...CORS, 'content-type': 'application/json' },
          body: JSON.stringify({ error: { message: 'Too many concurrent requests. Please try again in 15s.' } }),
        }),
  )
  await loadSampleN5(page)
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
    await mockAi(page, (_n, route) =>
      content(route, { ...FEEDBACK, correctedJa: '長'.repeat(60), notesVi: ['a'.repeat(200)] }),
    )
    await loadSampleN5(page)
      await page.goto('/#/luyen')
    await page.getByRole('radio', { name: 'Đặt câu' }).click()
    await page.getByLabel('Câu của bạn').fill('長'.repeat(80))
    await page.getByRole('button', { name: 'Nhận góp ý' }).click()
    await expect(page.getByRole('region', { name: 'Góp ý' })).toBeVisible()
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(360)
  })

  test('nhập vai với câu dài không làm trang tràn ngang', async ({ page }) => {
    await mockAi(page, (_n, route) => {
      const long = { ...TURN, replyJa: '長'.repeat(80), coachNoteVi: 'a'.repeat(200), coachBetterJa: '長'.repeat(70) }
      return content(route, kind(route) === 'turn' ? long : OPENING)
    })
    await loadSampleN5(page)
    await page.goto('/#/luyen')
    await page.getByRole('button', { name: 'Xem thẻ vai' }).click()
    await page.getByRole('button', { name: 'Bắt đầu' }).click()
    const box = page.getByRole('textbox', { name: /^Câu của bạn/ })
    await box.fill('長'.repeat(90))
    await page.getByRole('button', { name: 'Gửi' }).click()
    await expect(page.getByRole('list', { name: 'Hội thoại' })).toContainText('a'.repeat(50))
    await page.getByRole('list', { name: 'Hội thoại' }).getByText(/Góp ý/).click()
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(360)
  })
})
