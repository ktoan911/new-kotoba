# Kotoba Phase 1.5 Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Kotoba into a two-sided flashcard app with a Quizlet-style flip/swipe study screen, front/back-only import, offline kanji lookup and a new eye-catching look, without losing any existing user data.

**Architecture:** Same stack and layering as phase 1 (`src/lib` pure logic, `src/db` Dexie services, `src/features/*` React screens, `src/ui` shared components). The data model collapses to `Note {front, back}` with one card per note via a Dexie v3 upgrade that reuses one pure migration function for backups. The kanji dictionary is a generated, lazily fetched, precached JSON file.

**Tech Stack:** Vite 8, React 19, TS strict (`verbatimModuleSyntax`), react-router-dom 7 HashRouter, Dexie 4 + dexie-react-hooks, ts-fsrs 6, @tanstack/react-virtual, vite-plugin-pwa 2, Vitest + jsdom + fake-indexeddb, Playwright 1.65.2.

**Spec:** `docs/superpowers/specs/2026-12-10-kotoba-redesign-design.md`. It overrides `docs/requirements.md` and `docs/superpowers/specs/2026-12-09-kotoba-phase1-design.md` wherever they conflict. Read the redesign spec in full before starting any task.

## Global Constraints

- Node never runs on the host. Use `bin/n <cmd>` (Docker node:22), e.g. `bin/n npm test`, `bin/n npm run lint`, `bin/n npm run typecheck`, `bin/n npm run build`, `bin/n npm run size`. Run e2e with `bin/e2e` (Playwright image).
- Every task ends with lint, typecheck, the full unit suite, build and size all green. Tasks that touch UI flows also run `bin/e2e`.
- CSP `script-src 'self'`: no inline scripts or inline event-handler attributes in `index.html`. `public/_headers` and `vercel.json` stay equal (a test enforces it).
- Dexie liveQuery rule: inside a liveQuery callback, never natively `await` a non-Dexie promise before Dexie reads.
- All UI copy is Vietnamese. Japanese text gets `lang="ja"`.
- WCAG AA: text contrast ≥ 4.5:1 in both themes; everything usable by keyboard; works at 360 px width.
- Respect `prefers-reduced-motion`: no 3D rotation or fling animation, use a fade.
- First-load JS stays within the `scripts/size.mjs` budget. Kanji data and the N5 sample must not be in the first-load bundle.
- Never lose user data: the v3 upgrade and the v1-backup restore are lossless except for the dropped fields the spec names (`pos`, `pitch`, `readingDotted`).
- Commit messages are conventional style and end with `Co-Authored-By: <the model that wrote it> <noreply@anthropic.com>`. Never push or deploy. Never dispatch subagents.

## Review Focus

1. **Upgrading a real v2 database:** several cards per note, review logs, a note missing fields, a stale second tab. Expect no crash, no lost text or progress, logs re-pointed, and the old tab reloads. Tested in Task 3.
2. **Touch input on a card:** a tap flips; text selection, a vertical scroll, a short drag and an open lookup sheet must never flip or grade. Tested in Tasks 5 and 8.
3. **Messy pasted or uploaded text:** UTF-8 BOM, CRLF, quoted cells with tabs or newlines, trailing separators, blank lines, NFD Vietnamese. Expect correct splits and duplicate detection. Tested in Task 2.
4. **Kanji lookup offline:** after install, with no network, lookup still works because the data is precached. If loading fails, a Vietnamese message appears and the card stays usable. Tested in Tasks 7, 8 and 10.
5. **Rapid input:** fast swipes, keys and undo after a swipe keep the phase 1 guarantees (no double grade, undo reverts the right card). Tested in Task 5.

---

### Task 1: Remove unfinished and dropped features

**Files:**
- Delete: `src/features/practice/`, `src/features/lookup/`, `src/features/study/TypeAnswer.tsx`, `e2e/type-mode.spec.ts`
- Modify: `src/App.tsx`, `src/features/layout/NavBar.tsx` (+ test), `src/features/study/{StudyCard,StudyPage,useStudySession,GradeBar}.tsx|ts` (+ tests), `src/features/settings/*` (+ tests), `README.md`

**Interfaces:**
- Produces: the nav has exactly 4 items: `/` "Học", `/decks` "Kho từ", `/stats` "Thống kê", `/settings` "Cài đặt". `#/practice` and `#/lookup` redirect to `/`. There is no type-answer mode in study; `isTypedAnswerCorrect` and the type-mode code are gone. Settings shows no "Chế độ học", "Hướng thẻ", "Loại thẻ", furigana, Hán Việt or auto-audio controls. The `Settings` type itself is unchanged until Task 3.

