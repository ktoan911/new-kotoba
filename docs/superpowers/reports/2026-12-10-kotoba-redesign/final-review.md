# Final whole-branch review: Kotoba phase 1.5 redesign

Range: 22b9ead..31d1e9c (29 commits), branch `redesign`. Reviewer: fable. Read-only; the working tree is unchanged apart from this file.

How it was reviewed: the diff is too large for one pass, so I read the current source of every high-stakes module in full (`src/db/{db,legacy,backup,study,notes,settings,browse,importService,versionChange}.ts`, `src/lib/srs/{queue,queueLimits}.ts`, `src/lib/flashImport/*`, `src/ui/{Flashcard,Dialog}.tsx`, `src/ui/flashcard.css`, `src/features/study/*`, `src/features/kanji/*`, `src/features/browse/BrowsePage.tsx`, `src/features/import/ImportPage.tsx`, `src/features/deck/NoteFormPage.tsx`, `src/lib/kanji/dict.ts`, `src/main.tsx`, `vite.config.ts`, `public/_headers`, `vercel.json`, `index.html`, `perf/grade-latency.spec.ts`) and used the packaged diffs for the rest (deletions, decks, hooks, routes). CSS and tests were skimmed, not read line by line. The deck screens, Settings, Stats and About were not re-read beyond their diffs; their task reviews stand.

What I ran: only the import splitter, in Docker (`bin/n node --experimental-strip-types -e …`, no files written), against real-world inputs. I did not re-run the unit or e2e suites; the 579 unit / 39 e2e figures are the implementers'. I inspected the existing `dist/` for the precache and inline-script checks.

### Strengths

- **Migration design is sound.** One pure `migrateLegacy`/`legacyToFlash` serves both the Dexie v3 upgrade and the v1-backup restore, and a test asserts the two paths give the same data (`backup.test.ts` "restoring a format-1 file gives the same data as upgrading a phase-1 database"). Every conversion is total (`str`/`num` helpers), so one malformed row cannot abort the upgrade. A failed upgrade aborts the versionchange transaction, leaving v2 data intact.
- **Card and log rules match the spec exactly**: `recognize` if studied, else most reps, tie to `recognize`; `suspended`/`buriedUntil` kept; logs of dropped siblings re-pointed so deleting a note still deletes its history; only changed logs are rewritten.
- **Restore is atomic and re-validates**: `restoreBackup` validates again whoever calls it, clears and writes in one transaction, sanitizes settings and `extraNew:*`, and a test proves a mid-write failure rolls back.
- **Queue and grading simplified correctly** to one card per note; new-word limits still resolve through log → card → note, which works on migrated data because logs were re-pointed. `unseenNew` drives "Học thêm 10 từ mới" honestly.
- **Study-session concurrency is careful**: turn tokens, the serialized write chain and `loadSeq` make double grades and double undos structurally impossible rather than timing-dependent.
- **Flashcard gesture handling shows real thought**: selection is read at press (the browser clears it before click), mouse-over-glyph selects instead of swiping, a long-press selection cancels a swipe mid-drag, a second finger is ignored, `lostpointercapture` and `pointercancel` spring back. Reduced motion is a true crossfade, and its `!important` shorthand correctly beats the global 0.01 ms rule.
- **Kanji lookup is modal for real**: the shared `Dialog` makes the page inert and `shortcutsBlocked` checks for any open dialog, so neither tap nor key can flip or grade behind the sheet. A failed dictionary load is forgotten and retried.
- **PWA and CSP hold**: `data/kanji.json` is in the `dist/sw.js` precache; `dist/index.html` has exactly one script tag, an external module; `public/_headers` and `vercel.json` carry the identical CSP; the N5 sample is a lazy `?raw` chunk.
- **README is honest** about what was not re-measured (Lighthouse, grade latency) and carries the v3 rollback warning the spec requires.

### Issues

#### Critical (Must Fix)

None found.

#### Important (Should Fix)

**I1. Comma-separated import mangles what spreadsheets actually export, and Tab import silently strips quotes** — `src/lib/flashImport/split.ts:124-146` (`commaFaces`), `:80-82` (`cutRecords`), `:104-106` (`tabCells`)

Verified by running `splitCards`:

| Input | Separator | Result |
|---|---|---|
| `学生,"học sinh, sinh viên"` | comma | back = `"học sinh, sinh viên"` (quotes kept) |
| `猫,"con ""mèo"""` | comma | back = `"con ""mèo"""` (quotes and doubling kept) |
| `学生,"dòng 1⏎dòng 2"` | comma | two cards: `学生` / `"dòng 1`, and a "Thiếu mặt" row `dòng 2"` |
| `食べる⇥"to eat" (polite)` | Tab | back = `to eat (polite)` (quote characters silently dropped) |

