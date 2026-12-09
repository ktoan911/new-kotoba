# Kotoba mỗi ngày — Giai đoạn 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ra bản Kotoba mỗi ngày dùng được hằng ngày: nạp từ (JSON/CSV/văn bản tự do), học theo FSRS, quản lý tập thẻ, sao lưu, thống kê cơ bản, PWA offline.

**Architecture:** Web tĩnh Vite + React + TypeScript strict, không backend. Luật nghiệp vụ nằm trong `src/lib/*` (hàm thuần, Vitest); `src/db/*` gói Dexie (IndexedDB) và các thao tác ghi theo transaction; `src/features/*` là UI mỏng gọi `db/` và `lib/`.

**Tech Stack:** Vite, React 19, TypeScript strict, react-router-dom (HashRouter), Dexie 4, ts-fsrs 6, wanakana 5, @tanstack/react-virtual, vite-plugin-pwa, Vitest + jsdom + fake-indexeddb + @testing-library/react, Playwright 1.65.2, ESLint (typescript-eslint, react-hooks). Node chạy qua Docker (`bin/n`).

**Spec:** [docs/superpowers/specs/2026-12-09-kotoba-phase1-design.md](../specs/2026-12-09-kotoba-phase1-design.md) — dựa trên yêu cầu gốc [docs/requirements.md](../../requirements.md) (gọi tắt "§" theo số mục của yêu cầu gốc, "TK §" theo số mục của thiết kế). Người làm mỗi task đọc cả hai phần liên quan.

## Global Constraints

- Không AI, không backend, không API key; mọi thứ chạy trong trình duyệt (§2).
- Toàn bộ chữ trên giao diện bằng tiếng Việt; lỗi hiện tiếng Việt dễ hiểu, không stack trace (§9).
- Không dùng `alert`, `confirm`, `prompt` (§9) — dùng `ui/Dialog` và `ui/Toast`.
- Mọi đoạn chữ Nhật gắn `lang="ja"` (§9).
- JS tải lần đầu < 1 MB gzip (§2); route nặng tách bằng `React.lazy`.
- TypeScript `strict: true`; `src/lib/**` không import `dexie`, `react` hay `src/db/**`.
- Thời gian lưu dạng epoch ms (`number`); id dùng `newId()` (`crypto.randomUUID()`).
- Test chạy với `TZ=Asia/Ho_Chi_Minh` (đặt trong script `test`).
- Màu: mực `#17181c`, chàm `#1d2f57`, đỏ son `#cf3b26`, nền tối `#0f131c`; chữ ≥ 13 px, chữ thường 16–17 px; vùng chạm ≥ 44 px; không tràn ngang ở 360 px (§9).
- Phông: Be Vietnam Pro (Việt), Klee One (chữ Nhật lớn), Zen Kaku Gothic New (kana nhỏ), qua Google Fonts có font dự phòng (§3).
- Chỉ hai hiệu ứng: lật thẻ và đóng dấu, tắt khi `prefers-reduced-motion` (§9).
- Mọi lệnh Node chạy qua `bin/n …`; Playwright qua `bin/e2e …`. Không push, không deploy từ máy.
- Mỗi quyết định không có trong thiết kế ghi vào `README.md` mục "Quyết định".
- Commit cuối mỗi task, message kiểu `feat:`/`test:`/`chore:`, kết thúc bằng dòng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Một file nhập có cùng `word + reading` hai lần** — phải gộp thành một mục (mục sau thắng), cảnh báo `duplicate-in-file` ở mục bị gộp, không tạo hai note. Test ở Task 9.
2. **Văn bản dán từ Windows/điện thoại** (`\r\n`, khoảng trắng toàn góc `　`, dấu phẩy toàn góc `，`, khoảng trắng không ngắt) — parser cho kết quả như văn bản sạch. Test ở Task 8.
3. **Phiên học mở qua mốc 4:00 sáng** — sau 4:00, giới hạn từ mới và bộ đếm tính theo ngày mới mà không cần tải lại trang. Test ở Task 5 (`buildQueue` với `now` sau mốc) và Task 13 (phiên gọi lại `loadQueue` mỗi lần chấm).
4. **Khôi phục từ file không phải sao lưu hợp lệ** (thiếu bảng, sai `app`, JSON hỏng, `schemaVersion` mới hơn app) — báo lỗi, **không xóa** dữ liệu hiện có. Test ở Task 11.
5. **Kho lớn** (10.000 từ, 20.000 thẻ) — `buildQueue` < 100 ms, `planImport` 10.000 mục < 1 s, bảng Kho từ cuộn ảo. Test hiệu năng ở Task 5 và Task 9.

---

## File Structure

```
bin/n, bin/e2e                     Docker wrappers
index.html, vite.config.ts, tsconfig*.json, eslint.config.js, vitest.config.ts, playwright.config.ts
scripts/size.mjs                   ngân sách gzip
public/_headers, public/icons/*, public/samples/{sample-2.json,sample-n5.json,sample-freetext.txt}
src/main.tsx, src/App.tsx          router + layout
src/styles/{tokens.css,base.css}
src/ui/{Dialog,Toast,Button,Banner,CharGrid,Chart,ErrorBoundary,EmptyState}.tsx
src/db/types.ts                    kiểu dữ liệu §4 (+ phần mở rộng TK §6)
src/db/db.ts                       KotobaDB (Dexie), createDb
src/db/settings.ts                 DEFAULT_SETTINGS, getSettings, saveSettings, meta helpers
src/db/notes.ts                    thêm/sửa/xóa note, sinh thẻ, thao tác hàng loạt
src/db/decks.ts                    thao tác tập
src/db/study.ts                    loadQueue, grade, undo
src/db/importService.ts            applyImportPlan, importSampleN5
src/db/backup.ts                   exportBackup, validateBackup, restoreBackup, wipeAll
src/db/statsService.ts             gom dữ liệu cho lib/stats
src/lib/ids.ts, src/lib/providers.ts
src/lib/kana/{detect,normalize}.ts
src/lib/srs/{day,format,fsrs,queue}.ts
src/lib/decks.ts                   deckPath, subtreeIds, findDeckByPath (thuần)
src/lib/import/{types,normalizeJson,parseCsv,parseFreeText,detectFormat,plan}.ts
src/lib/export/{deckJson,freeText}.ts
src/lib/{ics,stats,image,speech}.ts
src/features/study/*, deck/*, import/*, stats/*, settings/*, about/*, lookup/*, practice/*
src/pwa/{registerSW.ts,notify.ts}
e2e/*.spec.ts
.github/workflows/ci.yml, README.md
```

Test đơn vị đặt cạnh file: `foo.ts` → `foo.test.ts`.

---

### Task 1: Khung dự án và môi trường chạy