- [ ] **Step 1:** Update `NavBar.test.tsx`: `LABELS = ['Học', 'Kho từ', 'Thống kê', 'Cài đặt']`, hrefs `['/', '/decks', '/stats', '/settings']`. Add an App routing test: navigating to `#/practice` renders the study route. Run it; expect FAIL.
- [ ] **Step 2:** Implement the nav and routes; delete the practice and lookup features.
- [ ] **Step 3:** Remove type mode from study (component, hook branches, tests, e2e spec) and remove the settings controls listed above (plus their tests). Remove `kana` helpers and the `wanakana` dependency only if nothing else imports them (the import pipeline still does until Task 3; leave it then).
- [ ] **Step 4:** Remove README sections describing the removed features. Run lint, typecheck, tests, build, size and `bin/e2e`; all pass.
- [ ] **Step 5:** Commit `refactor: drop practice, lookup and type-answer mode`.

### Task 2: Pure front/back import splitter and planner

**Files:**
- Create: `src/lib/flashImport/split.ts`, `src/lib/flashImport/plan.ts`, `src/lib/flashImport/tsv.ts`, and tests next to each

**Interfaces:**
- Produces:
  ```ts
  export type FaceSep = 'tab' | 'comma' | 'dash' | { custom: string }
  export type CardSep = 'newline' | 'semicolon' | { custom: string }
  export interface RawCard { line: number; source: string; front: string; back: string }
  export function normalizeFace(s: string): string           // trim, NFC, CRLF/CR → LF
  export function detectFaceSep(text: string): 'tab' | 'dash' | 'comma'
  export function splitCards(text: string, opts: { face: FaceSep; card: CardSep; swap: boolean }): RawCard[]
  // plan.ts
  export interface ExistingNote { id: string; deckId: string; front: string; back: string }
  export type PlanStatus = 'new' | 'update' | 'duplicate' | 'missing'
  export interface PlanRow extends RawCard { status: PlanStatus; noteId?: string }
  export function planImport(rows: RawCard[], existing: ExistingNote[], deckId: string): PlanRow[]
  // tsv.ts
  export function exportTsv(cards: { front: string; back: string }[]): string
  ```
- `line` is 1-based, the line where the card starts. `source` is the raw text of the card.

- [ ] **Step 1: Failing tests for `splitCards` / `detectFaceSep`:**
  - Tab: `猫\tねこ` gives `{front:'猫', back:'ねこ'}`. `猫\tねこ\tcon mèo` gives back `'ねこ\ncon mèo'`. `"a"\t"b\nc"` gives back `'b\nc'` (quoted multi-line cell). `"x""y"\tz` gives front `x"y`.
  - Comma: `食べる,ăn, uống` gives back `'ăn, uống'`. `"a,b",c` gives `{front:'a,b', back:'c'}`.
  - Dash: `犬 - con chó - vật nuôi` gives `{front:'犬', back:'con chó - vật nuôi'}`.
  - Custom `{custom:'='}`: `水=nước` splits.
  - Card separators: `a\tb;c\td` with `card:'semicolon'` gives 2 cards. With `card:{custom:'||'}`, `a\tb||c\td` gives 2 cards.
  - Edge input: blank lines are skipped. A leading BOM is stripped. CRLF input gives the same result as LF. `猫` (no separator) gives `{front:'猫', back:''}`. `swap:true` exchanges the faces. NFD `ăn` equals NFC.
  - `line` numbers count blank lines and continue correctly after a quoted multi-line cell.
  - `detectFaceSep`: all lines tabbed gives `'tab'`; ` - ` lines give `'dash'`; comma lines give `'comma'`; under 80% agreement gives `'tab'`; `;` is never detected.
- [ ] **Step 2: Failing tests for `planImport` and `exportTsv`:**
  - Same deck, same front and back: `duplicate`.
  - One existing note and one batch row with the same front but a different back: `update` with `noteId`.
  - Two existing notes with that front: `new`. Two batch rows with that front: both `new`.
  - The same front in another deck: `new`.
  - An empty face: `missing`.
  - Comparison uses `normalizeFace` (CRLF and NFD variants match).
  - `exportTsv` quotes cells containing a tab, newline or `"`. `splitCards(exportTsv(cards), {face:'tab', card:'newline', swap:false})` round-trips exactly, including multi-line backs.