- What's wrong: under comma, only a quoted *first* cell is understood. But a spreadsheet or Anki CSV export quotes whichever cell contains a comma or newline, which is nearly always the meaning. Under Tab, a cell that merely begins with a quoted word is treated as an RFC 4180 cell and loses its quotes with no warning.
- Why it matters: the file picker accepts `.csv`, comma is auto-detected, and the README promises quoted cells work "như tệp Quizlet, Anki hay bảng tính xuất ra". A user importing a Google Sheets CSV gets stray quotes on every card with a comma in the meaning, and broken cards for multi-line meanings. The Tab case alters content silently on Quizlet exports, which do not RFC-quote.
- How to fix:
  - Comma: after the first unquoted comma, if the trimmed remainder is exactly one well-formed quoted cell, unquote it; otherwise keep it verbatim as today. In `cutRecords`, set `cellStart = true` after the first unquoted comma of a record so a quoted back protects newlines.
  - Tab: when non-whitespace text follows the closing quote before the next Tab, treat the whole cell as literal (as `commaFaces` already does for "junk after the closing quote").
  - Add tests for each row of the table, plus CRLF inside quotes.
  - Fold in the ledger's semicolon case (M3) while in this function.

**I2. Japanese on the back face is not marked `lang="ja"` and gets no Japanese font** — `src/features/study/CardFront.tsx:31-35`, `src/features/study/study.css:262`

- What's wrong: the back is rendered as one `<p>` in `--font-ui` (`'Be Vietnam Pro', system-ui, …`, no Japanese family) inside `<html lang="vi">`. The back routinely holds Japanese: the bundled sample is `がくせい · học sinh`, and every migrated phase-1 note has its reading and example sentences there.
- Why it matters: with no `lang` and no Japanese font, Han characters fall to the system's default CJK font, which on Android and iOS under a Vietnamese locale is typically the Chinese one. Kanji such as 直, 海, 骨 then show Chinese glyph shapes in a Japanese-learning app. It also breaks the global constraint "Japanese text gets lang=ja". The same gap exists in the Kho từ back column and the import preview back. I reasoned this from the font stack; I did not check it on a device.
- How to fix: in `FaceText` (back), split the text into runs with the existing `JAPANESE` class from `src/lib/speech.ts` (extended with CJK punctuation) and wrap Japanese runs in `<span lang="ja">` styled with `var(--font-ja)`. Tagging whole lines is not enough, since lines mix Vietnamese and Japanese. Text nodes stay contiguous, so selection and the kanji chip are unaffected.

**I3. The v2→v3 upgrade has never run in a real browser engine** — `src/db/upgrade.test.ts`, `e2e/`

- What's wrong: the upgrade is covered only under fake-indexeddb. No e2e seeds a version-2 database and opens the app in Chromium, and the ledger notes the unit test checks dropped stores only through `d.tables`.
- Why it matters: this is spec anti-goal #1 (losing a phase-1 user's data), it is one-shot, and the README states there is no rollback once v3 is opened. The logic itself reads correct to me, and a failing upgrade aborts cleanly; the residual risk is an engine difference (index drop/create plus store deletion plus full rewrite in one versionchange transaction) that only shows on real IndexedDB.
- How to fix: add one e2e that creates the `kotoba` database at Dexie version 2 through raw `indexedDB` (IDB version 20) with a few phase-1 notes, multi-kind cards and logs, loads the app, and asserts the study card shows, Kho từ lists front/back, and the log count is unchanged. Independently, the owner should export a backup from the live phase-1 site before `main` is pushed (see Recommendations).

#### Minor (Nice to Have)

**M1. `perf/grade-latency.spec.ts` cannot run** — `perf/grade-latency.spec.ts:134,153` (region "Thẻ đang học"), `:117,159` (`.card-front`). The command in `README.md:55` fails; `README.md:403` admits it. Re-target to the `group` "Thẻ: mặt trước" and `.card-text-front`, run once, and replace the phase-1 numbers. Cheap; do it in the fix wave so `main` does not ship a known-broken script.

**M2. Line counting is quadratic** — `src/lib/flashImport/split.ts:173-174`. Measured: 20,000 lines take 1.4 s, 50,000 take 8.4 s, on every recompute of the preview. Keep a running line counter and offset across records. Typical files (under 5,000 lines) are unaffected.

**M3. Quote after a newline under the semicolon card separator** — `split.ts:82`. Verified: `a⇥b;⏎"c;d"⇥e` splits into three broken cards. Treat `\n` like a space when deciding `cellStart`. Fix with I1.

**M4. Legacy `toCard` copies `fsrs` unchecked** — `src/db/legacy.ts:96-100`. A phase-1 card row with a missing or malformed `fsrs` survives the upgrade and then throws in `buildQueue` on every load, which defeats "the database always opens". Phase 1 never wrote such rows and v1 backups are validated, so this needs prior corruption. Replace with `createEmptyCard` when the shape check fails; `backup.ts` already has `isFsrsCard` to share.