**Files:**
- Create: `bin/n`, `bin/e2e`, `package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `eslint.config.js`, `vitest.config.ts`, `src/main.tsx`, `src/App.tsx`, `src/test/setup.ts`, `src/App.test.tsx`, `README.md` (khung)
- Modify: `.gitignore` (giữ nguyên các dòng có sẵn)

**Interfaces:**
- Produces: scripts `dev`, `build`, `preview`, `test` (`TZ=Asia/Ho_Chi_Minh vitest run`), `test:watch`, `lint`, `typecheck` (`tsc -b --noEmit` hoặc tương đương), `size` (Task 17 điền); `bin/n <cmd>`; `bin/e2e [args]`.

- [ ] **Step 1: Viết `bin/n` và `bin/e2e`** theo mẫu dự án aws-quiz (`/home/mitan/Works/aws/tool app/aws-quiz/bin/`): `bin/n` chạy `node:22` với `-v "$APP":/app -w /app -u "$(id -u):$(id -g)" -e HOME=/tmp -p "${PORT:-5173}:5173"`, có `-t` khi stdin là TTY; `bin/e2e` đọc phiên bản `@playwright/test` từ `package.json`, chạy `mcr.microsoft.com/playwright:v<ver>-noble` với `--ipc=host -e CI=1`, lệnh `npm run build && npx playwright test "$@"`. `chmod +x`.
- [ ] **Step 2: Tạo dự án** bằng `bin/n npm create vite@latest . -- --template react-ts` hoặc viết tay tương đương; cài phụ thuộc: `react-router-dom dexie ts-fsrs@6 wanakana @tanstack/react-virtual`; dev: `vitest jsdom fake-indexeddb @testing-library/react @testing-library/user-event @testing-library/jest-dom eslint typescript-eslint eslint-plugin-react-hooks vite-plugin-pwa @playwright/test@1.65.2 @types/wanakana` (nếu cần). Nếu `vite-plugin-pwa` 2.0 chưa nhận vite 8 thì ghim vite 7 và ghi lý do vào README.
- [ ] **Step 3: Cấu hình** `tsconfig` strict; `vitest.config.ts` (`environment: 'jsdom'`, `setupFiles: ['src/test/setup.ts']` import `fake-indexeddb/auto` và `@testing-library/jest-dom/vitest`); ESLint flat config (typescript-eslint recommended + react-hooks); `vite.config.ts` có `base: './'`.
- [ ] **Step 4: Viết test khói** `src/App.test.tsx`: render `<App />`, `expect(screen.getByText('Kotoba mỗi ngày')).toBeInTheDocument()`.
- [ ] **Step 5: Chạy** `bin/n npm test` → FAIL (App chưa có chữ đó), rồi cho `App` hiện tiêu đề "Kotoba mỗi ngày", chạy lại → PASS.
- [ ] **Step 6: Chạy** `bin/n npm run lint && bin/n npm run typecheck && bin/n npm run build` → cả ba thành công, có `dist/index.html`.
- [ ] **Step 7: README khung**: mục "Chạy dự án" (lệnh `bin/n`), "Quyết định" (rỗng), "Tiêu chí hoàn thành" (rỗng). Commit `chore: scaffold Vite + React + TS project with Docker wrappers`.

### Task 2: Kiểu dữ liệu, Dexie, cài đặt

**Files:**
- Create: `src/db/types.ts`, `src/db/db.ts`, `src/db/settings.ts`, `src/lib/ids.ts`
- Test: `src/db/db.test.ts`, `src/db/settings.test.ts`

**Interfaces:**
- Produces (`src/db/types.ts`):
  - `type CardKind = 'recognize'|'recall'|'reading'|'cloze'|'listen'|'kanjiReadings'`
  - `type FsrsState = 0|1|2|3` (New, Learning, Review, Relearning)
  - `interface StoredFsrsCard { due: number; stability: number; difficulty: number; scheduled_days: number; learning_steps: number; reps: number; lapses: number; state: FsrsState; last_review?: number }` (đúng trường `Card` của ts-fsrs 6, ngày đổi sang ms)
  - `interface StoredFsrsLog { rating: 1|2|3|4; state: FsrsState; due: number; stability: number; difficulty: number; scheduled_days: number; learning_steps: number; review: number }`
  - `Note`, `Card` (`fsrs: StoredFsrsCard`), `Deck`, `KanjiNote`, `ConfusionPair` đúng §4.
  - `ReviewLog` đúng §4 với `fsrsLog: StoredFsrsLog` **và thêm** `newNote?: boolean` (true khi lần chấm này giới thiệu từ mới — TK §7.3) và `deckId: string` (tập của note lúc chấm, để đếm giới hạn theo tập).
  - `Settings` đúng §4 **và thêm** `maximumInterval: number; enableFuzz: boolean; speechRate: number; leechAutoSuspend: boolean; studyMode: 'flip'|'type'; cardDirection: 'ja-vi'|'vi-ja'|'mixed'; selectedDeckIds: string[]; notificationsEnabled: boolean`.
  - `interface MetaRow { key: string; value: unknown }`
- Produces (`src/db/db.ts`): `class KotobaDB extends Dexie` với bảng `decks, notes, cards, reviewLogs, kanjiNotes, confusionPairs, meta` và chỉ mục theo TK §6.1, cộng `reviewLogs` có chỉ mục `deckId`; `createDb(name = 'kotoba'): KotobaDB`; `db` mặc định; `SCHEMA_VERSION = 1`.
- Produces (`src/db/settings.ts`): `DEFAULT_SETTINGS: Settings` (giá trị TK §6.3), `getSettings(d: KotobaDB): Promise<Settings>` (trộn mặc định cho trường thiếu), `saveSettings(d, patch: Partial<Settings>): Promise<Settings>`, `getMeta<T>(d, key): Promise<T|undefined>`, `setMeta(d, key, value): Promise<void>`.
- Produces (`src/lib/ids.ts`): `newId(): string`.

- [ ] **Step 1: Viết test** `db.test.ts`: `createDb('t1')` mở được, ghi một note và tìm lại qua chỉ mục `[word+reading]`; `settings.test.ts`: `getSettings` trên DB trống trả `DEFAULT_SETTINGS` (kiểm `newPerDay === 10`, `desiredRetention === 0.9`, `learningSteps` = `['1m','10m']`, `relearningSteps` = `['10m']`, `maxReviewsPerDay === 200`, `maximumInterval === 3650`, `dayStartsAt === 4`, `enableFuzz === true`, `enabledKinds` = `['recognize','recall']`); `saveSettings({newPerDay: 20})` rồi đọc lại ra 20 và các trường khác giữ mặc định; bản ghi settings thiếu trường (ghi tay `{newPerDay: 5}`) → `getSettings` vẫn có đủ trường.
- [ ] **Step 2: Chạy** `bin/n npm test -- src/db` → FAIL (module chưa có).
- [ ] **Step 3: Cài đặt** các file trên. Mỗi test dùng tên DB riêng (`createDb(\`t-${newId()}\`)`) để không lẫn.
- [ ] **Step 4: Chạy lại** → PASS. Commit `feat(db): data types, Dexie schema v1, settings`.

### Task 3: Kana — nhận dạng và chuẩn hóa đáp án

**Files:**
- Create: `src/lib/kana/detect.ts`, `src/lib/kana/normalize.ts`
- Test: `src/lib/kana/detect.test.ts`, `src/lib/kana/normalize.test.ts`

**Interfaces:**
- Produces (`detect.ts`): `isKanaChar(ch): boolean` (hiragana, katakana, `ー`, `・`), `isKanjiChar(ch): boolean` (CJK Unified Ideographs + Ext A + `々`), `isKanaString(s, {allowDot?: boolean}): boolean`, `hasKanji(s): boolean`, `kanjiChars(s): string[]`, `isJapanese(s): boolean` (có kana hoặc kanji).
- Produces (`normalize.ts`): `normalizeKanaAnswer(input: string): string` (bỏ khoảng trắng/dấu câu kể cả toàn góc, romaji → hiragana bằng `wanakana.toHiragana`, katakana → hiragana, bỏ `.`); `splitReadings(s: string): string[]` (tách theo `、` `/` `,`); `matchesReading(input: string, targets: string[]): boolean`; `normalizeVietnamese(s: string): string` (viết thường, bỏ dấu kể cả `đ→d`, gộp khoảng trắng, bỏ dấu câu đầu/cuối); `matchesMeaning(input: string, meaning: string): boolean` (khớp một phần tách bởi `,` hoặc `;`, bỏ phần trong ngoặc khi so); `previewKana(input: string): string` (dùng `wanakana.toKana` cho ô gõ, chuỗi rỗng nếu input không có chữ Latin).

- [ ] **Step 1: Viết test** (giá trị tiêu chí §11): `matchesReading('benkyou', ['べんきょう'])`, `matchesReading('べんきょう', …)`, `matchesReading('ベンキョウ', …)` đều `true`; `normalizeKanaAnswer('gakkou') === 'がっこう'`; `normalizeKanaAnswer('shinbun') === 'しんぶん'`; `matchesReading('dakU', splitReadings('かかえる、だく'))` → `true`; `matchesReading('かかえる', ['だく'])` → `false`; `matchesMeaning('Hoc tap', 'học tập, sự học') === true`; `matchesMeaning('sự học', 'học tập, sự học') === true`; `matchesMeaning('đồ ăn', 'thô sơ (đồ ăn)') === false`; `isKanaString('かか.える', {allowDot: true}) === true`; `hasKanji('潰す') === true`; `kanjiChars('予防') === ['予','防']`; `isKanaString('さんれつ') === true`.
- [ ] **Step 2: Chạy** `bin/n npm test -- src/lib/kana` → FAIL.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy lại** → PASS. Commit `feat(kana): kana detection and answer normalization`.

### Task 4: Ngày học, nhãn khoảng, bọc ts-fsrs

**Files:**
- Create: `src/lib/srs/day.ts`, `src/lib/srs/format.ts`, `src/lib/srs/fsrs.ts`
- Test: `src/lib/srs/day.test.ts`, `src/lib/srs/format.test.ts`, `src/lib/srs/fsrs.test.ts`

**Interfaces:**
- Consumes: `Settings`, `StoredFsrsCard`, `StoredFsrsLog` (Task 2).
- Produces (`day.ts`): `dayKey(ts: number, dayStartsAt: number): string` (`YYYY-MM-DD`), `dayStart(ts, dayStartsAt): number`, `nextDayStart(ts, dayStartsAt): number`.
- Produces (`format.ts`): `formatInterval(ms: number): string`.
- Produces (`fsrs.ts`): `type Rating = 1|2|3|4`; `interface Scheduler { newCard(now: number): StoredFsrsCard; next(card: StoredFsrsCard, now: number, rating: Rating): { card: StoredFsrsCard; log: StoredFsrsLog }; preview(card: StoredFsrsCard, now: number): Record<Rating, number> /* due ms */ }`; `createScheduler(s: Pick<Settings,'desiredRetention'|'maximumInterval'|'enableFuzz'|'learningSteps'|'relearningSteps'>): Scheduler`; `toFsrsCard`, `fromFsrsCard`, `fromFsrsLog` (đổi `Date` ↔ ms).

- [ ] **Step 1: Viết test** `day.test.ts` (TZ Asia/Ho_Chi_Minh, `dayStartsAt = 4`): `dayKey(new Date('2026-12-10T03:59:00+07:00').getTime(), 4) === '2026-12-09'`; lúc `04:00` → `'2026-12-10'`; `nextDayStart(10:00 ngày 9)` = `04:00 ngày 10`; `dayStart(02:00 ngày 10)` = `04:00 ngày 9`.
- [ ] **Step 2: Viết test** `format.test.ts`: `formatInterval(30_000) === '< 1 ph'`, `60_000 → '1 ph'`, `600_000 → '10 ph'`, `3*3600_000 → '3 giờ'`, `3*86400_000 → '3 ngày'`, `36*86400_000 → '1,2 tháng'`, `548*86400_000 → '1,5 năm'` (tháng 30 ngày, năm 365 ngày, một chữ số thập phân, bỏ `,0`).
- [ ] **Step 3: Viết test** `fsrs.test.ts` với `createScheduler(DEFAULT_SETTINGS)` và `now = 2026-12-09T10:00+07:00`: thẻ mới chấm 1 → `due − now` trong khoảng `[55_000, 65_000]` ms (tiêu chí "quay lại sau khoảng 1 phút"); chấm 4 → `due ≥ nextDayStart(now, 4)` (tiêu chí "không ra lại trong ngày"); `preview(newCard)` có 4 khóa và `preview[1] < preview[3] < preview[4]`; `fromFsrsCard(toFsrsCard(x))` bằng `x`.
- [ ] **Step 4: Chạy** `bin/n npm test -- src/lib/srs` → FAIL.
- [ ] **Step 5: Cài đặt.** `createScheduler` gọi `fsrs({ request_retention, maximum_interval, enable_fuzz, learning_steps, relearning_steps })` của ts-fsrs 6 (đã kiểm: thẻ mới chấm Again → 1 phút, Good → 10 phút, Easy → 10 ngày). Không tự viết thuật toán.
- [ ] **Step 6: Chạy lại** → PASS. Commit `feat(srs): day boundary, interval labels, ts-fsrs wrapper`.