- [ ] **Step 3:** Implement. Tab parsing is RFC 4180 with a tab delimiter. Comma parsing honours quotes but splits only at the first unquoted comma and keeps the rest verbatim, minus the surrounding quotes of the first cell. Other separators split at their first occurrence. Use no `src/db` runtime imports.
- [ ] **Step 4:** Tests pass. Lint and typecheck pass. Commit `feat(import): front/back splitter and import planner`.

### Task 3: Front/back data model, DB v3 upgrade, backup v2, rewired app

The big switch. At the end, every screen works on `front`/`back` with the existing styling. The import page is functional but plain.

**Files:**
- Modify: `src/db/types.ts`, `src/db/db.ts`, `src/db/settings.ts`, `src/db/backup.ts`, `src/db/notes.ts`, `src/db/study.ts`, `src/db/decks.ts`, `src/db/statsService.ts`, `src/db/importService.ts`, `src/lib/srs/queue.ts` (+ `queueLimits.ts`), `src/main.tsx`, and every feature that reads `word`, `reading`, `meaning`, `hanviet`, `kind`, `enabledKinds`, `studyMode`, `cardDirection` etc. (study, deck, import, settings, stats), plus their tests and the e2e helpers and specs.
- Create: `src/db/legacy.ts` (+ test), `src/db/upgrade.test.ts`, `src/data/n5.tsv` (the N5 sample as `front<TAB>back`, converted from `public/samples/sample-n5.json` with back = `reading · meaning`), `src/features/import/` rewritten on top of Task 2
- Delete: `src/lib/import/**` (old formats), `src/lib/export/{deckJson,freeText}.ts`, `src/lib/kana/**` and `wanakana` if unused, `public/samples/*` (old samples), and any tests for these.

**Interfaces:**
- Consumes: Task 2's `splitCards`, `detectFaceSep`, `planImport`, `exportTsv`, `normalizeFace`.
- Produces:
  ```ts
  interface Note { id; deckId; front: string; back: string; tags: string[]; image?: string; createdAt; updatedAt }
  interface Card { id; noteId; fsrs: StoredFsrsCard; suspended: boolean; buriedUntil?: number }   // no kind
  // ReviewLog: unchanged from phase 1.
  // Settings: remove enabledKinds, autoPlayAudio, showHanviet, furiganaMode, studyMode, cardDirection,
  //           streakFreezesPerWeek; add showBackFirst: boolean (default false)
  export const DB_VERSION = 3; export const SCHEMA_VERSION = 2   // backup format
  // legacy.ts
  export interface LegacyNote { /* phase-1 Note shape, every field optional/unknown-safe */ }
  export interface LegacyCard { id: string; noteId: string; kind?: string; fsrs: StoredFsrsCard; suspended?: boolean; buriedUntil?: number }
  export function legacyToFlash(n: LegacyNote): Note
  export function pickKeptCard(cards: LegacyCard[]): LegacyCard
  export function migrateLegacy(notes: LegacyNote[], cards: LegacyCard[], logs: ReviewLog[]):
    { notes: Note[]; cards: Card[]; logs: ReviewLog[] }
  // notes.ts
  export type NoteInput = { front: string; back: string; tags?: string[] }
  export function addNote(d, deckId, input: NoteInput, now?): Promise<Note>      // creates exactly one card
  export function updateNote(d, id, patch: Partial<NoteInput & { deckId: string }>, now?): Promise<void>
  // importService.ts
  export function applyImport(d, deckId: string, rows: PlanRow[], now?): Promise<{ added: number; updated: number }>
  export function importSampleN5(d, now?): Promise<string>   // deck id; sample text loaded with a dynamic `import('../data/n5.tsv?raw')`
  export function exportDeckTsv(d, deckId: string): Promise<string>
  ```
- The `[deckId+front]` index serves the importer's duplicate lookup.

- [ ] **Step 1: Failing tests for `legacy.ts`:**
  - `back` holds the non-empty lines in this order: reading (omitted when equal to the word), hanviet, meaning, one line per example, `Mẹo: …`, `Âm giống: …`.
  - The example line format is `jp (reading) — vi`: `(reading)` is omitted when empty, and so is ` — vi`.
  - `jlpt` `N5` is added as tag `N5` (no duplicate if already tagged). `image` is kept. `pos`, `pitch` and `readingDotted` are dropped.
  - A note missing `word` or `meaning` gives `''` and does not throw.
  - `pickKeptCard`:
    - `recognize` with `reps 2` plus `recall` with `reps 9` → recognize;
    - `recognize` with `reps 0` plus `recall` with `reps 3` → recall;
    - all at `reps 0` → recognize;
    - no `recognize` card → highest `reps`.
  - The kept card keeps its `suspended` and `buriedUntil`. `kind` is removed.
  - `migrateLegacy` re-points logs of dropped cards to the kept card's id. A card whose note is missing is dropped.
