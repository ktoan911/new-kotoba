import { expect, test, type Page } from '@playwright/test'

/**
 * Spec §9: grading answers in under 50 ms and a 10,000-word store stays smooth. Measures, in the page,
 * the time from the key press that grades a card to the next card being in the DOM, on top of the
 * 15-word N5 set plus WORDS imported words and LOGS review logs of earlier days.
 * Not part of CI (timings on shared runners are noisy); prints the numbers and fails only far above
 * the target, so a regression is visible when someone runs it.
 */
const WORDS = Number(process.env.PERF_WORDS ?? 10_000)
const LOGS = Number(process.env.PERF_LOGS ?? 20_000)
const GRADES = 8
/** Generous ceiling for this desktop measurement; the target itself is 50 ms. */
const CEILING_MS = Number(process.env.PERF_CEILING_MS ?? 150)

const KANA = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわ'

/** A distinct kana word for every index. */
function kanaWord(i: number): string {
  let s = ''
  let n = i + KANA.length
  while (n > 0) {
    s = KANA[n % KANA.length] + s
    n = Math.floor(n / KANA.length)
  }
  return s
}

function bigList(): string {
  const words = Array.from({ length: WORDS }, (_, i) => ({
    word: kanaWord(i),
    meaning: `nghĩa số ${i}`,
    tags: ['perf'],
    examples: [{ jp: `${kanaWord(i)}です。`, vi: `Câu ví dụ ${i}.` }],
  }))
  return JSON.stringify({ deck: 'Đo hiệu năng', words })
}

/** Writes LOGS SRS logs spread over the past year straight into IndexedDB (history the streak reads). */
async function seedLogs(page: Page) {
  await page.evaluate(async (count) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('kotoba')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const tx = db.transaction('reviewLogs', 'readwrite')
    const store = tx.objectStore('reviewLogs')
    const dayMs = 86_400_000
    const before = Date.now() - 2 * dayMs
    for (let i = 0; i < count; i++) {
      store.put({
        id: `perf-log-${i}`,
        cardId: `perf-card-${i % 500}`,
        rating: 3,
        reviewedAt: before - Math.floor((i / count) * 365) * dayMs - (i % 1000) * 1000,
        durationMs: 4000,
        mode: 'srs',
        fsrsLog: { rating: 3, state: 2, due: before, stability: 5, difficulty: 5, scheduled_days: 3, learning_steps: 0, review: before },
        newNote: false,
        deckId: 'perf',
      })
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  }, LOGS)
}

/** Starts collecting long tasks (main thread blocked over 50 ms) into `window.__longTasks`. */
async function watchLongTasks(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __longTasks: number[] }
    w.__longTasks = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__longTasks.push(e.duration)
    }).observe({ type: 'longtask' })
  })
}

/** Milliseconds from a Space press, sent right away, until the grade buttons are in the DOM. */
async function flipLatency(page: Page): Promise<number> {
  await page.evaluate(() => {
    const w = window as unknown as { __flipAt?: number; __flipDone?: Promise<number> }
    w.__flipAt = undefined
    window.addEventListener('keydown', () => (w.__flipAt = performance.now()), { capture: true, once: true })
    w.__flipDone = new Promise<number>((resolve) => {
      const obs = new MutationObserver(() => {
        if (w.__flipAt === undefined || !document.querySelector('[aria-label="Chấm điểm"]')) return
        obs.disconnect()
        resolve(performance.now() - w.__flipAt)
      })
      obs.observe(document.body, { childList: true, subtree: true })
    })
  })
  await page.keyboard.press('Space')
  return page.evaluate(() => (window as unknown as { __flipDone: Promise<number> }).__flipDone)
}

/** Installs a capture-phase key listener that stamps the grading key press. */
async function armTimer(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __pressAt?: number }
    w.__pressAt = undefined
    window.addEventListener('keydown', (e) => {
      if (e.key >= '1' && e.key <= '4') w.__pressAt = performance.now()
    }, { capture: true, once: true })
  })
}