### Task 5: Hàng đợi học (`buildQueue`)

**Files:**
- Create: `src/lib/decks.ts`, `src/lib/srs/queue.ts`
- Test: `src/lib/decks.test.ts`, `src/lib/srs/queue.test.ts`

**Interfaces:**
- Consumes: kiểu Task 2, `nextDayStart` Task 4.
- Produces (`lib/decks.ts`): `subtreeIds(decks: Deck[], rootIds: string[]): Set<string>` (gồm chính nó, đệ quy, bỏ tập `archived`); `ancestorIds(decks, id): string[]` (từ cha lên gốc); `deckPath(decks, id): string` (`"N3 › Bài 5"`); `findDeckByPath(decks, path): Deck | undefined` (khớp "Cha › Con" hoặc tên đơn).
- Produces (`queue.ts`):
  - `type CardDirection = 'ja-vi'|'vi-ja'|'mixed'`
  - `interface QueueInput { cards: Card[]; notes: Map<string, Note>; decks: Deck[]; logsToday: ReviewLog[]; settings: Settings; extraNew: number; now: number; deckIds: string[] /* rỗng = tất cả */; direction: CardDirection }`
  - `interface QueueCounts { new: number; learning: number; review: number }`
  - `interface QueueResult { queue: Card[]; counts: QueueCounts; nextLearningDue?: number }`
  - `buildQueue(input: QueueInput): QueueResult`
  - `newLimitRemaining(input, deckId: string): number` (dùng cho Kho từ hiện số đến hạn)

Thuật toán (TK §7.3–7.4): lọc thẻ theo cây tập, kiểu bật (`settings.enabledKinds` ∪ `kanjiReadings`), chiều (`ja-vi` = recognize + kanjiReadings, `vi-ja` = recall), `!suspended`, `!(buriedUntil > now)`. Note "mới" = mọi thẻ của note `state === 0`. Ứng viên mới: mỗi note mới một thẻ (ưu tiên `recognize` > `recall` > `kanjiReadings`), theo `note.createdAt` tăng dần, nhận vào khi còn chỗ ở giới hạn chung và mọi giới hạn riêng trên đường `ancestorIds` (đếm `logsToday` có `newNote` theo `deckId`, cộng `extraNew` vào mỗi giới hạn). Thẻ `state === 0` của note không mới đi chung nhóm ôn. Nhóm ôn = `state === 2` có `due < nextDayStart` + thẻ New của note đã bắt đầu, sắp theo `due`, cắt theo `maxReviewsPerDay − số log hôm nay không có newNote`. Learning/Relearning có `due ≤ now` đứng đầu. Ghép: học → (3 ôn, 1 mới) lặp → phần còn lại. Hàng rỗng thì lấy Learning có `due ≤ now + 20 phút`. `counts` đếm theo thẻ trong `queue`; `nextLearningDue` = `due` nhỏ nhất của Learning còn lại sau đó.

- [ ] **Step 1: Viết test** `decks.test.ts`: cây `N3 › Bài 5`, `N3 › Bài 6`: `subtreeIds([n3])` có 3 id; `deckPath(bai5) === 'N3 › Bài 5'`; `findDeckByPath('N3 › Bài 5')` ra đúng tập.
- [ ] **Step 2: Viết test** `queue.test.ts` (dựng dữ liệu bằng hàm `makeNote/makeCard` trong file test):
  - `respects new limit`: 15 note mới, `newPerDay 10` → 10 thẻ mới trong queue, mỗi note một thẻ.
  - `new limit counts notes introduced today`: `logsToday` có 4 log `newNote: true` → còn 6.
  - `resets at 4:00`: cùng 10 log `newNote` lúc 03:30 ngày 10; `now = 03:50` → 0 mới; `now = 04:05` với `logsToday` lọc theo ngày mới (rỗng) → 10 mới.
  - `extra new`: `extraNew: 5` → 15.
  - `deck limit nested`: tập cha `newPerDay 3`, con không đặt → học cả cây ra 3 mới; học riêng con cũng ≤ 3 (giới hạn cha áp lên con).
  - `child deck only`: học `Bài 5` không ra thẻ của `Bài 6`; học `N3` ra cả hai.
  - `interleave 3:1`: 6 thẻ ôn đến hạn + 2 mới → thứ tự kiểu `R R R N R R R N`.
  - `learning first`: một thẻ Learning `due = now − 1000` đứng đầu.
  - `learn ahead 20 min`: chỉ có Learning `due = now + 15 phút` → queue có thẻ đó; `due = now + 25 phút` → queue rỗng, `nextLearningDue` = thời điểm đó.
  - `buried and suspended excluded`; `direction vi-ja only recall`; `archived deck excluded`.
  - `perf`: 10.000 note × 2 thẻ, `buildQueue` < 100 ms (`performance.now()`).
- [ ] **Step 3: Chạy** `bin/n npm test -- src/lib/srs/queue src/lib/decks` → FAIL.
- [ ] **Step 4: Cài đặt.**
- [ ] **Step 5: Chạy lại** → PASS. Commit `feat(srs): daily queue with nested limits, interleave and learn-ahead`.

### Task 6: Note, thẻ, chấm điểm, hoàn tác (lớp DB)

**Files:**
- Create: `src/db/notes.ts`, `src/db/study.ts`
- Test: `src/db/notes.test.ts`, `src/db/study.test.ts`

**Interfaces:**
- Consumes: Task 2, `createScheduler` (Task 4), `buildQueue`, `subtreeIds` (Task 5), `dayStart` (Task 4).
- Produces (`notes.ts`):
  - `type NoteInput = Omit<Note,'id'|'deckId'|'createdAt'|'updatedAt'> & { kind?: 'word'|'kanjiReadings' }`
  - `addNote(d, deckId: string, input: NoteInput, now?: number): Promise<Note>` (tạo thẻ: `kanjiReadings` → một thẻ `kanjiReadings` và ghi `KanjiNote.readings`; còn lại → mỗi kiểu trong `enabledKinds ∩ {recognize, recall}`)
  - `updateNote(d, id, patch: Partial<NoteInput>): Promise<Note>`
  - `ensureCardsForEnabledKinds(d): Promise<number>` (tạo thẻ còn thiếu, trả số thẻ tạo)
  - `deleteNotes(d, ids): Promise<NotesSnapshot>`; `restoreSnapshot(d, snap: NotesSnapshot): Promise<void>` (cho toast Hoàn tác: note + thẻ + log)
  - `setSuspended(d, noteIds, suspended: boolean)`, `resetProgress(d, noteIds)` (thẻ về `newCard`, giữ log), `addTags(d, noteIds, tags)`, `removeTags(d, noteIds, tags)`, `moveNotes(d, noteIds, deckId)`
  - `getNoteDetail(d, id): Promise<{ note: Note; cards: Card[]; logs: ReviewLog[] }>`
- Produces (`study.ts`):
  - `loadQueue(d, opts: { deckIds: string[]; direction: CardDirection; now?: number }): Promise<QueueResult & { notes: Map<string, Note> }>` (đọc settings, `extraNew:<dayKey>`, log từ `dayStart(now)`)
  - `grade(d, cardId, rating: Rating, opts: { now?: number; durationMs: number; typedAnswer?: string }): Promise<void>` (một transaction, TK §7.5: tính `newNote` = mọi thẻ của note còn `state 0` và chưa có log; hoãn thẻ anh em `buriedUntil = nextDayStart` trừ thẻ đang Learning/Relearning; tự tạm ẩn khi `lapses ≥ 8 && leechAutoSuspend`; đẩy ngăn hoàn tác)
  - `undo(d): Promise<boolean>`; `undoDepth(): number`; `clearUndo(): void`
  - `addExtraNew(d, n: number, now?: number): Promise<void>`