- [ ] **Step 2: Failing upgrade test (`upgrade.test.ts`):** open a fake-indexeddb database with a raw Dexie declaring the phase-1 `version(1)` and `version(2)` schemas. Write 2 decks, 3 notes (one `kanjiReadings` note, one with examples and an image, one missing `meaning`), several cards per note with logs on each, and kanjiNotes and confusionPairs rows. Close it, then open `KotobaDB` v3 on the same name. Assert:
  - the notes are converted as in Step 1;
  - each note has exactly one card;
  - log count is unchanged and every log's `cardId` exists;
  - `kanjiNotes` and `confusionPairs` are gone;
  - settings with removed keys come back sanitized, with `showBackFirst` false.
- [ ] **Step 3: Failing backup tests:**
  - Export has `schemaVersion: 2` and tables `decks`, `notes`, `cards`, `reviewLogs`, `meta`.
  - Restore of a v2 file round-trips, including `image`.
  - Restore of a phase-1 v1 file (reuse the existing v1 fixtures) gives the same result as the upgrade.
  - v2 deep validation rejects a note without `front` string or `tags` array, and a card without numeric `fsrs` fields or with `state` outside 0..3, before any write.
  - The `TABLE_KEYS` versus `d.tables` guard test is updated.
- [ ] **Step 4:** Implement types, `legacy.ts`, `db.ts`, backup and settings:
  - `db.ts`: keep the `version(1)` and `version(2)` declarations. `version(3)` has the new stores, deletes the two dropped tables and runs `.upgrade()` with `migrateLegacy` over all rows.
  - In `main.tsx`, the app db gets `on('versionchange')` → close, then `location.reload()`.
- [ ] **Step 5:** Rewire services and screens:
  - **Services:** queue and study services lose card kinds, siblings and direction. The study queue is still due cards first, then new cards per the per-day and per-deck limits.
  - **Study screen:** shows `note.front` on the front and `note.back` on the back, with `white-space: pre-wrap` and `lang="ja"` on the front, plus `image` under the back when present. `showBackFirst` swaps which face shows first.
  - **Grading:** GradeBar shows only "Chưa thuộc" (rating 1) and "Đã thuộc" (rating 3); keys `1`/`←` and `2`/`→` grade.
  - **Kho từ:** columns Mặt trước, Mặt sau (one line, ellipsis), Tập, Trạng thái, Lần ôn tới. The "Hay quên" badge shows when `lapses ≥ 6`. Search matches front or back.
  - **Note form:** Mặt trước and Mặt sau textareas, Tập, Nhãn.
  - **Deck menu:** "Xuất (.tsv)" uses `exportDeckTsv`.
  - **Settings:** add a "Hiện mặt sau trước" switch; remove the dropped fields.
- [ ] **Step 6: Rewrite `src/features/import`** (functional, plain styling):
  - Source: a textarea, a file input for `.txt,.csv,.tsv`, and a "Dùng bộ mẫu N5" button.
  - Separator radios with the Task 2 options, defaulted by `detectFaceSep`, with a custom text input. A "Đổi mặt trước/sau" checkbox.
  - Live preview: count chips per status; rows show front and back, the status label (Mới / Cập nhật / Trùng / Thiếu mặt) and `source` for `missing`. Virtualize the preview when there are more than 200 rows.
  - Target: an existing deck or a new deck name.
  - "Nhập N thẻ" calls `applyImport` and the done step shows the counts.
  - Tests cover each status, deck creation and sample import.
- [ ] **Step 7:** Delete the old import and export libraries and samples. Update the e2e helpers and specs (`study`, `import`, `layout`, `offline`) to the new model and flows. Run all checks, including `bin/e2e`; all pass.
- [ ] **Step 8:** Update README's data and import sections and add the rollback warning from the spec. Commit in logical pieces (`feat(db): front/back model with lossless v3 upgrade`, `feat(import): Quizlet-style front/back import`, …).

### Task 4: Design system and app shell

