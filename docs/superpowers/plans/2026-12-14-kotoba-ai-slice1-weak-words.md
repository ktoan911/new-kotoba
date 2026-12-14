# Lát 1: Từ cần ôn trên máy, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thống kê shows today's progress toward the daily goal and a ranked "Từ cần ôn" list (words marked Chưa thuộc in the last 30 study days, with the reason), computed on the device with no AI.

**Architecture:** One pure ranking function and one counting function in `src/lib/stats.ts`, fed by the single read `loadStats` already does; StatsPage renders them. The old "20 từ hay quên nhất" list moves into a collapsible "Số lần quên tích lũy".

**Tech Stack:** React 19, Dexie (live queries), Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-14-kotoba-ai-assistant-design.md` §5.1, §6 lát 1.

## Global Constraints

- UI text in Vietnamese; one column works at 360 px; colours only from `tokens.css`.
- No new Dexie table, DB stays version 4, backup format 2 unchanged; no network calls.
- Initial JS gzip < 1 MiB (`npm run size`); StatsPage is already lazy.
- Weak-word window: SRS logs from the start of the study day 29 days before today up to `now` (30 study days incl. today).
- Ranking keys: distinct study days with Again desc → Again count desc → current `fsrs.lapses` desc → `fsrs.stability` asc → card id asc.
- Exclude: `mode !== 'srs'` logs, logs after `now`, orphan logs/cards/notes, suspended cards, cards back to New (`fsrs.state === 0`), notes in archived decks or under an archived deck. Buried cards stay. Starred-only mode does not filter. A note's current deck decides.
- Show 5 rows, **Xem thêm** reveals up to 20.
- Row reason copy: `Chưa thuộc {again}/{total} lượt · {againDays} ngày`.
- Empty copy: `Chưa có lượt Chưa thuộc trong 30 ngày học gần đây.`
- Today copy: `Hôm nay {n}/{goal} lượt · Còn {goal-n} lượt`, or `Đã đạt mục tiêu hôm nay` when `n >= goal`.

## Review Focus

- A card graded Again several times in one study day ranks below one forgotten on two different days (Task 1 test).
- A log at 03:00 belongs to the previous study day when `dayStartsAt = 4` (Task 1 test for window edge and day counting).
- Undo deletes the log, so the live query drops the word with no extra code (Task 2 test: delete log → row gone).
- Multi-line front/back must not break the row at 360 px (reuse the ellipsis styles of `.lapse-meaning`; layout e2e covers `/stats`).
- Starring from the list must not change the order or the schedule (Task 2 test: star toggles `starredAt` only).

---

### Task 1: Pure ranking and today's count

**Files:**
- Modify: `src/lib/stats.ts`
- Test: `src/lib/stats.test.ts`

**Interfaces:**
- Produces:
  - `export const WEAK_WORDS_DAYS = 30`
  - `export interface WeakWord { note: Note; cardId: string; again: number; total: number; againDays: number }`
  - `export function weakWords(input: { logs: ReviewLog[]; cards: Card[]; notes: Note[]; decks: Deck[]; now: number; dayStartsAt: number }, limit = 20): WeakWord[]`
  - `export function reviewsToday(logs: ReviewLog[], now: number, dayStartsAt: number): number` (SRS logs from `dayStart(now)` to `now`)

- [ ] **Step 1: Failing tests** in a `describe('weakWords')` block: ranks by distinct Again days before Again count; ties go to lapses, then lower stability, then id; `again/total` counts every SRS log of the card in the window, `againDays` counts study days (a 03:00 log with DS=4 is the previous day); a log 30 study days ago is out, 29 days ago is in; practice logs, future logs, suspended, New, orphan, archived-deck and archived-ancestor cards are left out; a buried card stays; `limit` cuts; two cards of one note give one row (the higher-ranked). `describe('reviewsToday')`: counts only SRS logs of the current study day.
- [ ] **Step 2: Run** `npx vitest run src/lib/stats.test.ts` → the new tests fail (not exported).
- [ ] **Step 3: Implement** both functions. Window start: `new Date(dayStart(now, ds))`, `setDate(-29)`. Active decks: `subtreeIds(decks, decks.map((d) => d.id))` from `lib/decks`.
- [ ] **Step 4: Run** the same command → all pass.
- [ ] **Step 5: Commit** `feat(stats): rank words marked Chưa thuộc in the last 30 study days`.

### Task 2: Thống kê shows today's progress and Từ cần ôn

**Files:**
- Modify: `src/db/statsService.ts` (add `weakWords: WeakWord[]`, `reviewsToday: number` to `StatsData`; read `d.decks` in the same `Promise.all`)
- Modify: `src/features/stats/StatsPage.tsx`, `src/features/stats/stats.css`
- Test: `src/features/stats/StatsPage.test.tsx`

**Interfaces:**
- Consumes: `weakWords`, `reviewsToday`, `WeakWord` from Task 1; `setStarred(d, noteId, on)` from `src/db/starred.ts`.

- [ ] **Step 1: Failing tests**: hero tile note shows `Hôm nay 3/10 lượt · Còn 7 lượt` and `Đã đạt mục tiêu hôm nay` at the goal; section heading `Từ cần ôn` lists the word with `Chưa thuộc 1/2 lượt · 1 ngày`, links to `/notes/:id`; 7 weak words show 5 rows until **Xem thêm** is pressed; the star button (`aria-pressed`) sets `starredAt` on the note; deleting the Again log removes the row (live query); no Again → the empty copy; the cumulative list is inside a collapsed `details` whose summary is `Số lần quên tích lũy`.
- [ ] **Step 2: Run** `npx vitest run src/features/stats` → new tests fail.
- [ ] **Step 3: Implement.** Section placed right after the tiles, full width, subtitle `30 ngày học gần đây`. Row: front (`lang="ja"`), back (ellipsis), reason line, ☆ button calling `setStarred(getDb(), note.id, note.starredAt === undefined)` with a toast on error. Replace the "20 từ hay quên nhất" section with `<details className="stats-section panel">` + `<summary>` `Số lần quên tích lũy`, same list inside.
- [ ] **Step 4: Run** `npx vitest run src/features/stats` → pass; `npm run lint && npm run typecheck`.
- [ ] **Step 5: Commit** `feat(stats): today's progress and Từ cần ôn on Thống kê`.

### Task 3: README and full check

**Files:**
- Modify: `README.md` (feature bullet; a "Trợ lý AI (lát 1)" decisions subsection under "Quyết định")

- [ ] **Step 1:** Document Từ cần ôn (window, ranking, star) and point to the spec.
- [ ] **Step 2: Run** `npm run lint && npm run typecheck && npm test && npm run build && npm run size && npx playwright test` → all green.
- [ ] **Step 3: Commit** `docs(readme): Từ cần ôn on Thống kê`.