- [ ] **Step 1: Viết test** `notes.test.ts`: `addNote` từ thường → 2 thẻ (`recognize`, `recall`) `state 0`; `addNote` kiểu `kanjiReadings` → 1 thẻ `kanjiReadings` và `kanjiNotes.get('抱').readings` = `['かか.える','だ.く']`; `deleteNotes` rồi `restoreSnapshot` → note, thẻ, log y như trước (so sâu); `resetProgress` đưa thẻ về `state 0`, log còn nguyên; thêm note khi `enabledKinds = ['recognize']`, rồi bật lại `recall` → `ensureCardsForEnabledKinds` trả đúng số thẻ `recall` còn thiếu.
- [ ] **Step 2: Viết test** `study.test.ts`:
  - `again returns in ~1 minute`: thêm 2 note; chấm thẻ đầu (note A) nút 1 lúc `now`; `loadQueue({now: now + 30s}).queue[0]` là thẻ mới của note B (thẻ A chưa đến hạn nên không đứng đầu); `loadQueue({now: now + 61s}).queue[0]` là thẻ A (Learning đến hạn đứng đầu).
  - `easy not again today`: chấm 4 → `loadQueue` tới 03:59 hôm sau không có thẻ đó.
  - `siblings buried`: chấm `recognize` → thẻ `recall` có `buriedUntil = nextDayStart`.
  - `undo three times` (tiêu chí §11): chấm 3 thẻ khác nhau; ghi lại `cards`, `reviewLogs`, `counts` trước mỗi lần chấm; `undo()` 3 lần → mỗi bước khớp đúng ảnh chụp tương ứng (thẻ, log, `buriedUntil` anh em, `counts`); `undoDepth() === 0`.
  - `parent deck includes children` (tiêu chí §11): note ở `N3 › Bài 5` và `N3 › Bài 6`; `loadQueue({deckIds:[bai5]})` chỉ ra note Bài 5; `deckIds:[n3]` ra cả hai.
  - `leech auto-suspend`: thẻ `lapses 7`, `leechAutoSuspend true`, chấm 1 → `suspended true`; undo → `false`.
- [ ] **Step 3: Chạy** `bin/n npm test -- src/db/notes src/db/study` → FAIL.
- [ ] **Step 4: Cài đặt.**
- [ ] **Step 5: Chạy lại** → PASS. Commit `feat(db): notes, card generation, grading with sibling bury and multi-level undo`.

### Task 7: Nhập JSON, CSV, nhận dạng định dạng