**Files:**
- Modify: `src/styles/tokens.css` (+ its contrast test), `src/styles/base.css`, `src/styles/forms.css`, `index.html` (fonts and theme-color), `vite.config.ts` (manifest `theme_color`/`background_color`), `src/features/layout/{AppLayout,NavBar}.tsx`, `src/ui/*` (Dialog, Toast, buttons)
- Create: `src/ui/icons.tsx` (inline SVG icons: study, decks, stats, settings, flip, speaker, undo, edit, shuffle, prev, next, close, kanji, plus)

**Interfaces:**
- Produces: the CSS variables later tasks use: `--color-bg`, `--color-surface`, `--color-card`, `--color-text`, `--color-text-muted`, `--color-primary`, `--color-primary-hover`, `--color-on-primary`, `--color-accent`, `--color-known`, `--color-unknown`, `--color-on-known`, `--color-on-unknown`, `--radius-card: 20px`, `--radius-pill`, `--shadow-card`, `--shadow-raised`, `--font-ui`, `--font-ja`. Button classes: `.btn`, `.btn-primary`, `.btn-ghost`, `.btn-known`, `.btn-unknown`, `.icon-btn`. `<Icon name="…" />` from `src/ui/icons.tsx`. Keep or alias any older variable names still used, so untouched screens stay readable until Task 9.

- [ ] **Step 1:** Update the token contrast test to the spec §5.6 palette (light and dark). Every text/background pair, including white on known/unknown/primary, must be ≥ 4.5:1. Run it; expect FAIL.
- [ ] **Step 2:** Implement the tokens (light and dark; `data-theme` works as before), the fonts (Be Vietnam Pro 400/500/600/700 and Noto Sans JP 400/500/700, still loaded non-blocking via `enableWebFonts`), base typography, and pill buttons with focus rings.
- [ ] **Step 3:** App shell:
  - Below 768 px: a bottom tab bar with icon and label, active pill highlight and safe-area padding.
  - From 768 px: a top bar with the logo "Kotoba" and tabs.
  - Content max width about 960 px.
  - The nav due badge stays.
  - Update `theme-color` meta and manifest colours to the new primary/background. iOS meta tags stay.
- [ ] **Step 4:** Restyle Dialog and Toast to the new tokens (rounded, raised shadow; a bottom sheet under 600 px for Dialog). Existing tests pass. NavBar tests check the icons are `aria-hidden` and the labels remain.
- [ ] **Step 5:** All checks and `bin/e2e` (layout at 360 px) pass. Commit `feat(ui): new design system and app shell`.

### Task 5: Flashcard component and the Học screen

**Files:**
- Create: `src/ui/Flashcard.tsx` (+ `flashcard.css`, test)
- Modify: `src/features/study/*` (StudyPage, StudyCard → uses Flashcard, GradeBar, DoneScreen, StudyBanners styling), `study.css`

**Interfaces:**
- Produces:
  ```tsx
  interface FlashcardProps {
    front: ReactNode; back: ReactNode; flipped: boolean; onFlip(): void
    swipe?: { onLeft(): void; onRight(): void; leftLabel: string; rightLabel: string }
    corner?: ReactNode          // top-right slot (speaker, 漢 button in Task 8)
    cardRef?: Ref<HTMLElement>  // Task 8 needs the element for selection checks
  }
  ```
- Behaviour:
  - Click or tap flips both ways, without limit. Nothing flips when the event target is interactive, when `window.getSelection()` is non-empty and inside the card, or when the pointer moved more than 8 px.
  - Swipe: horizontal pointer drag (`touch-action: pan-y`) moves and tilts the card and fades in a coloured label. Release past 35% of the width, or above 0.5 px/ms with dx > 60 px, flings it out and calls `onLeft`/`onRight`; otherwise it springs back.
  - A drag that starts mostly vertical is ignored.
  - Faces are two layers with `backface-visibility` and a `rotateY` transition. With reduced motion, a fade replaces it.
  - The card is `role="group"` with `aria-label` "Thẻ: mặt trước" / "Thẻ: mặt sau" and an `aria-live` polite region for the shown face.

- [ ] **Step 1: Failing Flashcard tests:**
  - Click flips, and a second click flips back.
  - Clicking a button inside does not flip.
  - No flip while a selection inside the card exists (mock `getSelection`).
  - A pointer drag of dx 300 on a 400 px-wide card (mock `getBoundingClientRect`) calls `onRight`; dx −300 calls `onLeft`; dx 50 calls neither and does not flip.
  - A vertical drag calls nothing.
