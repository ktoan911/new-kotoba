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

interface ChatBody {
  messages: { role: string; content: string | null; tool_call_id?: string }[]
  tools?: unknown[]
}

type Reply = { text: string } | { calls: { name: string; args: object }[] }

/**
 * Mocks /api/ai. Each chat request (with `tools`) gets `reply(n, body)`, n counting chat requests from 1;
 * every request must carry the account and no model. Returns the chat bodies and the count of every request.
 */
async function mockAi(page: Page, reply: (n: number, body: ChatBody) => Reply) {
  const chats: ChatBody[] = []
  const all = { count: 0 }
  await page.route('**/api/ai', async (route) => {
    const req = route.request()
    all.count++
    const body = JSON.parse(req.postData() ?? '{}') as ChatBody
    expect(req.headers().authorization).toMatch(/^Bearer [A-Za-z0-9_-]{20,}$/)
    expect(body).not.toHaveProperty('model')
    if (!Array.isArray(body.tools)) return fulfill(route, { content: JSON.stringify({ ok: true }) }, 'stop')
    chats.push(body)
    const r = reply(chats.length, body)
    if ('text' in r) return fulfill(route, { content: r.text }, 'stop')
    const tool_calls = r.calls.map((c, i) => ({
      id: `call_${chats.length}_${i}`,
      type: 'function',
      function: { name: c.name, arguments: JSON.stringify(c.args) },
    }))
    return fulfill(route, { content: null, tool_calls }, 'tool_calls')
  })
  return { chats, all }
}

const fulfill = (route: Route, message: object, finish_reason: string) =>
  route.fulfill({
    status: 200,
    headers: { ...CORS, 'content-type': 'application/json' },
    body: JSON.stringify({ choices: [{ message: { role: 'assistant', ...message }, finish_reason }] }),
  })

/** The JSON of the newest `role: "tool"` message in a chat request. */
function lastToolResult(body: ChatBody): Record<string, unknown> {
  const tool = [...body.messages].reverse().find((m) => m.role === 'tool')
  if (!tool?.content) throw new Error('no tool message in the request')
  return JSON.parse(tool.content)
}