**Files:**
- Create: `src/lib/import/types.ts`, `src/lib/import/normalizeJson.ts`, `src/lib/import/parseCsv.ts`, `src/lib/import/detectFormat.ts`
- Test: `src/lib/import/normalizeJson.test.ts`, `src/lib/import/parseCsv.test.ts`, `src/lib/import/detectFormat.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  - `type ItemStatus = 'ok'|'warning'|'error'`
  - `interface ImportSuggestion { field: 'word'|'reading'|'hanviet'; value: string; label: string }`
  - `interface ImportWarning { code: string; message: string; suggestion?: ImportSuggestion }`
  - `interface ImportItem { index: number /* số thứ tự mục (JSON/CSV) hoặc số dòng (văn bản) */; lineEnd?: number; source: string; kind: 'word'|'kanjiReadings'; word: string; reading: string; readingDotted?: string; meaning: string; hanviet?: string; pos?: string; jlpt?: Note['jlpt']; tags: string[]; examples: Note['examples']; mnemonic?: string; deck?: string; readings?: string[] /* chỉ kanjiReadings, bản có dấu chấm */; expectedCount?: number; status: ItemStatus; warnings: ImportWarning[] }`
  - `interface ParseResult { items: ImportItem[]; fatal?: string; fileDeck?: string }`
  - `recomputeStatus(item: ImportItem): ImportItem` (chạy lại kiểm tra cơ bản khi người dùng sửa ô: thiếu từ/nghĩa → error, có warning → warning, còn lại ok)
- Produces: `normalizeJson(text: string): ParseResult`; `normalizeRecord(raw: Record<string, unknown>, index: number): ImportItem` (dùng chung cho CSV); `parseCsv(text: string): ParseResult`; `detectFormat(text: string, fileName?: string): 'json'|'csv'|'freetext'|'backup'`; `stripBom(s: string): string`.

- [ ] **Step 1: Viết test** `normalizeJson.test.ts`: file mẫu §4 (2 mục) → 2 item `ok`, mục 2 có `reading === 'ありがとう'`; mục `{kanji:'勉強', kana:'benkyou', nghia:'học', hv:'MIỄN CƯỜNG', type:'danh từ', jlpt: 5, tags:'bài 1, n5', example:'…', example_vi:'…'}` → `word '勉強'`, `reading 'べんきょう'`, `meaning 'học'`, `hanviet`, `pos`, `jlpt 'N5'`, `tags ['bài 1','n5']`, 1 ví dụ; BOM ở đầu vẫn đọc được; `{deck:'N3', words:[…]}` → `fileDeck 'N3'`; mục thiếu `meaning` ở vị trí 3 → item `status 'error'` có `index 3` và message chứa "thiếu nghĩa"; JSON hỏng `'[{"word": '` → `fatal` là chuỗi tiếng Việt bắt đầu bằng "File JSON bị lỗi", `items` rỗng; `reading 'kaka.eru'` → `reading 'かかえる'`, `readingDotted 'かか.える'`; `jlpt: 'n3'` → `'N3'`.
- [ ] **Step 2: Viết test** `parseCsv.test.ts`: tiêu đề `word,reading,meaning` + dòng `"勉強","べんきょう","học tập, sự học"` → meaning giữ dấu phẩy trong ngoặc kép; phân tách `;` và tab đoán đúng; không có dòng tiêu đề nhận ra được → `fatal` gợi ý dùng văn bản tự do.
- [ ] **Step 3: Viết test** `detectFormat.test.ts`: `'[...]'` → json; `{"app":"kotoba","kind":"backup",…}` → backup; tên `a.csv` → csv; văn bản mẫu §4 → freetext; BOM + `[` → json.
- [ ] **Step 4: Chạy** `bin/n npm test -- src/lib/import` → FAIL. **Step 5: Cài đặt.** **Step 6: Chạy lại** → PASS. Commit `feat(import): JSON/CSV normalization and format detection`.

### Task 8: Parser văn bản tự do

**Files:**
- Create: `src/lib/import/parseFreeText.ts`, `src/lib/import/fixtures/freetext-sample.txt` (đúng 10 dòng ví dụ §4)
- Test: `src/lib/import/parseFreeText.test.ts`

**Interfaces:**
- Consumes: `ImportItem`, `ParseResult` (Task 7), `detect.ts` (Task 3).
- Produces: `parseFreeText(text: string): ParseResult`; mã cảnh báo hằng: `'block-no-kanji'`, `'block-missing-readings'`, `'hanviet-count'`, `'missing-meaning'`, `'unparseable'`.

Luật đúng TK §8.4 (từ, cách đọc, Hán Việt chỉ khi từ có chữ Hán và mỗi token là âm tiết Việt viết hoa có nguyên âm, nghĩa chuẩn hóa `", "` và bỏ khoảng trắng sát ngoặc, khối cách đọc). Trước khi tách: `\r\n`→`\n`, `　` và NBSP → dấu cách, `，` → `,`.

- [ ] **Step 1: Viết test** bảng kết quả mong đợi §4 với fixture, kiểm **từng trường** của 8 item theo thứ tự:
  1. `kind 'kanjiReadings'`, `word ''`, `readings ['かか.える','だ.く']`, `readingDotted 'かか.える、だ.く'`, `reading 'かかえる、だく'`, `expectedCount 3`, `index 1`, `lineEnd 3`, `status 'error'`, mã cảnh báo đúng `['block-no-kanji','block-missing-readings']`, message thứ hai chứa "3 cách đọc" và "2".
  2. `さんれつ` / `さんれつ` / `tham dự, tham gia` / không hanviet / `ok`.
  3. `予防` / `よぼう` / `Phòng ngừa, đề phòng` / `DƯ PHÒNG` / `ok`.
  4. `守衛` / `しゅせい` / `bảo vệ` / `THỦ VỆ` / `ok`.
  5. `縮小` / `しゅくしょう` / `thu hẹp, thu nhỏ` / `SÚC TIỂU`.
  6. `一致` / `いっち` / `nhất trí, thống nhất, giống nhau` / `NHẤT TRÍ`.
  7. `潰す` / `つぶす` / `giết, làm mất, nghiền nát, đập bẹp` / không hanviet / `ok`.
  8. `粗末` / `そまつ` / `Sự hèn mọn; thô sơ, sơ sài (đồ ăn)` / `THÔ MẠT`.
  - `it.todo` cho phần GĐ2: gợi ý 抱 cho khối; gợi ý 参列; "JMdict đọc là しゅえい"; "Thiếu Hán Việt, điền sẵn để duyệt" cho 潰す.
- [ ] **Step 2: Viết test thêm**: chữ Hán đứng riêng trước khối (`抱\nかか.える\nだ.く`) → một item `word '抱'`, `status 'ok'` (không ghi chú nên không cảnh báo thiếu); dòng `# ghi chú` và dòng trống bị bỏ; `'猫,ねこ mèo TV'` → `meaning 'mèo TV'`, không hanviet (TV không có nguyên âm); `'猫,ねこ mèo N3'` → `meaning 'mèo N3'`, không hanviet (có chữ số); `'人,ひと người NHÂN DÂN'` → hanviet `NHÂN DÂN` + cảnh báo `hanviet-count`; dòng không dấu phẩy `'学校 がっこう trường học'` → word `学校`, reading `がっこう`; `'学校,がっこう'` → `status 'error'`, `missing-meaning`; cùng fixture nhưng `\r\n`, `　`, `，` → kết quả y hệt (Review Focus 2); dòng `'hello world'` → `unparseable`.
- [ ] **Step 3: Chạy** `bin/n npm test -- src/lib/import/parseFreeText` → FAIL. **Step 4: Cài đặt.** **Step 5: Chạy lại** → PASS. Commit `feat(import): free-text parser with reading blocks`.

### Task 9: Kế hoạch nhập và ghi nhập

**Files:**
- Create: `src/lib/import/plan.ts`, `src/db/importService.ts`, `public/samples/sample-2.json`, `public/samples/sample-n5.json`, `public/samples/sample-freetext.txt`
- Test: `src/lib/import/plan.test.ts`, `src/db/importService.test.ts`

**Interfaces:**
- Consumes: Task 7–8, `addNote`/`updateNote`/`moveNotes` (Task 6), `createDeck` (Task 10 — **thứ tự**: Task 9 tự gọi `d.decks.add` qua hàm nội bộ `createDeckRow` trong `importService.ts`; Task 10 chuyển sang dùng `createDeck` khi có).
- Produces (`plan.ts`):
  - `type SameDeckPolicy = 'update'|'skip'`; `type OtherDeckPolicy = 'keep'|'move'|'copy'`
  - `interface ImportTarget { deckId?: string; newDeck?: { name: string; parentId?: string } }`
  - `interface PlannedWrite { item: ImportItem; deckRef: { deckId: string } | { newDeckName: string; parentId?: string }; existingNoteId?: string }`
  - `interface ImportPlan { create: PlannedWrite[]; update: PlannedWrite[]; move: PlannedWrite[]; skipped: { item: ImportItem; reason: string }[]; errors: ImportItem[]; newDecks: { name: string; parentId?: string }[]; otherDeckConflicts: number }`
  - `planImport(items: ImportItem[], ctx: { target: ImportTarget; decks: Deck[]; notes: Note[]; sameDeck: SameDeckPolicy; otherDeck: OtherDeckPolicy }): ImportPlan`
  - `dedupeKey(item: { kind: 'word'|'kanjiReadings'; word: string; reading: string }): string` (`kanjiReadings` → `k:<word>`, còn lại `w:<word>|<reading>`)
- Produces (`importService.ts`): `applyImportPlan(d, plan: ImportPlan): Promise<{ created: number; updated: number; moved: number; deckIds: string[] }>` (một transaction trên `decks, notes, cards, kanjiNotes, meta`); `importSampleN5(d): Promise<string /* deckId của "Mẫu N5" */>`.

Luật: TK §8.5. Mục `error` vào `errors`. Mục có `deck` → tập theo `findDeckByPath`, không có thì thêm vào `newDecks`. Trùng trong cùng file → giữ mục sau, mục trước vào `skipped` với lý do "Trùng với dòng N trong file" (Review Focus 1). Cập nhật chỉ ghi đè trường có giá trị trong mục nhập.

- [ ] **Step 1: Viết test** `plan.test.ts`: 2 mục mới vào tập rỗng → `create.length 2`; cùng 2 mục với 2 note đã có trong tập đích → `update.length 2`, `create 0`; `sameDeck 'skip'` → `skipped 2`; note đã có ở tập khác: `otherDeck 'keep'` → skipped, `'move'` → `move.length 1`, `'copy'` → `create.length 1`, `otherDeckConflicts 1`; khối cách đọc `抱` có thêm cách đọc so với note cũ → `update` (khớp theo chữ Hán); file có `勉強/べんきょう` hai lần → 1 create, 1 skipped với lý do chứa "Trùng"; mục `deck: 'N3 › Bài 5'` chưa có → `newDecks` chứa nó; perf: 10.000 mục với 10.000 note sẵn có < 1000 ms.
- [ ] **Step 2: Viết test** `importService.test.ts` (tiêu chí §11):
  - `reimport keeps progress`: nhập `sample-2.json` (đọc từ `public/samples`) → 2 note; chấm 1 thẻ; nhập lại → kết quả `created 0, updated 2`; thẻ đã chấm còn nguyên `fsrs` và log.
  - `broken json writes nothing`: `normalizeJson('[{')` có `fatal`; không gọi `applyImportPlan`; đếm bảng vẫn 0. Và `applyImportPlan` ném lỗi giữa chừng (giả lập bằng mục có `deckRef` tới id không tồn tại) → không có bản ghi nào được ghi (transaction).
  - `free text into new deck then 3 more lines`: nhập fixture văn bản tự do (sau khi điền `抱` vào ô Từ của mục khối) vào tập mới "Bài đọc" → 8 note; chấm 1 thẻ; nhập 3 dòng (2 dòng cũ + 1 dòng mới) vào chính tập đó → `created 1, updated 2`, tổng 9 note, thẻ đã chấm giữ `fsrs`.
  - `importSampleN5` → tập "Mẫu N5" có 15 note.
- [ ] **Step 3: Tạo file mẫu**: `sample-2.json` = đúng ví dụ JSON §4; `sample-freetext.txt` = ví dụ văn bản §4; `sample-n5.json` = `{ "deck": "Mẫu N5", "words": [15 từ N5 thật, đủ reading, meaning tiếng Việt, hanviet khi có kanji, jlpt "N5", ≥ 5 từ có examples] }`.
- [ ] **Step 4: Chạy** `bin/n npm test -- src/lib/import/plan src/db/importService` → FAIL. **Step 5: Cài đặt.** **Step 6: Chạy lại** → PASS. Commit `feat(import): import planning with duplicate policies and atomic apply`.

### Task 10: Tập thẻ và xuất tập

**Files:**
- Create: `src/db/decks.ts`, `src/lib/export/deckJson.ts`, `src/lib/export/freeText.ts`
- Modify: `src/db/importService.ts` (dùng `createDeck`)
- Test: `src/db/decks.test.ts`, `src/lib/export/export.test.ts`

**Interfaces:**
- Consumes: Task 5 (`subtreeIds`), Task 6, Task 7–9 (để test vòng xuất → nhập).
- Produces (`db/decks.ts`): `createDeck(d, input: { name: string; parentId?: string; description?: string; color?: string; newPerDay?: number }): Promise<Deck>`; `updateDeck(d, id, patch: Partial<Omit<Deck,'id'|'createdAt'>>): Promise<void>` (chặn đặt cha là chính nó hoặc con cháu: ném `Error('Không thể đặt tập con làm tập cha')`); `mergeDecks(d, sourceId, targetId): Promise<void>` (chuyển note và tập con sang đích, xóa nguồn); `deleteDeck(d, id, opt: { mode: 'delete' } | { mode: 'move'; targetId: string }): Promise<void>` (áp cho cả cây con; `move` chuyển mọi note của cây sang `targetId`, giữ thẻ và log, xóa các tập trong cây); `listDecksWithCounts(d, now?: number): Promise<Array<Deck & { path: string; noteCount: number; dueCount: number }>>`.
- Produces (`lib/export`): `exportDeckJson(deckPath: string, notes: Note[]): string` (định dạng `{deck, words}` §4, chỉ trường có giá trị); `exportFreeText(notes: Note[]): string` (mỗi từ `word,reading meaning HÁNVIỆT`; note khối cách đọc → dòng chữ Hán + mỗi cách đọc một dòng).

- [ ] **Step 1: Viết test** `decks.test.ts`: `deleteDeck(bai5, {mode:'move', targetId: n4})` (tiêu chí §11) → mọi note cũ của Bài 5 giờ thuộc N4, số note không đổi, `fsrs` và log của từng thẻ y nguyên; `deleteDeck(x, {mode:'delete'})` xóa note, thẻ, log của cả cây; `mergeDecks` dồn note; đặt cha vòng → ném lỗi; `listDecksWithCounts` cho `path` và `noteCount` đúng.
- [ ] **Step 2: Viết test** `export.test.ts`: xuất JSON rồi `normalizeJson` + `planImport` vào tập rỗng → nội dung từng note bằng bản gốc (word, reading, meaning, hanviet, tags, examples, mnemonic); xuất văn bản tự do rồi `parseFreeText` → word/reading/meaning/hanviet bằng gốc, kể cả khối cách đọc `抱`.
- [ ] **Step 3: Chạy** → FAIL. **Step 4: Cài đặt.** **Step 5: Chạy lại** → PASS. Commit `feat(decks): deck management and deck export`.

### Task 11: Sao lưu, khôi phục, .ics, thống kê

**Files:**
- Create: `src/db/backup.ts`, `src/lib/ics.ts`, `src/lib/stats.ts`, `src/db/statsService.ts`
- Test: `src/db/backup.test.ts`, `src/lib/ics.test.ts`, `src/lib/stats.test.ts`

**Interfaces:**
- Produces (`backup.ts`): `interface BackupFile { app: 'kotoba'; kind: 'backup'; schemaVersion: number; exportedAt: number; decks: Deck[]; notes: Note[]; cards: Card[]; reviewLogs: ReviewLog[]; kanjiNotes: KanjiNote[]; confusionPairs: ConfusionPair[]; meta: MetaRow[] }`; `exportBackup(d): Promise<BackupFile>` (ghi `lastBackupAt`… **sau** khi chụp, để file không chứa chính dấu thời gian đó); `validateBackup(raw: unknown): BackupFile` (ném `Error` tiếng Việt: "Đây không phải file sao lưu của Kotoba", "File sao lưu thiếu dữ liệu: <bảng>", "File sao lưu từ phiên bản mới hơn, hãy cập nhật app"); `restoreBackup(d, file: BackupFile): Promise<void>` (một transaction: xóa sạch rồi ghi); `wipeAll(d): Promise<void>`; `backupFileName(now: number): string` (`kotoba-backup-YYYY-MM-DD.json`); `needsBackupReminder(lastBackupAt: number|undefined, hasData: boolean, now: number): boolean` (> 14 ngày).
- Produces (`ics.ts`): `buildReminderIcs(opts: { time: string /* 'HH:MM' */; startDate: Date; uid: string; summary: string; description?: string; dtstamp: Date }): string`.
- Produces (`stats.ts`): `computeStreak(logs: ReviewLog[], minDailyGoal: number, now: number, dayStartsAt: number): { current: number; longest: number }`; `retention(logs, now, days = 30): number | null` (log Review: rating > 1 / tổng); `forecast(cards: Card[], now, days, dayStartsAt): number[]` (số thẻ Review đến hạn mỗi ngày, ngày 0 gồm cả quá hạn); `overloadWarning(next7: number[]): boolean` (max > 1,5 × trung bình và max ≥ 20); `heatmap(logs, now, dayStartsAt): Map<string, number>` (365 ngày); `noteStatus(cards: Card[]): 'new'|'learning'|'young'|'mature'|'suspended'` (thẻ yếu nhất; mature = `scheduled_days ≥ 21`); `statusDistribution(notes, cardsByNote)`; `newPerWeek(logs, now, weeks = 12): number[]` (đếm log `newNote`); `topLapses(notes, cardsByNote, n = 20)`; `studyTimeToday(logs, now, dayStartsAt): number` (ms).

- [ ] **Step 1: Viết test** `backup.test.ts`: dựng DB có 2 tập, 3 note, thẻ đã chấm, log, `kanjiNotes`, settings đã đổi → `exportBackup` → `wipeAll` → `restoreBackup(validateBackup(JSON.parse(JSON.stringify(file))))` → từng bảng `toEqual` bản trước (tiêu chí §11, sắp theo id). Review Focus 4: `validateBackup({app:'other'})`, thiếu bảng `cards`, `schemaVersion: 99` đều ném lỗi đúng câu; sau khi ném, dữ liệu DB còn nguyên. `needsBackupReminder(now − 15 ngày, true, now) === true`, `14 ngày − 1 phút → false`, `hasData false → false`.
- [ ] **Step 2: Viết test** `ics.test.ts`: `buildReminderIcs({time:'20:30', startDate: 2026-12-10, uid:'kotoba-abc', summary:'Học Kotoba mỗi ngày', dtstamp: 2026-12-09T12:00Z})` chứa các dòng `BEGIN:VCALENDAR`, `VERSION:2.0`, `DTSTART:20261210T203000` (không `Z`), `RRULE:FREQ=DAILY`, `BEGIN:VALARM`, `TRIGGER:PT0M`, `ACTION:DISPLAY`, `UID:kotoba-abc`, ngắt dòng `\r\n`; dòng dài > 75 octet được gấp (dòng sau bắt đầu bằng dấu cách).
- [ ] **Step 3: Viết test** `stats.test.ts`: chuỗi 3 ngày liên tiếp đạt mục tiêu → `current 3`; hôm nay chưa đạt nhưng hôm qua đạt → `current` vẫn tính tới hôm qua; ngày đạt < mục tiêu làm đứt chuỗi; `longest` đúng; `retention` 3/4 → 0.75, không log → null; `forecast` đếm đúng ngày; `overloadWarning([5,5,5,40,5,5,5]) === true`, `([1,1,1,4,1,1,1]) === false` (max < 20); `noteStatus` các trường hợp.
- [ ] **Step 4: Chạy** → FAIL. **Step 5: Cài đặt** (`statsService.ts` chỉ đọc bảng rồi gọi `lib/stats`, không cần test riêng). **Step 6: Chạy lại** → PASS. Commit `feat: backup/restore, ics reminder, stats computations`.

### Task 12: Vỏ giao diện, điều hướng, thành phần UI chung

**Files:**
- Create: `src/styles/tokens.css`, `src/styles/base.css`, `src/ui/{Dialog,Toast,Button,Banner,CharGrid,EmptyState,ErrorBoundary}.tsx`, `src/ui/toast-store.ts`, `src/features/layout/{AppLayout,NavBar}.tsx`, `src/features/lookup/LookupPage.tsx`, `src/features/practice/PracticePage.tsx`, `src/features/about/AboutPage.tsx`, `src/lib/providers.ts`, `src/hooks/useLiveQuery.ts` (dùng `dexie-react-hooks` nếu muốn — thêm phụ thuộc thì ghi README)
- Modify: `src/App.tsx`, `index.html` (Google Fonts `preconnect` + `link` với `display=swap`, `<html lang="vi">`, `theme-color`)
- Test: `src/features/layout/NavBar.test.tsx`, `src/ui/Toast.test.tsx`, `src/features/about/AboutPage.test.tsx`

**Interfaces:**
- Produces: route theo TK §9 (HashRouter): `/`, `/practice`, `/lookup`, `/decks`, `/decks/:id`, `/notes/new`, `/notes/:id`, `/import`, `/stats`, `/settings`, `/about`; `Dialog` (props `open, title, onClose, children, actions`, bẫy focus, Esc đóng, trả focus); `toast.show({ message: string; actionLabel?: string; onAction?: () => void; durationMs?: number })` (mặc định 8000 ms, vùng `aria-live="polite"`); `CharGrid({ text: string; size: 'lg'|'md' })` (mỗi ký tự một ô vuông có chữ thập mờ, `lang="ja"`, phông Klee One); `EmptyState({ title, body, actions })`; `ErrorBoundary` hiện "Đã có lỗi xảy ra. Hãy tải lại trang." và nút Tải lại; `useDueCount(): number` (cho huy hiệu và tiêu đề tab).
- Produces (`providers.ts`, §10): `DictionaryProvider`, `HandwritingProvider`, `MnemonicProvider`, `SentenceChecker` và các kiểu `LookupResult`, `Stroke`, `CheckResult`; bản cục bộ GĐ1: `nullSentenceChecker` (trả `null`), `templateMnemonicProvider` (trả `null` ở GĐ1), `emptyDictionaryProvider` (kết quả rỗng). GĐ2 thay bằng bản JMdict.

- [ ] **Step 1: Viết test** `NavBar.test.tsx`: render có đúng 6 liên kết với nhãn "Học hôm nay", "Luyện tập", "Tra từ", "Kho từ", "Thống kê", "Cài đặt"; huy hiệu hiện số khi `dueCount 12`; `document.title === '(12) Kotoba'` (và `'Kotoba'` khi 0). `Toast.test.tsx`: `toast.show({message:'Đã xóa 3 từ', actionLabel:'Hoàn tác', onAction})` → bấm "Hoàn tác" gọi `onAction` một lần và toast biến mất. `AboutPage.test.tsx`: trang Giới thiệu chứa tên mọi nguồn ở bảng §8.1 (jmdict-simplified/EDRDG, Unihan, hanzi-writer-data, KanjiCanvas, Kanjium, kanji-data, kanji-frequency, Tatoeba, TALPCo) kèm giấy phép, cộng thư viện dùng ở GĐ1 (React, Dexie, ts-fsrs, wanakana, Workbox) và phông chữ (SIL OFL). Ghi rõ dữ liệu từ điển sẽ dùng từ GĐ2 (tiêu chí §11).
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Cài đặt** theo §9: thanh tab đáy `< 768px` có `padding-bottom: env(safe-area-inset-bottom)`, thanh trên cùng `≥ 768px`; theme qua `data-theme` trên `<html>` (auto theo `prefers-color-scheme`); focus ring rõ; `LookupPage`/`PracticePage` là `EmptyState` "Tính năng này có ở giai đoạn 2" / "giai đoạn 3". Route nặng (`/decks*`, `/notes/*`, `/import`, `/stats`, `/settings`, `/about`) dùng `React.lazy`.
- [ ] **Step 4: Chạy lại** → PASS; `bin/n npm run build` thành công. Commit `feat(ui): app shell, navigation, dialogs, toasts, about page`.

### Task 13: Màn hình Học hôm nay

**Files:**
- Create: `src/features/study/{StudyPage,StudyCard,CardFront,CardBack,GradeBar,TypeAnswer,StudyFilters,DoneScreen,StudyBanners}.tsx`, `src/features/study/useStudySession.ts`, `src/lib/speech.ts`
- Test: `src/features/study/StudyPage.test.tsx`, `src/lib/speech.test.ts`

**Interfaces:**
- Consumes: `loadQueue`, `grade`, `undo`, `undoDepth`, `addExtraNew` (Task 6), `importSampleN5` (Task 9), `getSettings`/`saveSettings` (Task 2), `matchesReading`, `matchesMeaning`, `previewKana`, `splitReadings` (Task 3), `formatInterval`, `createScheduler().preview` (Task 4), `computeStreak`, `forecast`, `overloadWarning`, `needsBackupReminder` (Task 11), `CharGrid`, `toast`, `Banner` (Task 12).
- Produces (`speech.ts`): `getVoice(lang: 'ja-JP'|'vi-VN'): SpeechSynthesisVoice | null`; `speak(text, lang, rate): void`; `useHasVoice(lang): boolean` (lắng nghe `voiceschanged`).
- Produces (`useStudySession.ts`): `useStudySession(): { card?: Card; note?: Note; counts: QueueCounts; flipped: boolean; flip(): void; rate(r: Rating): Promise<void>; undo(): Promise<void>; canUndo: boolean; previews: Record<Rating,string>; suggestedRating?: Rating; submitTyped(text: string): void; done: boolean; nextLearningDue?: number; reload(): Promise<void> }` — gọi lại `loadQueue` sau mỗi lần chấm/hoàn tác (Review Focus 3).

Hành vi theo TK §9 "Học hôm nay" và "Chế độ gõ": thẻ `recognize` mặt trước chữ Nhật (CharGrid), `recall` mặt trước nghĩa, `kanjiReadings` mặt trước chữ Hán; mặt sau đủ trường, câu ví dụ tô đậm từ (bọc `<b>` quanh lần xuất hiện của `word` trong `jp`), mẹo nhớ chỉ sau khi lật và tự mở khi bấm Quên; chip chữ Hán không bấm được; phím tắt Space/Enter (lật), 1–4 (chấm, chỉ khi đã lật), P, U, E (mở `/notes/:id`) — bỏ qua phím khi focus đang ở ô nhập; chạm thẻ để lật; màn hình hoàn thành có con dấu 済, chuỗi ngày, số lượt hôm nay, giờ quay lại (`nextLearningDue`), nút "Học thêm 5 từ" (`addExtraNew(5)` rồi `reload`) và "Luyện tập tự do" (`/practice`); kho trống → `EmptyState` có nút "Nhập từ" (`/import`) và "Dùng bộ mẫu N5"; dải cảnh báo dồn thẻ, dải nhắc học (đã qua `reminderTime`, còn thẻ, chưa đóng hôm nay — lưu `meta['reminderDismissed']`), dải nhắc sao lưu; nhãn "Hay quên" khi `lapses ≥ 6` kèm liên kết "Viết mẹo nhớ"; `showHanviet false` thì ẩn Hán Việt ở mặt sau; `autoPlayAudio` thì phát âm `ja-JP` khi lật; nút phát âm ẩn khi `useHasVoice('ja-JP')` là `false`; ô chọn tập/kiểu ôn/chiều thẻ lưu vào settings (`selectedDeckIds`, `studyMode`, `cardDirection`).

- [ ] **Step 1: Viết test** `StudyPage.test.tsx` (jsdom + fake-indexeddb, DB riêng truyền qua context hoặc `vi.mock('../../db/db')`): kho trống hiện nút "Dùng bộ mẫu N5", bấm → hiện thẻ đầu và ba số đếm (Mới 10); nhấn Space → mặt sau hiện nghĩa; bốn nút có nhãn khoảng (nút Quên ghi "1 ph"); nhấn `3` → thẻ kế tiếp, số Mới giảm 1; nhấn `u` → quay lại thẻ trước, số Mới như cũ; chế độ gõ với thẻ `recall`: gõ `benkyou` (khi đáp án là べんきょう) → nút "Nhớ" có `aria-pressed`/thuộc tính gợi ý, vùng `aria-live` đọc "Đúng"; gõ sai → gợi ý "Quên". `speech.test.ts`: không có giọng `ja-JP` → `getVoice` trả `null`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Cài đặt** (hiệu ứng lật và đóng dấu bằng CSS, tắt trong `@media (prefers-reduced-motion: reduce)`). **Step 4: Chạy lại** → PASS. Commit `feat(study): today's study screen with flip/type modes, shortcuts and undo`.

### Task 14: Kho từ và form từ

**Files:**
- Create: `src/features/deck/{DecksPage,DeckTree,DeckMenu,DeckDialogs,NoteTable,NoteFilters,BulkBar}.tsx`, `src/features/deck/NoteFormPage.tsx`, `src/lib/image.ts`
- Test: `src/features/deck/NoteTable.test.tsx`, `src/features/deck/DeckDialogs.test.tsx`, `src/lib/image.test.ts`

**Interfaces:**
- Consumes: Task 6 (`notes.ts`), Task 10 (`decks.ts`, `exportDeckJson`, `exportFreeText`), `noteStatus` (Task 11), `toast`, `Dialog`, `CharGrid` (Task 12), `@tanstack/react-virtual`.
- Produces (`image.ts`): `resizeImageToDataUrl(file: Blob, maxSize = 400): Promise<string>` (canvas, giữ tỉ lệ, cạnh dài ≤ 400 px, `image/webp` hoặc `image/jpeg` 0.85); `fitWithin(w, h, max): { width: number; height: number }` (thuần, có test).

Hành vi theo TK §9 "Kho từ", "Xóa tập": cột tập (cây, tên, số từ, số đến hạn, nút Học → `/` với `selectedDeckIds=[id]`, menu: đổi tên/mô tả/màu, từ mới mỗi ngày, gộp vào…, lưu trữ/bỏ lưu trữ, xuất JSON, xuất văn bản tự do, Nhập vào tập này → `/import?deck=id`, xóa); "Tạo tập mới"; trên điện thoại danh sách tập là màn hình đầu, chọn tập mở bảng. Bảng cột: từ, cách đọc, nghĩa, trạng thái (Mới/Đang học/Đang nhớ/Đã thuộc/Tạm ẩn), lần ôn tới, số lần quên; tìm (word/reading/meaning/hanviet, không dấu), lọc trạng thái/tag/JLPT, sắp xếp theo cột; chọn nhiều → thanh hàng loạt: gắn tag, bỏ tag, tạm ẩn, bỏ tạm ẩn, học lại từ đầu, chuyển tập, xóa (toast "Đã xóa N từ" + Hoàn tác gọi `restoreSnapshot`). Form: mọi trường Note (ví dụ thêm/xóa dòng, ảnh dán `paste` hoặc chọn file, emoji gõ vào trường `image` dưới dạng văn bản không cần — chỉ ảnh), xem trước thẻ, danh sách thẻ (kiểu, trạng thái, đến hạn, độ ổn định, lần quên), lịch sử chấm (ngày, nút, thời gian).

- [ ] **Step 1: Viết test** `image.test.ts`: `fitWithin(1600, 800, 400)` → `{400, 200}`; `fitWithin(300, 200, 400)` → không đổi. `NoteTable.test.tsx`: 10.000 note → số hàng DOM được render < 100 (cuộn ảo); gõ "hoc" vào ô tìm lọc ra note có nghĩa "học tập"; chọn 2 hàng → "Xóa" → toast có "Hoàn tác" → bấm → 2 hàng trở lại. `DeckDialogs.test.tsx`: hộp thoại xóa tập có hai lựa chọn "Xóa luôn các từ" và "Chuyển các từ sang tập…"; chọn chuyển mà chưa chọn tập đích thì nút Xác nhận bị vô hiệu.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Cài đặt.** **Step 4: Chạy lại** → PASS. Commit `feat(deck): deck library, virtual note table, bulk actions, note form`.

### Task 15: Trình nhập 4 bước

**Files:**
- Create: `src/features/import/{ImportPage,StepSource,StepTarget,StepPreview,StepDone,PreviewTable}.tsx`, `src/features/import/useImportWizard.ts`
- Test: `src/features/import/ImportPage.test.tsx`

**Interfaces:**
- Consumes: `detectFormat`, `normalizeJson`, `parseCsv`, `parseFreeText`, `recomputeStatus` (Task 7–8), `planImport` (Task 9), `applyImportPlan`, `importSampleN5` (Task 9), `listDecksWithCounts`, `createDeck` (Task 10), `validateBackup`/`restoreBackup` (Task 11 — file sao lưu chuyển sang hộp thoại khôi phục), `Dialog`, `toast`.
- Produces: route `/import` (nhận `?deck=<id>` để chọn sẵn đích).

Hành vi theo TK §8.6: bước 1 (ô dán, chọn file `.txt,.csv,.json`, nút tải `sample-2.json` và `sample-freetext.txt`, "Dùng bộ mẫu N5"); file `fatal` → thông báo lỗi, không sang bước 2; bước 2 (tạo tập mới: tên + tập cha; thêm vào tập có sẵn: ô tìm + danh sách); bước 3 (tóm tắt số mới/cập nhật/chuyển/bỏ qua/lỗi, danh sách lỗi "Mục 3: thiếu nghĩa", hai lựa chọn trùng (cùng tập: Cập nhật/Bỏ qua; tập khác: hỏi một lần khi `otherDeckConflicts > 0`), bảng cuộn ảo cột Trạng thái, Từ, Cách đọc, Nghĩa, Hán Việt, Từ loại, JLPT, Tag, Cảnh báo; ô sửa được → `recomputeStatus` + `planImport` lại; lọc "Chỉ dòng có cảnh báo/lỗi"; nút "Dùng gợi ý" mỗi gợi ý và "Áp dụng mọi gợi ý"); bước 4 (ghi, kết quả, "Học ngay", "Xem trong Kho từ"; sau lần ghi thành công đầu tiên gọi `navigator.storage?.persist?.()` — TK §6.1). Mục `error` không được ghi.

- [ ] **Step 1: Viết test** `ImportPage.test.tsx`: dán văn bản tự do mẫu §4 → bước 2 chọn "Tạo tập mới" tên "Bài đọc" → bước 3 thấy 8 dòng, 1 dòng lỗi "Khối cách đọc chưa có chữ Hán"; bật lọc → còn 1 dòng; gõ `抱` vào ô Từ của dòng đó → trạng thái thành cảnh báo (còn "3 cách đọc nhưng chỉ có 2"); xác nhận → kết quả "Đã thêm 8 từ"; DB có tập "Bài đọc" với 8 note. Dán `[{` → thông báo bắt đầu "File JSON bị lỗi", không có nút sang bước 2.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Cài đặt.** **Step 4: Chạy lại** → PASS. Commit `feat(import): four-step import wizard with editable preview`.

### Task 16: Thống kê và Cài đặt

**Files:**
- Create: `src/ui/Chart.tsx` (thanh SVG, lịch nhiệt SVG), `src/features/stats/StatsPage.tsx`, `src/features/settings/{SettingsPage,BackupSection,ReminderSection,DangerZone}.tsx`
- Test: `src/features/settings/SettingsPage.test.tsx`, `src/features/settings/DangerZone.test.tsx`, `src/features/stats/StatsPage.test.tsx`

**Interfaces:**
- Consumes: `statsService` + `lib/stats` (Task 11), `exportBackup`, `validateBackup`, `restoreBackup`, `wipeAll`, `backupFileName`, `buildReminderIcs` (Task 11), `getSettings`/`saveSettings` (Task 2), `ensureCardsForEnabledKinds` (Task 6), `Dialog`, `toast`.

Hành vi theo TK §9 "Thống kê", "Cài đặt", TK §10: ô số, dự báo 30 ngày, lịch nhiệt 1 năm, phân bố trạng thái, từ mới theo tuần, 20 từ hay quên nhất (mở form sửa); biểu đồ có `role="img"` và `aria-label` mô tả số liệu. Cài đặt: thanh trượt tỉ lệ nhớ 0,80–0,97 bước 0,01 có câu "Cao hơn = ôn nhiều hơn", ô bước học (`1m 10m`, kiểm định dạng `^\d+[mhd]$`), từ mới/ngày 0–200, ôn tối đa/ngày, khoảng ôn tối đa, giờ sang ngày mới, fuzz, kiểu thẻ (`recognize`, `recall`; đổi → `ensureCardsForEnabledKinds`), tự tạm ẩn thẻ hay quên, giao diện, tự phát âm, hiện Hán Việt, furigana, tốc độ giọng, mục tiêu tối thiểu; trạng thái lưu trữ bền (`navigator.storage.persisted()`, nút "Yêu cầu lưu bền"); liên kết Nhập; Sao lưu (tải file, ghi `lastBackupAt`), Khôi phục (chọn file → `validateBackup` → Dialog "Thay toàn bộ dữ liệu hiện tại?" → `restoreBackup`); Nhắc học (giờ, tải `kotoba-nhac-hoc.ics`, nút "Cho phép thông báo" gọi `Notification.requestPermission()` và lưu `notificationsEnabled`); liên kết Giới thiệu; Vùng nguy hiểm (Dialog, ô gõ, nút Xóa chỉ bật khi gõ đúng `XÓA`).

- [ ] **Step 1: Viết test** `SettingsPage.test.tsx`: đổi "Từ mới mỗi ngày" thành 20 → `getSettings` ra 20; nhập bước học `1m abc` → hiện lỗi "Bước học không hợp lệ" và không lưu. `DangerZone.test.tsx`: gõ `xoa` → nút Xóa vô hiệu; gõ `XÓA` → bật; bấm → DB trống. `StatsPage.test.tsx`: DB có log 3 ngày liên tiếp đạt mục tiêu → ô "Chuỗi hiện tại" hiện 3; DB trống → `EmptyState` hướng dẫn học thẻ đầu tiên.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Cài đặt.** **Step 4: Chạy lại** → PASS. Commit `feat: stats and settings screens with backup, restore, reminders`.

### Task 17: PWA, thông báo cục bộ, ngân sách dung lượng, `_headers`

**Files:**
- Create: `src/pwa/registerSW.ts`, `src/pwa/notify.ts`, `scripts/size.mjs`, `public/_headers`, `public/icons/icon.svg` + PNG 192/512/maskable (tạo bằng `bin/n npx @vite-pwa/assets-generator`, commit PNG)
- Modify: `vite.config.ts`, `src/main.tsx`, `package.json` (script `size`)
- Test: `src/pwa/notify.test.ts`, `scripts/size.test.mjs` (hoặc test trong Vitest cho hàm tính)

**Interfaces:**
- Produces (`notify.ts`): `shouldNotifyOnOpen(opts: { now: number; reminderTime: string; dueCount: number; standalone: boolean; permission: NotificationPermission; enabled: boolean; lastNotifiedDay?: string; dayStartsAt: number }): boolean`; `notifyIfDue(): Promise<void>` (dùng `registration.showNotification('Kotoba mỗi ngày', { body: 'Bạn còn N thẻ cần học hôm nay' })`, ghi `meta['lastNotifiedDay']`).
- Produces (`scripts/size.mjs`): đọc `dist/index.html`, lấy các `<script type="module" src>` và `<link rel="modulepreload">`, gzip từng file (node:zlib), in tổng KB, thoát mã 1 nếu ≥ 1 MiB.

Cấu hình `VitePWA({ registerType: 'prompt', manifest: { name: 'Kotoba mỗi ngày', short_name: 'Kotoba', lang: 'vi', theme_color: '#1d2f57', background_color: '#ffffff', display: 'standalone', icons }, workbox: { globPatterns: ['**/*.{js,css,html,svg,png,json,txt}'], navigateFallback: 'index.html', runtimeCaching: [Google Fonts CSS → StaleWhileRevalidate, fonts.gstatic.com → CacheFirst 1 năm] } })`. `registerSW.ts` dùng `virtual:pwa-register`: `onNeedRefresh` → `toast.show({ message: 'Có bản mới, tải lại?', actionLabel: 'Tải lại', onAction: () => updateSW(true), durationMs: Infinity })`. `_headers` đúng TK §11 (CSP nguyên văn).

- [ ] **Step 1: Viết test** `notify.test.ts`: đủ điều kiện → `true`; `standalone false` → `false`; trước giờ nhắc → `false`; `dueCount 0` → `false`; đã báo hôm nay → `false`; `permission 'denied'` → `false`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy** `bin/n npm test && bin/n npm run build && bin/n npm run size` → test PASS; `dist/sw.js`, `dist/manifest.webmanifest`, `dist/_headers` có mặt; `size` in tổng < 1024 KB và thoát 0. Commit `feat(pwa): installable offline PWA, update prompt, local notification, size budget`.

### Task 18: Kiểm thử đầu-cuối, CI, README

**Files:**
- Create: `playwright.config.ts`, `e2e/study.spec.ts`, `e2e/import.spec.ts`, `e2e/layout.spec.ts`, `e2e/offline.spec.ts`, `.github/workflows/ci.yml`
- Modify: `README.md`

**Interfaces:**
- Consumes: toàn bộ app. `playwright.config.ts`: `webServer: { command: 'npx vite preview --port 4173 --strictPort', port: 4173 }`, Chromium, `use.baseURL`.

- [ ] **Step 1: Viết** `e2e/study.spec.ts`: mở `/`, bấm "Dùng bộ mẫu N5", học bằng **bàn phím** hoàn toàn (Tab tới thẻ không cần chuột: Space lật, `3` chấm, `u` hoàn tác) qua 3 thẻ; số "Mới" giảm đúng; `e2e/import.spec.ts`: tiêu chí §11 "tạo tập mới từ văn bản mẫu rồi nhập thêm 3 dòng vào chính tập đó" qua giao diện → Kho từ tập đó có 9 từ, không trùng; `e2e/layout.spec.ts`: viewport 360×740, mỗi route (`/`, `/practice`, `/lookup`, `/decks`, `/import`, `/stats`, `/settings`, `/about`, có dữ liệu mẫu) `document.documentElement.scrollWidth <= 360`; `e2e/offline.spec.ts`: tải `/`, chờ service worker `ready`, nạp bộ mẫu, `context.setOffline(true)`, `page.reload()`, vẫn thấy thẻ và chấm được.
- [ ] **Step 2: Chạy** `bin/e2e` → các test PASS (sửa app nếu lộ lỗi; mỗi lỗi sửa kèm unit test nếu là lỗi logic).
- [ ] **Step 3: Viết** `.github/workflows/ci.yml` theo TK §11: `actions/checkout`, `actions/setup-node` (22, cache npm), `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run size`, bước Playwright (`npx playwright install --with-deps chromium && npx playwright test`), deploy `cloudflare/wrangler-action@v3` với `command: pages deploy dist --project-name=kotoba --branch=${{ github.head_ref || github.ref_name }}`, chỉ chạy khi `secrets.CLOUDFLARE_API_TOKEN != ''`.
- [ ] **Step 4: Hoàn thiện README**: giới thiệu; chạy dự án (`bin/n`, `bin/e2e`); cấu trúc mã; định dạng nhập (JSON, CSV, văn bản tự do, ví dụ); deploy Cloudflare Pages từng bước (tạo project, API token quyền Pages Edit, `CLOUDFLARE_ACCOUNT_ID`, secrets trên GitHub, tên miền riêng tùy chọn), dự phòng GitHub Pages; ghi chú thêm provider AI sau này (§10); **bảng tiêu chí §11** (mỗi dòng → tên test hoặc bước kiểm tra tay, trạng thái "Đạt"/"Giai đoạn N"); mục "Quyết định" (gom mọi **Quyết định** trong thiết kế + phát sinh khi làm, kể cả: tham số FSRS giữ mặc định vì chưa có bộ tối ưu chạy trong trình duyệt; ngăn hoàn tác mất khi tải lại; `hanzi-writer-data-ja` không có trên npm, GĐ2 dùng `hanzi-writer-data-jp`); kiểm tra tay Lighthouse (chạy `npx lighthouse` trong image Playwright với `--chrome-flags=--headless`, ghi điểm vào README; nếu không chạy được thì ghi hướng dẫn).
- [ ] **Step 5: Chạy toàn bộ** `bin/n npm run lint && bin/n npm run typecheck && bin/n npm test && bin/n npm run build && bin/n npm run size && bin/e2e` → tất cả thành công. Commit `test(e2e): main flows, 360px layout, keyboard, offline; CI and README`.