- [ ] **Step 2:** Implement Flashcard.
- [ ] **Step 3: Học screen:**
  - **Header:** a progress bar (reviewed today versus remaining in queue) and chips "Ôn: n", "Mới: n".
  - **Card:** Flashcard with front and back (`showBackFirst` respected). The speaker button sits in the corner when the shown face has Japanese and a ja-JP voice exists.
  - **Buttons:** "Chưa thuộc" (`btn-unknown`) and "Đã thuộc" (`btn-known`) below the card, each with the next-interval preview in small text. Undo and edit are icon buttons.
  - **Keys:** Space/Enter flip; ←/1 grade 1; →/2 grade 3; U/Z undo; E edit. The keys are ignored while a dialog or sheet is open or focus is in a text field.
  - **Swipe** grades left → 1 and right → 3.
  - **Grading:** keep the phase-1 optimistic next-card path and double-grade guards, and the undo stack. A swipe goes through the same `rate()` path as the buttons.
  - **Done screen:** celebration and today's counts. Show "Học thêm 10 từ mới" (existing `addExtraNew`) when unseen new cards exist, plus "Lật thẻ tự do" (link to `#/flashcards`; that route arrives in Task 6, so a plain link is fine).
  - **Empty state** (no cards at all): "Dùng bộ mẫu N5" (one tap, `importSampleN5`) and "Nhập thẻ".
  - Banners and the iOS install hint keep working, restyled.
- [ ] **Step 4: Tests:**
  - Keyboard flip back and forth.
  - The ← and → keys grade with ratings 1 and 3.
  - Swipe right grades 3.
  - Undo after a swipe restores that card.
  - Rapid double key press grades once.
  - The empty state imports the sample.
  - `showBackFirst` shows the back first.
  - Update `e2e/study.spec.ts`: flip, flip back, grade with keys and buttons, and a mouse-drag swipe.
- [ ] **Step 5:** All checks and `bin/e2e` pass. Commit `feat(study): Quizlet-style flip and swipe study screen`.

### Task 6: Free browse ("Lật thẻ tự do")

**Files:**
- Create: `src/features/browse/BrowsePage.tsx` (+ test, css), `src/db/browse.ts` (+ test)
- Modify: `src/App.tsx` (routes `flashcards` and `flashcards/:deckId`), the deck menu or row in Kho từ (adds "Lật thẻ"), `DoneScreen`

**Interfaces:**
- Produces: `loadBrowseNotes(d, deckId?: string): Promise<Note[]>`. With a deck id it returns that deck plus its descendants. Without one it returns the decks in `settings.selectedDeckIds`, or all non-archived decks when that list is empty. Notes come in `createdAt` order and suspended notes are included.
- Also produces: `shuffle<T>(xs: T[], rng = Math.random): T[]` in `src/lib/shuffle.ts`.

- [ ] **Step 1:** Failing tests:
  - `loadBrowseNotes` covers the deck subtree, the selected decks and the empty-selection fallback.
  - `shuffle` with a seeded rng is deterministic and keeps all items.
  - BrowsePage: shows "1 / N". → and the next button advance and reset to the front face (or back if `showBackFirst`). ← goes back. Space flips both ways. The shuffle toggle reorders and returns to 1. An empty deck shows an empty state with a link to import.
  - Nothing writes review logs (assert the reviewLogs count is unchanged).
- [ ] **Step 2:** Implement it with Flashcard (no swipe grading; swipe left/right means next/previous).
- [ ] **Step 3:** All checks pass. Add an e2e spec `e2e/browse.spec.ts` (open from Kho từ, navigate, flip). Commit `feat(browse): free flip-through of a deck`.

### Task 7: Kanji dictionary data

**Files:**
- Create: `scripts/build-kanji.mjs`, `scripts/hanviet-overrides.json`, `public/data/kanji.json` (generated, committed), `public/data/LICENSE-kanji.txt`, `src/lib/kanji/dict.ts` (+ test), `src/lib/kanji/dataSpotCheck.test.ts`
- Modify: `vite.config.ts` only if the precache needs it (json is already precached under `**/*.json`; make sure `data/kanji.json` is in the precache manifest and not ignored), `src/features/about/AboutPage.tsx` (attribution), `README.md`

**Interfaces:**
- Produces:
  ```ts
  export interface KanjiEntry { char: string; hanViet: string[]; on: string[]; kun: string[]; meanings: string[]; strokes: number }
  export function kanjiIn(text: string): string[]                    // distinct CJK ideographs in order of appearance
  export function loadKanjiDict(fetchFn?: typeof fetch): Promise<Map<string, KanjiEntry>>   // memoized; fetches 'data/kanji.json' relative to the document
  export function lookupKanji(text: string, dict: Map<string, KanjiEntry>, max = 12): { char: string; entry?: KanjiEntry }[]
  ```