/** Resolves with ms from the stamped key press until the card front node is replaced by a new one. */
async function waitNextCard(page: Page, previous: string): Promise<number> {
  return page.evaluate(
    (prev) =>
      new Promise<number>((resolve) => {
        const w = window as unknown as { __pressAt?: number }
        const check = () => {
          const front = document.querySelector('.card-front')
          if (front && front.getAttribute('data-perf') !== prev) {
            resolve(performance.now() - (w.__pressAt ?? performance.now()))
            return true
          }
          return false
        }
        if (check()) return
        const obs = new MutationObserver(() => {
          if (check()) obs.disconnect()
        })
        obs.observe(document.body, { childList: true, subtree: true })
      }),
    previous,
  )
}

test(`chấm điểm tới thẻ kế tiếp với ${WORDS} từ và ${LOGS} lượt ôn cũ`, async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng bộ mẫu N5' }).click()
  await expect(page.getByRole('region', { name: 'Thẻ đang học' })).toBeVisible()

  if (WORDS > 0) {
    await page.goto('/#/import')
    await page.locator('input[type="file"]').setInputFiles({
      name: 'perf.json',
      mimeType: 'application/json',
      buffer: Buffer.from(bigList()),
    })
    await expect(page.getByRole('heading', { name: 'Bước 2: Chọn tập' })).toBeVisible({ timeout: 60_000 })
    await page.getByRole('button', { name: 'Xem trước' }).click()
    await page.getByRole('button', { name: 'Xác nhận nhập' }).click({ timeout: 60_000 })
    await expect(page.getByText(/Đã thêm [\d.]+ từ/)).toBeVisible({ timeout: 120_000 })
  }
  if (LOGS > 0) await seedLogs(page)

  await page.goto('/')
  await page.reload()
  const card = page.getByRole('region', { name: 'Thẻ đang học' })
  await expect(card).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(1500) // let the first loads, the badge and the service worker settle

  await watchLongTasks(page)
  const times: number[] = []
  const flips: number[] = []
  await page.keyboard.press('Space')
  for (let i = 0; i < GRADES; i++) {
    // Tag the current front so the next one is recognised as a new node.
    const tag = `c${i}`
    await page.evaluate((t) => document.querySelector('.card-front')?.setAttribute('data-perf', t), tag)
    await expect(page.getByRole('group', { name: 'Chấm điểm' })).toBeVisible()
    await armTimer(page)
    const waiting = waitNextCard(page, tag)
    await page.keyboard.press('3')
    times.push(await waiting)
    // A fast learner flips the next card at once, while the grade's write and rebuild still run.
    flips.push(await flipLatency(page))
    await page.waitForTimeout(1500) // background work of the grade finishes
  }
  const longTasks = await page.evaluate(() => (window as unknown as { __longTasks: number[] }).__longTasks)
  const stats = (xs: number[]) => {
    const sorted = [...xs].sort((a, b) => a - b)
    return { median: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1)! }
  }
  const g = stats(times)
  const f = stats(flips)
  const blocked = longTasks.reduce((a, b) => a + b, 0)
  console.log(
    `grade→next card, ${WORDS} words + 15, ${LOGS} logs: ` +
      `${times.map((t) => t.toFixed(0)).join(', ')} ms; median ${g.median.toFixed(0)} ms, max ${g.max.toFixed(0)} ms\n` +
      `flip right after a grade: ${flips.map((t) => t.toFixed(0)).join(', ')} ms; median ${f.median.toFixed(0)} ms, max ${f.max.toFixed(0)} ms\n` +
      `long tasks over ${GRADES} grades: ${longTasks.length}, ${blocked.toFixed(0)} ms in all (${(blocked / GRADES).toFixed(0)} ms per grade), longest ${Math.max(0, ...longTasks).toFixed(0)} ms`,
  )
  expect(g.median).toBeLessThan(CEILING_MS)
})