/** The id of a deck as the system prompt lists it: `- Mẫu N5 (id <id>, 15 cards)`. */
function deckIdFromPrompt(body: ChatBody, path: string): string {
  const system = body.messages.find((m) => m.role === 'system')?.content ?? ''
  const m = new RegExp(`^- ${path} \\(id ([^,]+),`, 'm').exec(system)
  if (!m) throw new Error(`deck ${path} not in the system prompt`)
  return m[1]
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' })
const box = (page: Page) => page.getByRole('textbox', { name: 'Nhắn cho trợ lý' })
const chat = (page: Page) => page.getByRole('list', { name: 'Cuộc trò chuyện' })

async function openAssistant(page: Page) {
  await nav(page).getByRole('link', { name: 'Trợ lý' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý' })).toBeVisible()
}

async function ask(page: Page, text: string) {
  await box(page).fill(text)
  await box(page).press('Control+Enter')
  await expect(chat(page).getByText(text, { exact: true })).toBeVisible()
}

test('đã đăng nhập thì có 5 tab và Trợ lý; mở trang hay gõ không gửi gì', async ({ page }) => {
  const { all } = await mockAi(page, () => ({ text: 'không được gọi' }))
  await loadSampleN5(page)
  expect(all.count).toBe(0)
  await expect(nav(page).locator('.nav-label')).toHaveText(['Học', 'Kho từ', 'Thống kê', 'Trợ lý', 'Cài đặt'])

  await openAssistant(page)
  await expect(page.locator('.nav-link[aria-current="page"]')).toHaveText('Trợ lý')
  await expect(page.getByRole('region', { name: 'Gợi ý' })).toBeVisible()
  await expect(box(page)).toBeVisible()
  await box(page).fill('Xin chào')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý' })).toBeVisible()
  expect(all.count).toBe(0)
})

test('thêm 猫 vào Mẫu N5 rồi gắn sao: hiện Đã làm, câu trả lời, và 猫 có trong Kho từ', async ({ page }) => {
  const { chats } = await mockAi(page, (n, body) => {
    if (n === 1) return { calls: [{ name: 'add_cards', args: { deckName: 'Mẫu N5', cards: [{ front: '猫', back: 'ねこ · con mèo' }] } }] }
    if (n === 2) {
      const added = lastToolResult(body).added as { id: string }[]
      return { calls: [{ name: 'card_action', args: { action: 'star', ids: [added[0].id] } }] }
    }
    return { text: 'Đã thêm và gắn sao 猫.' }
  })
  await loadSampleN5(page)
  await openAssistant(page)
  await ask(page, 'thêm 猫 vào Mẫu N5 rồi gắn sao')

  await expect(chat(page)).toContainText('Đã thêm và gắn sao 猫.')
  const done = chat(page).getByRole('list', { name: 'Đã làm' })
  await expect(done.getByRole('listitem')).toHaveText(['Thêm 1 thẻ vào Mẫu N5: 猫', 'Gắn sao 1 thẻ: 猫'])
  expect(chats).toHaveLength(3)
  expect(chats[0].messages.at(-1)).toEqual({ role: 'user', content: 'thêm 猫 vào Mẫu N5 rồi gắn sao' })
  expect(lastToolResult(chats[2])).toEqual({ ok: true })
  await expect(page.getByRole('status')).toHaveCount(0) // not busy any more

  await nav(page).getByRole('link', { name: 'Kho từ' }).click()
  await page.getByRole('link', { name: /^Mẫu N5 16 từ/ }).click()
  await expect(page.locator('.note-count')).toHaveText('16 từ')
  await expect(page.getByRole('button', { name: 'Gắn sao (1)' })).toBeVisible()
  // The table is virtualized: search so the row is rendered.
  await page.getByRole('searchbox', { name: 'Tìm từ' }).fill('猫')
  const row = page.getByRole('table', { name: 'Các từ trong tập' }).getByRole('row', { name: /^Chọn 猫 / })
  await expect(row).toContainText('ねこ · con mèo')
  await expect(row).toContainText('(gắn sao)')
})

test('xóa tập phải xác nhận: Hủy thì giữ tập, Xác nhận thì tập mất khỏi Kho từ', async ({ page }) => {
  const { chats } = await mockAi(page, (n, body) => {
    if (n === 1 || n === 3) return { calls: [{ name: 'deck_action', args: { action: 'delete', deckId: deckIdFromPrompt(body, 'Mẫu N5') } }] }
    if (n === 2) return { text: 'Được, mình không xóa tập Mẫu N5.' }
    return { text: 'Đã xóa tập Mẫu N5.' }
  })
  await loadSampleN5(page)
  await openAssistant(page)

  await ask(page, 'xóa tập Mẫu N5')
  const card = chat(page).getByRole('listitem', { name: 'Cần xác nhận' })
  await expect(card).toContainText('Xóa tập "Mẫu N5" và 15 thẻ trong đó (cả tập con và tiến độ học)?')
  expect(chats).toHaveLength(1) // waits for the learner
  await card.getByRole('button', { name: 'Hủy' }).click()
  await expect(card).toContainText('Đã hủy.')
  await expect(card.getByRole('button')).toHaveCount(0)
  await expect(chat(page)).toContainText('Được, mình không xóa tập Mẫu N5.')
  expect(lastToolResult(chats[1])).toHaveProperty('cancelled')

  await nav(page).getByRole('link', { name: 'Kho từ' }).click()
  await expect(page.getByRole('link', { name: /^Mẫu N5 15 từ/ })).toBeVisible()

  await openAssistant(page)
  await ask(page, 'xóa đi')
  const second = chat(page).getByRole('listitem', { name: 'Cần xác nhận' }).nth(1)
  await second.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(second).toContainText('Đã xác nhận.')
  await expect(chat(page).getByRole('list', { name: 'Đã làm' })).toHaveText('Xóa tập Mẫu N5')
  await expect(chat(page)).toContainText('Đã xóa tập Mẫu N5.')
  expect(chats).toHaveLength(4)
  expect(lastToolResult(chats[3])).toEqual({ ok: true })

  await nav(page).getByRole('link', { name: 'Kho từ' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Kho từ' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Mẫu N5/ })).toHaveCount(0)
})

test('open_screen mở Thống kê; quay lại Trợ lý vẫn còn cuộc trò chuyện với "Mở lại màn này"', async ({ page }) => {
  await mockAi(page, (n) => (n === 1 ? { calls: [{ name: 'open_screen', args: { screen: 'stats' } }] } : { text: 'Mình đã mở Thống kê cho bạn.' }))
  await loadSampleN5(page)
  await openAssistant(page)
  await box(page).fill('mở thống kê')
  await box(page).press('Control+Enter')

  await expect(page).toHaveURL(/#\/stats$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Thống kê' })).toBeVisible()

  await openAssistant(page)
  await expect(page).toHaveURL(/#\/tro-ly$/)
  await expect(chat(page)).toContainText('mở thống kê')
  await expect(chat(page)).toContainText('Mình đã mở Thống kê cho bạn.')
  const again = chat(page).getByRole('link', { name: 'Mở lại màn này' })
  await expect(again).toBeVisible()
  // Coming back does not open Thống kê a second time.
  await expect(page).toHaveURL(/#\/tro-ly$/)
  await again.click()
  await expect(page).toHaveURL(/#\/stats$/)
})

test.describe('360×740', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('câu trả lời dài và dòng Đã làm dài không làm trang tràn ngang; 5 tab vừa màn', async ({ page }) => {
    await mockAi(page, (n) =>
      n === 1
        ? { calls: [{ name: 'add_cards', args: { deckName: 'Mẫu N5', cards: [{ front: 'b'.repeat(200), back: 'c'.repeat(200) }] } }] }
        : { text: 'a'.repeat(300) },
    )
    await loadSampleN5(page)
      await openAssistant(page)
    await box(page).fill('d'.repeat(300))
    await box(page).press('Control+Enter')
    await expect(chat(page)).toContainText('a'.repeat(300))
    // A ✓ line shows each front cut to 30 characters.
    await expect(chat(page).getByRole('list', { name: 'Đã làm' })).toHaveText(`Thêm 1 thẻ vào Mẫu N5: ${'b'.repeat(30)}`)

    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(360)
    const links = nav(page).getByRole('link')
    await expect(links).toHaveCount(5)
    for (const link of await links.all()) await expect(link).toBeInViewport({ ratio: 1 })
  })
})

/**
 * A long chat on a phone: only the messages scroll, the composer stays above the tab bar, and coming back to
 * Trợ lý opens on the newest message, not the first.
 */
async function longChatOnPhone(page: Page) {
  await mockAi(page, (n) => ({ text: `Trả lời ${n}\n\n${'Một dòng giải thích khá dài để chiếm chỗ. '.repeat(6)}` }))
  await loadSampleN5(page)
  await openAssistant(page)
  for (let i = 1; i <= 6; i++) {
    await ask(page, `Câu hỏi ${i}`)
    await expect(chat(page)).toContainText(`Trả lời ${i}`)
  }
  const newest = chat(page).getByText('Trả lời 6')
  await expect(newest).toBeInViewport()
  await expect(box(page)).toBeInViewport({ ratio: 1 })

  // Away and back: the screen opens at the end of the chat.
  await nav(page).getByRole('link', { name: /Thống kê/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Thống kê' })).toBeVisible()
  await openAssistant(page)
  await expect(newest).toBeInViewport()
  await expect(chat(page).getByText('Câu hỏi 1', { exact: true })).not.toBeInViewport()
  await expect(box(page)).toBeInViewport({ ratio: 1 })

  // The window itself does not scroll; reading back up moves only the messages.
  const pageScroll = () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  expect(await pageScroll()).toBeLessThanOrEqual(0)
  await page.locator('.assistant-scroll').evaluate((el) => el.scrollTo(0, 0))
  await expect(chat(page).getByText('Câu hỏi 1', { exact: true })).toBeInViewport()
  await expect(box(page)).toBeInViewport({ ratio: 1 })
  await expect(nav(page)).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  // Sending, even while reading back up, brings the chat to the end.
  await ask(page, 'Câu hỏi 7')
  await expect(chat(page).getByText('Trả lời 7')).toBeInViewport()
}

test.describe('điện thoại 390×844: cuộc trò chuyện dài', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('trong trình duyệt: ô gõ đứng yên, vào lại thấy tin mới nhất', async ({ page }) => {
    await longChatOnPhone(page)
  })

  test('mở từ icon màn hình chính: như trên', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true })
    })
    await longChatOnPhone(page)
    await expect(page.locator('html')).toHaveAttribute('data-shell', '')
  })
})