**M5. "Dùng bộ mẫu N5" on the import page can overwrite existing backs** — `src/features/import/ImportPage.tsx:133-150`. The study-page button (`importSampleN5`) adds only new rows, but the import-page button runs the general plan. For a phase-1 user whose "Mẫu N5" deck was migrated, all 15 rows plan as "Cập nhật" and importing replaces the migrated backs (Hán Việt, examples, mnemonics) with the short sample back. It is shown in the preview and needs a click, hence Minor. Make the two entry points agree (new-only for the sample), and consider showing the back that an update replaces.

**M6. 匂 shows the Hán Việt reading CÁI**, which belongs to 匄 — `public/data/kanji.json`, `scripts/hanviet-overrides.json`. A wrong reading is worse than none; add an override that clears it. The ledger left this to the owner.

**M7. Browse reshuffles on a live-query emission** — `src/features/browse/BrowsePage.tsx:44`. I checked the trigger: `loadBrowseNotes` observes only the settings row, decks and notes, and nothing on the browse screen writes them, so it needs an edit from another tab. Keep the shuffled id order in state when convenient.

**M8. The upgrade holds every note (images included), card and log in memory and rewrites every note** — `src/db/db.ts:43-58`. Fine at the expected size. A phase-1 user with many data-URL images on a low-memory phone is the case to watch; `toCollection().modify()` would stream instead.

**M9. Leftover "từ" copy** — `src/features/deck/NoteFormPage.tsx:78-79,87,147,152,155` ("Đã thêm từ…", "Không tìm thấy từ này") beside the renamed title "Thêm thẻ".

**M10. `applyImport` reads settings and opens a nested transaction per row** — `src/db/importService.ts:40-44` via `addNote`. Not measured; expect seconds for a 10,000-card import. Read settings once and `bulkAdd`.

### Ledger triage

Task 1
- Comment "flipped or typed state" in useStudySession: leave; cosmetic.
- `showHanviet` passed to StudyPage: resolved in Task 3 (field removed).
- `typedAnswer` option / `LookupEntry` leftovers: `study.ts` is clean; leave the rest, dead types only.

Task 2
- O(n²) line counting (CANDIDATE): fix in the fix wave, as M2; measured 1.4 s at 20k lines. Not a merge blocker on its own.
- Quote after leading newline under semicolon (CANDIDATE): fix with I1, as M3.
- `cutRecords` vs `tabCells` `cellStart` inconsistency: fix as part of I1, same code.
- `detectFaceSep` counts physical lines: leave; it only weakens a default the user can change.
- Unclosed quote swallows the rest: leave; Task 9 added the preview warning (`unclosedQuoteLine`).
- Missing tests (comma multi-line, CRLF in quotes, trailing tab, empty middle cell): add with I1.

Task 3
- ImportPage stale `existing` after deck switch (CANDIDATE): already fixed (`ImportPage.tsx:85-94` tags the read with its deck; rows are empty while it mismatches). Leave.
- Legacy `toCard` unvalidated `fsrs` (CANDIDATE): fix in the fix wave, as M4; cheap. Not a blocker.
- Logs of dropped orphan cards dangle: leave; harmless, and they still count in history as before.
- `exampleLine` with empty `jp` yields "— vi": leave; no text is lost.
- kanjiReadings notes repeat readings on the back: leave; duplication, not loss.
- Upgrade test checks dropped stores via `d.tables`: covered by I3's e2e.
- `main.tsx` wiring of the versionchange handler untested; `STORES_V3` exported for a test: leave.

Task 4
- All carried items (stale font credits, alias block, `.nav-icon` reduced motion, contrast pairs, var() coverage): done in Task 9 per its review. Leave.

Task 5
- Phase never returns to rest after spring-back: fixed in round 1. Leave.
- Exclusive-path swipe flies out then pops back: leave; last-card-only, cosmetic.
- 350 ms guard can drop a quick flick on the next card: leave; needs a button press and a complete swipe within 350 ms, and the card visibly returns.
- Swipe grade waits for the 220 ms fling (U during it undoes the previous grade): leave.
- Live region recreated per card: leave for this merge; a persistent page-level region is a worthwhile follow-up for screen-reader users.
- `touch-action: pan-y` blocks pinch-zoom on the card: leave; the rest of the page zooms.
- Test gaps (touch pointerType, pointercancel, slow drag): leave; iOS needs the manual pass the spec already calls for.
- `selectedAtPress` stale after a release outside: leave; costs one swallowed click.

Task 6
- BrowsePage reshuffle (CANDIDATE): leave, as M7; the trigger is another tab only.
- `aria-label` on the `<p>` counter: leave; the visible "5 / 120" is read anyway.
- Flashcard doc comment wording; e2e hard-codes 15: leave.