- Data file format: `{ "学": [["học"], ["ガク"], ["まな.ぶ"], ["study","learning","science"], 8], … }`.

- [ ] **Step 1:** Write `scripts/build-kanji.mjs` (run with `bin/n node scripts/build-kanji.mjs`). It:
  - downloads `http://www.edrdg.org/kanjidic/kanjidic2.xml.gz` (gunzip with `node:zlib`), or uses a local path passed as an argument;
  - keeps every `<character>` with a `cp_type="jis208"` code point;
  - extracts `r_type="vietnam"` (first 3, lowercased), `ja_on`, `ja_kun`, English meanings (no `m_lang` attribute) and the first stroke count;
  - applies `scripts/hanviet-overrides.json` (`{"生": ["sinh", …], …}` replaces the list; at most 50 entries; include 𠮟 and 剝, and fix 生, 本, 読, 込 and any other spot-check failures);
  - prints coverage and **exits non-zero** if fewer than 2,100 grade-1..8 (jōyō) kanji have a Hán Việt reading;
  - writes compact JSON.

  No new npm dependencies. Parse the XML with a small hand-written tokenizer or regex per `<character>` block.
- [ ] **Step 2:** Run it and commit the output.
  - **`dataSpotCheck.test.ts`:** reads `public/data/kanji.json` from disk and asserts the first Hán Việt reading for: 学 học, 生 sinh, 本 bản, 読 độc, 日 nhật, 人 nhân, 大 đại, 年 niên, 国 quốc, 食 thực, 北 bắc, 何 hà, 春 xuân, 肉 nhục, 電 điện, 行 hành, 水 thủy, 火 hỏa, 山 sơn, 川 xuyên, 月 nguyệt, 木 mộc, 金 kim, 土 thổ, 先 tiên, 語 ngữ, 話 thoại, 書 thư, 見 kiến, 会 hội.
  - Compare after normalizing old and new tone placement (e.g. `thuỷ` = `thủy`, `hoả` = `hỏa`).
  - Also assert there are ≥ 6,000 entries and that 嘘 and 噂 are present.
- [ ] **Step 3:** Failing tests for `dict.ts`:
  - `kanjiIn('日本語のテスト漢字日')` gives `['日','本','語','漢','字']`; kana and Latin are ignored.
  - `lookupKanji` caps at `max` and gives `entry: undefined` for unknown chars.
  - `loadKanjiDict` calls `fetchFn` once across concurrent calls and rejects with an `Error` when the response is not ok. A failed load can be retried by a later call.
  Then implement.
- [ ] **Step 4:** Attribution:
  - Add an About page section: "Dữ liệu Hán tự: KANJIDIC2 © EDRDG, giấy phép CC BY-SA 4.0", with a link.
  - Add the same to the README.
  - Add `LICENSE-kanji.txt`.
- [ ] **Step 5:** Run `bin/n npm run build`. Confirm `data/kanji.json` is in `dist/sw.js`'s precache list and absent from first-load JS (size check). All checks pass. Commit `feat(kanji): offline KANJIDIC2 dictionary with Hán Việt readings`.

### Task 8: Kanji lookup UI

**Files:**
- Create: `src/features/kanji/KanjiSheet.tsx`, `src/features/kanji/useSelectionLookup.ts`, `src/features/kanji/KanjiButton.tsx`, `kanji.css`, tests
- Modify: the study screen and BrowsePage (pass `cardRef` and the `corner` button, render the chip and sheet), the keyboard handlers (ignored while the sheet is open)

**Interfaces:**
- Consumes: `loadKanjiDict`, `lookupKanji`, `kanjiIn` (Task 7); `Flashcard` `cardRef` and `corner` (Task 5).
- Produces:
  - `useSelectionLookup(cardRef): { text: string; rect?: DOMRect } | null` listens to `selectionchange`. It is non-null when the selection is non-collapsed, both ends are inside the card, and the text contains a kanji.
  - `<KanjiSheet text open onClose />`.
  - `<KanjiButton text onOpen />` renders nothing when `kanjiIn(text)` is empty.

