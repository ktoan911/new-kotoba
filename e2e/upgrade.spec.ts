import { expect, test, type Page } from '@playwright/test'
import { newCount, studyCard } from './helpers'

/**
 * The phase-1 database (Dexie version 2 = IndexedDB version 20) opened by this build in real Chromium:
 * the one-shot v3 upgrade (index and store changes plus a full rewrite in one versionchange transaction)
 * has to keep every note, one card per note, and all review history.
 */

/** Creates the `kotoba` database exactly as phase 1 left it and fills it with a small deck. */
async function seedPhase1(page: Page) {
  await page.evaluate(async () => {
    const day = 86_400_000
    const now = Date.now()
    const fsrs = (state: number, reps: number, due: number) => ({
      due,
      stability: reps > 0 ? 6 : 0,
      difficulty: reps > 0 ? 5 : 0,
      scheduled_days: reps > 0 ? 6 : 0,
      learning_steps: 0,
      reps,
      lapses: 0,
      state,
      ...(reps > 0 ? { last_review: now - 7 * day } : {}),
    })
    const note = (id: string, word: string, reading: string, meaning: string, hanviet?: string) => ({
      id,
      deckId: 'd1',
      word,
      reading,
      meaning,
      ...(hanviet ? { hanviet } : {}),
      tags: [],
      examples: [],
      createdAt: now - 10 * day,
      updatedAt: now - 10 * day,
    })
    const card = (id: string, noteId: string, kind: string, f: ReturnType<typeof fsrs>) => ({ id, noteId, kind, fsrs: f, suspended: false })
    const log = (id: string, cardId: string, at: number) => ({
      id,
      cardId,
      rating: 3,
      reviewedAt: at,
      durationMs: 3000,
      mode: 'srs',
      fsrsLog: { rating: 3, state: 2, due: at, stability: 5, difficulty: 5, scheduled_days: 5, learning_steps: 0, review: at },
      newNote: false,
      deckId: 'd1',
    })
    const data = {
      decks: [{ id: 'd1', name: 'Bài 1', archived: false, createdAt: now - 10 * day }],
      notes: [
        note('n1', '勉強', 'べんきょう', 'học', 'MIỄN CƯỜNG'),
        note('n2', '水', 'みず', 'nước'),
        note('n3', '火', 'ひ', 'lửa'),
      ],
      cards: [
        card('c1', 'n1', 'recognize', fsrs(2, 3, now - day)),
        card('c1r', 'n1', 'recall', fsrs(0, 0, now)),
        card('c2', 'n2', 'recognize', fsrs(0, 0, now)),
        card('c3', 'n3', 'recognize', fsrs(0, 0, now)),
      ],
      reviewLogs: [log('l1', 'c1', now - 20 * day), log('l2', 'c1', now - 14 * day), log('l3', 'c1', now - 7 * day), log('l4', 'c1r', now - 7 * day)],
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('kotoba', 20)
      r.onupgradeneeded = () => {
        const d = r.result
        const mk = (name: string, keyPath: string | string[], indexes: [string, string | string[], IDBIndexParameters?][] = []) => {
          const s = d.createObjectStore(name, { keyPath })
          for (const [n, kp, opt] of indexes) s.createIndex(n, kp, opt)
        }
        mk('decks', 'id', [['parentId', 'parentId'], ['name', 'name']])
        mk('notes', 'id', [
          ['deckId', 'deckId'],
          ['[word+reading]', ['word', 'reading']],
          ['updatedAt', 'updatedAt'],
          ['tags', 'tags', { multiEntry: true }],
          ['jlpt', 'jlpt'],
          ['[deckId+createdAt]', ['deckId', 'createdAt']],
        ])
        mk('cards', 'id', [['noteId', 'noteId'], ['kind', 'kind'], ['fsrs.due', 'fsrs.due'], ['fsrs.state', 'fsrs.state'], ['suspended', 'suspended']])
        mk('reviewLogs', 'id', [['cardId', 'cardId'], ['reviewedAt', 'reviewedAt'], ['mode', 'mode'], ['deckId', 'deckId']])
        mk('kanjiNotes', 'char')
        mk('confusionPairs', ['a', 'b'])
        mk('meta', 'key')
      }
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const names = Object.keys(data) as (keyof typeof data)[]
    const tx = db.transaction(names, 'readwrite')
    for (const n of names) for (const row of data[n]) tx.objectStore(n).put(row)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  })
}

test('một CSDL giai đoạn 1 (phiên bản 2) được nâng cấp lên bản 3 trong Chromium: thẻ, lịch sử ôn còn nguyên', async ({ page }) => {
  // A page of this origin that is not the app, so nothing has opened the database yet.
  await page.goto('/robots.txt')
  await seedPhase1(page)

  await page.goto('/')
  // Two New cards (水, 火) and one due review (勉強, which had two kinds): the sibling card is gone.
  await expect(studyCard(page)).toBeVisible()
  await expect(newCount(page)).toHaveText('2')
  await expect(studyCard(page).locator('.fc-face-front .card-text')).toHaveText('勉強')
  await page.getByRole('button', { name: 'Lật thẻ' }).click()
  await expect(studyCard(page).locator('.fc-face-back')).toContainText('べんきょう')
  await expect(studyCard(page).locator('.fc-face-back')).toContainText('MIỄN CƯỜNG')
  await expect(studyCard(page).locator('.fc-face-back')).toContainText('học')

  // Kho từ lists the deck with its three cards.
  await page.goto('/#/decks')
  await expect(page.getByRole('link', { name: /^Lật thẻ Bài 1/ })).toBeVisible()
  await page.getByRole('link', { name: /^Lật thẻ Bài 1/ }).click()
  await expect(page.locator('.browse-count')).toHaveText('1 / 3')

  // The database went through version 3 to the current 4 (IndexedDB 40, the starred index): one card per
  // note, all four logs kept and re-pointed.
  const after = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('kotoba')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const all = (name: string) =>
      new Promise<{ id: string; cardId?: string }[]>((resolve, reject) => {
        const r = db.transaction(name).objectStore(name).getAll()
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
    const out = {
      version: db.version,
      stores: [...db.objectStoreNames].sort(),
      notes: (await all('notes')).length,
      cards: (await all('cards')).map((c) => c.id).sort(),
      logs: (await all('reviewLogs')).map((l) => [l.id, l.cardId] as const).sort(),
    }
    db.close()
    return out
  })
  expect(after.version).toBe(40)
  expect(after.stores).toEqual(['cards', 'decks', 'meta', 'notes', 'reviewLogs'])
  expect(after.notes).toBe(3)
  expect(after.cards).toEqual(['c1', 'c2', 'c3'])
  expect(after.logs).toEqual([['l1', 'c1'], ['l2', 'c1'], ['l3', 'c1'], ['l4', 'c1']])
})
