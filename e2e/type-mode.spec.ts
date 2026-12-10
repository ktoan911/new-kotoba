import { expect, test } from '@playwright/test'
import { loadSampleN5, navBadge, newCount } from './helpers'

/** Romaji answers for the bundled N5 set, by meaning (the front of a Việt → Nhật card). */
const ROMAJI: Record<string, string> = {
  'học sinh, sinh viên': 'gakusei',
  'giáo viên, thầy giáo, cô giáo': 'sensei',
  'trường học': 'gakkou',
  'tiếng Nhật': 'nihongo',
  'bạn, bạn bè': 'tomodachi',
  'tàu điện': 'densha',
  'thời gian, giờ': 'jikan',
  'thời tiết': 'tenki',
  nước: 'mizu',
  'mỗi ngày, hằng ngày': 'mainichi',
  ăn: 'taberu',
  uống: 'nomu',
  'to, lớn': 'ookii',
  mới: 'atarashii',
  'cà phê': 'ko-hi-',
}

test('chế độ gõ, Việt → Nhật: ô nhập có focus ngay khi tải trang, gõ romaji có u/e không chạy phím tắt', async ({
  page,
}) => {
  await loadSampleN5(page)
  await page.getByText('Tùy chọn học').click()
  await page.getByRole('combobox', { name: 'Kiểu ôn' }).selectOption('Gõ đáp án')
  await page.getByRole('combobox', { name: 'Chiều thẻ' }).selectOption('Việt → Nhật')
  // A fresh page load: nothing has been clicked or graded on this page yet.
  await page.reload()

  const card = page.getByRole('region', { name: 'Thẻ đang học' })
  const input = page.getByRole('textbox', { name: 'Gõ cách đọc hoặc chữ Nhật' })
  const grades = page.getByRole('group', { name: 'Chấm điểm' })
  await expect(input).toBeFocused()
  await expect(newCount(page)).toHaveText('10')

  for (let i = 1; i <= 3; i++) {
    const meaning = ((await card.locator('.card-meaning-lg').textContent()) ?? '').trim()
    const answer = ROMAJI[meaning]
    expect(answer, meaning).toBeDefined()
    await expect(input).toBeFocused()
    // Typed straight away, never clicking the field: u and e must land in it, not undo or open the editor.
    await page.keyboard.type(answer)
    await expect(input).toHaveValue(answer)
    await page.keyboard.press('Enter')
    await expect(card.getByText('Đúng', { exact: true })).toBeVisible()
    await page.keyboard.press('Enter')
    const good = grades.getByRole('button', { name: /^Nhớ/ })
    await expect(good).toBeFocused()
    await expect(good).toHaveAttribute('data-suggested', 'true')
    await page.keyboard.press('Enter')
    await expect(newCount(page)).toHaveText(String(10 - i))
    await expect(navBadge(page)).toHaveText(String(10 - i))
  }
  await expect(page).not.toHaveURL(/notes/)
  await expect(page.getByText('Hôm nay 3/')).toBeVisible()
})