- [ ] **Step 1: Failing tests:**
  - The selection hook returns text for a selection inside the card. It returns null for a selection outside the card, a kana-only selection or a collapsed selection.
  - KanjiSheet:
    - Loading: shows "Đang tải…".
    - Each kanji: shows a big char with `lang="ja"`, the Hán Việt in uppercase (`HỌC`), the On and Kun readings, the meanings joined with ", " and "n nét".
    - Unknown char: "Chưa có dữ liệu cho chữ này".
    - Load failure: "Không tải được dữ liệu Hán tự" with a "Thử lại" button.
    - Esc closes it and returns focus to the opener.
  - Study: with the sheet open, Space, ← and → do nothing. Tapping the chip neither flips nor grades.
  - KanjiButton is hidden for a kana-only face.
- [ ] **Step 2:** Implement:
  - With a fine pointer, the chip "Tra Hán tự" floats near the selection rect, clamped to the viewport.
  - With a coarse pointer, it docks at the card's bottom edge.
  - The sheet uses the Task 4 Dialog (a bottom sheet on narrow screens).
  - The 漢 corner button opens the sheet for the visible face's text.
  - Selection inside the card never flips it (already covered by Task 5).
- [ ] **Step 3:** Add `e2e/kanji.spec.ts`:
  - Study a sample card containing 学 (or any kanji in the sample).
  - Select its text programmatically, click "Tra Hán tự" and expect the Hán Việt reading in uppercase.
  - Repeat offline (`context.setOffline(true)` after the service worker has precached). It still works.
- [ ] **Step 4:** All checks and `bin/e2e` pass. Commit `feat(kanji): select-to-lookup and 漢 button on cards`.

### Task 9: Restyle the remaining screens

**Files:**
- Modify: `src/features/deck/*` and `deck.css`, `src/features/import/*` and `import.css`, `src/features/stats/*` and `stats.css`, `src/features/settings/*` and `settings.css`, `src/features/about/*`, `src/features/backup/*`, `IosInstallHint`, plus any leftover old-token usage.

**Interfaces:**
- Consumes: the Task 4 tokens, classes and `Icon`.

- [ ] **Step 1: Kho từ:**
  - **Header:** a page title, a search field and the "Nhập thẻ" (primary) and "Thêm thẻ" buttons.
  - **Deck list:** cards with a colour dot, the card count and due count, and actions Học, Lật thẻ, ⋯.
  - **Note list:** clean rows with the front (lang ja, bold), the back (muted, one line), and status and next-review chips.
  - **Bulk bar:** a floating pill bar.
  - **Note form:** large textareas with a live mini preview card.
- [ ] **Step 2: Other screens:**
  - **Import page:** a step header, a big paste area with a drop-zone look, the separator options as segmented controls, a preview as compact cards or rows with coloured status chips, and a sticky "Nhập N thẻ" button.
  - **Stats:** tiles as rounded cards with large numbers; charts use the new palette.
  - **Settings:** grouped cards with clear section titles, switches for booleans, and the danger zone visually separated. About is linked from Settings.
- [ ] **Step 3:** Remove leftover old tokens and dead CSS. Existing tests stay green (update selectors only where the markup changed for real). `e2e/layout.spec.ts`: there is no horizontal scroll at 360 px on every route, including `/flashcards` and `/import`. Run all checks and `bin/e2e`; all pass.
- [ ] **Step 4:** Commit `feat(ui): restyle Kho từ, import, stats and settings`.

### Task 10: Final pass — e2e coverage, README, budgets

**Files:**
- Modify: `e2e/*`, `README.md`, `.github/workflows/ci.yml` (only if new specs need it), `docs/requirements.md` (a pointer at the top to the redesign spec)

- [ ] **Step 1: E2E** covers the full path:
  - Empty app → "Dùng bộ mẫu N5" → study: flip, flip back, swipe right, ← grade, undo.
  - Done screen → "Lật thẻ tự do".
  - Import by pasting `猫\tcon mèo\n犬\tcon chó` into a new deck, plus a duplicate re-import that shows "Trùng".
  - Kanji lookup.
  - Offline reload.
  - Layout at 360 px.
  - Run with `--repeat-each=3`: no flakes.
- [ ] **Step 2: README** (Vietnamese):
  - New feature overview: flashcards, swipe, browse, kanji lookup, the import format with examples of each separator.
  - Keyboard shortcuts.
  - "Quyết định" entries for every redesign decision in the spec's §7.
  - The DB v3 rollback warning.
  - KANJIDIC2 attribution.
  - Manual checks: iOS swipe and text selection, install, notifications, Lighthouse on the Vercel URL.
- [ ] **Step 3:** Run lint, typecheck, unit tests, build, size and e2e; all pass. Record the numbers in the task report. Commit `docs: phase 1.5 README and e2e coverage`.