Task 7
- 込→vào and the four non-JIS jōyō additions: accepted by ruling. Leave.

Task 8
- Chip test flake hardening (CANDIDATE): leave; the absence checks now use fake timers (`SelectionChip.test.tsx:46-65`), which is deterministic.
- Keyboard Enter on the chip drops focus; focus lost after "Thử lại": leave; focus stays reachable.
- Entries without Hán Việt show no line: leave.
- Coarse detection uses the primary pointer: leave; hybrid devices only.
- 匂 shows CÁI: recommend the one-line override (M6); the owner decides.
- Stale chip up to 600 ms after a press without click: leave.

Task 9
- Icon PNG weight (CANDIDATE): done in Task 10 (7.4 KB / 12.5 KB). Leave.
- SettingsPage vacuous checkbox query (CANDIDATE): fixed; the test now queries `role=switch` (`SettingsPage.test.tsx:166`). Leave.
- Note form title: done; toasts still say "từ" (M9). Leave.
- `unclosedQuoteLine` count heuristic: leave; improve only if I1's rewrite makes `inQuotes` at EOF free to report.
- Phone table header TẬP: done in Task 10, untested. Leave.
- Drop-zone flicker; next-review not a chip; white initial on amber tile (decorative): leave.

Task 10
- README length: leave; owner convention.
- `perf/grade-latency.spec.ts` stale (CANDIDATE): fix in the fix wave, as M1; cheap, and it is the only measurement behind the under-50 ms requirement.

### Declined to judge

- Import of Shift-JIS or UTF-16 files (Excel "Unicode text"): the spec says UTF-8; such files show mojibake with no warning.
- Custom separators cannot express a newline or blank line (single-line `<input>`), so Quizlet's "blank line between cards" pattern for multi-line definitions is not importable without quoting: the spec lists only the three card-separator options.
- Anki plain-text exports: header lines (`#separator:tab`…) appear as "Thiếu mặt" rows, and `<br>`/HTML shows literally: the spec is silent on Anki specifics, and the rows are skipped visibly.
- A Quizlet export with unquoted multi-line definitions yields "Thiếu mặt" rows for the continuation lines: inherent to that format; shown in the preview.
- A new card needs "Đã thuộc" twice (learning steps 1m, 10m) before it leaves the day: FSRS behaviour kept by spec §5.2 and documented in the README.
- Enter does not flip on "Lật thẻ tự do" (Space only): spec §5.3 names Space only.
- Kun readings shown in raw KANJIDIC2 notation (`い.きる`, `-こ.む`): the spec does not define the display format.
- Import has no undo: not in the spec; the preview and the single transaction are the safeguards.
- No progress UI while the upgrade runs, and what the user sees if the upgrade is blocked or fails (the recovery screen cannot export from a v2 database): the spec asks only that the upgrade never throws on a bad row.
- Fields dropped on migration beyond the three named (`kind`, `unlockedAt`, the `kanjiNotes`/`confusionPairs` tables): implied by the one-card model and spec §5.1.
- Notes with a missing or unknown `deckId` after migration are unreachable in the queue: needs pre-existing corruption.
- A v2 backup is not checked for referential integrity (card without note, two cards per note): only hand-edited files.
- Swipe and selection on real iOS/Android: the spec (§7) assigns this to a manual pass; I could not judge it.
- Lighthouse was not re-measured for 1.5: the README labels the numbers as phase 1.
- Intermediate commits a613767..d4d1077 do not typecheck: accepted by ruling in the ledger.

### Recommendations

1. One fix wave: I1 (with M3 and the missing split tests), I2, I3's e2e, then the cheap minors M1, M2, M4, M6. M5 and M9 if time allows; M7, M8, M10 can wait.
2. Before pushing `main` (which deploys): the owner opens the live phase-1 app on each device they use and exports a backup. Phase 1.5 restores v1 backups, so this is the only way back if a device's upgrade misbehaves, given there is no rollback after v3.
3. After deploy, do the manual iOS pass the spec calls for (swipe, long-press selection, docked "Tra Hán tự" chip), and check a kanji-heavy back face on a phone to confirm I2's fix.
4. Follow-up, not for this merge: a persistent page-level live region for card announcements.

### Assessment

**Ready to merge?** With fixes

**Reasoning:** No critical defect. The migration, restore, queue and grading paths read correct and are well tested at the unit level, and the PWA/CSP constraints hold. Three things should be fixed first: comma/quoted import mangles ordinary spreadsheet CSV (verified by execution), Japanese on the back face renders without `lang="ja"` or a Japanese font, and the irreversible v2→v3 upgrade has only ever run under fake-indexeddb. All three are small, contained changes.
