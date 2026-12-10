# Final fix wave report: Kotoba phase 1 (0261b0c..ca9eebb)

Date: 2026-12-10. Implementer: one fix wave after the final whole-branch review. Branch phase1. Nothing was pushed or deployed, and main was not touched. No subagents were used.

## Status: DONE_WITH_CONCERNS (concerns are listed at the end)

## Commits (oldest first)

| Commit | Item | Subject |
|---|---|---|
| 52ee10a | I2 | fix(kana): keep ー on both sides and NFKC typed answers before comparing |
| ec7bec0 | M3, M4 | fix(import): own-key alias lookup and empty readings block as an error |
| 1d74656 | I5 | fix(import): show the source text of error rows; accept Tシャツ-style words |
| 6967429 | I4 | fix(study): focus the answer field on load in type mode; letters never fire shortcuts there |
| f1a3950 | I3, M5 | fix(data): a failed due count or a damaged backup can no longer lock the app |
| 7c571b4 | I6 | fix(toast): pause on hover and focus, longer action toasts, focus Hoàn tác after bulk delete |
| 908a9b9 | M2 | fix(reminder): compare the reminder time within the study day; re-check every minute |
| 8592d35 | M8, README | chore: drop the unused bin/vercel; add iPhone backup/.ics to the manual checks |
| 7cc02ca | I1 | perf(queue): build the queue from a note index; fetch only the head notes |
| edce5b3 | M2 follow-up | fix(reminder): take the banner's time from a minute-refreshed state |
| ab91773 | I1 | perf(study): show the next card at once; one queue build per grade |
| ca9eebb | I1 | test(perf): grading latency script at 10,000 words, outside CI; README decisions |

Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Final verification (at ca9eebb)

- `bin/n npm run lint`: clean. `bin/n npm run typecheck`: clean.
- `bin/n npm test`: **546 passed, 5 todo, 62 files**. Before this wave there were 493. Two more full runs were also green.
- `bin/n npm run build`: ok. `bin/n npm run size`: **147.3 KB gzip** first-load JS (budget is under 1024 KB).
- `bin/e2e`: **5 passed** (the 4 existing specs plus the new `type-mode.spec.ts`). `bin/e2e --repeat-each=3`: 15 of 15 passed.
- Perf script (`bin/e2e --config playwright.perf.config.ts`): passed, with a median of 4 ms. Numbers are below.

## I1: grading latency

**Measured.** The script is `perf/grade-latency.spec.ts`, run with Playwright Chromium headless against the built `dist/` (vite preview, desktop Docker). The store holds the N5 sample, 10,000 words imported through the JSON import UI, and 20,000 SRS logs from earlier days, seeded straight into IndexedDB. The script makes 8 grades and times each one in the page, from the capture-phase keydown to the new `.card-front` node in the DOM. It also times a flip sent right after each grade, and collects long tasks through a PerformanceObserver.

| Build | Grade to next card, median (max) | No old logs | Long tasks over 8 grades |
|---|---|---|---|
| Before (0261b0c, the same script run on a worktree build) | **1,823 ms** (1,882) | 1,332 ms (the reviewer measured about 1,400) | 8 tasks, 531 ms total (66 ms per grade, longest 74 ms) |
| After (ca9eebb) | **4 ms** (5) | 2 ms | none |

After the fix, a flip sent right after a grade (while the write and the rebuild still run) took a median of 5 ms, max 12 ms.

A raw IndexedDB probe at 10,000 words explains the cost. `cards.getAll` on 20k cards took about 450 ms. `notes.getAll` took about 220 ms. A key cursor on the notes index took about 53 ms. Any design that rebuilds the queue before showing the next card cannot meet 50 ms. So I did all of the controller's steps and then the optimistic step, which he allowed only if the result was still far off.

What changed:

1. **Light note projection.** Files: `src/db/db.ts`, `src/db/study.ts`, `src/lib/srs/queue.ts`.
   - IndexedDB version 2 adds the index `[deckId+createdAt]` on notes. It is index-only, so no data migration is needed. `SCHEMA_VERSION` stays 1, because the backup format did not change. `DB_VERSION` is 2.
   - `loadQueue` reads the deck and age of every note from that index with `keys()` and `primaryKeys()`, so note values (images, examples) are never read for the queue.
   - It `bulkGet`s only the notes of the first `HEAD_NOTES` = 20 queue cards.
   - `buildQueue` now takes `NoteRef` (id, deckId, createdAt). It also returns `newIds`, so the session can recount.
   - A non-numeric `extraNew` counter is treated as 0.
2. **One queue build per grade.** File: `src/features/study/useStudySession.ts`.
   - The next card is shown at once from the in-memory queue (`rest`). Cards of the graded note are dropped unless they are learning, which is the same rule `grade` uses to bury them. Counts are recomputed from that queue.
   - The write runs on a serial write chain. One reconcile rebuild follows it, and keeps the shown card (and its flipped and typed state) when that card is still in the queue with the same `reps`.
   - Rebuilds that started before a newer grade are discarded through `loadSeq`. Every load first waits for pending writes.
   - Undo, and a grade at the end of the known queue (no next card, or its note not loaded), use the old `exclusive` path: write, then a full reload.
   - A failed write shows the toast, waits for the chain to drain, and reloads.
   - The turn guard is unchanged, and all existing double-grade and double-undo tests pass unmodified.
3. **Badge.**
   - New file `src/hooks/sessionDueCount.ts`. The session publishes its total, and `useDueCount` uses it while Học is open. In that state the badge's live query returns without reading any table, so it never re-runs on a grade.
   - On other pages it still uses `countDueSafe` (see I3).
4. **Streak.**
   - New file `src/db/progress.ts`. `loadGoalDaysBefore(from)` reads only logs with `reviewedAt < dayStart`, and Dexie's range tracking does not re-run it when a log is added today. `countReviewsSince(from)` gives today's count.
   - `lib/stats` gains `goalDays` and `currentStreak`. `computeStreak` keeps the same results.
   - In `StudyPage`, `useProgress` takes the day start from the new `useNow()` (state refreshed every minute), so the 4:00 rollover still moves it.

**Tests added.**
- `useStudySession.test.tsx`: the next card is shown before the write; the rebuild keeps the flipped card; a sibling card is never shown next; a failed write shows the message and grading continues; the badge count is published and cleared on unmount.
- `src/db/progress.test.ts`: a live-query run counter proves that the history query does not re-run for a log added today, but does re-run for a past one.
- `src/db/study.test.ts`: only the head notes are returned, with order by age taken from the index.
- `src/db/db.test.ts`: a v1 database is upgraded in place.

**Timing in CI.** No timing assertion is in CI. The perf script lives outside `e2e/`, in `perf/` with its own `playwright.perf.config.ts`. Vitest excludes `perf/**`, and the CI command `npx playwright test` uses the default config, which only runs `e2e/`. The script fails only above a generous 150 ms median, which can be changed with `PERF_CEILING_MS`; `PERF_WORDS` and `PERF_LOGS` are also tunable. Its usage is in the README run section.

**Remaining gap, also recorded in README.**
- The background rebuild still reads every card. That is about 0.5 s at 20k cards on desktop, and much slower on phones. It produced no long tasks in the measurement, but it costs battery.
- Undo, deck or direction changes, and grading past the 20 known head notes before a rebuild lands still wait for a rebuild.
- Nothing was measured on a real phone.

## I2: kana normalisation

- File: `src/lib/kana/normalize.ts`. `normalizeKanaAnswer` now applies `normalize('NFKC')` and then `toHiragana(…, { convertLongVowelMark: false })`, on both sides.
- `matchesReading` also compares a variant with ー expanded to its vowel (`toHiragana(toKatakana(x))`). Without it, `kouhii` and `raamen` would no longer match コーヒー and ラーメン, which they did before this fix.
- Tests in `normalize.test.ts`:
  - コーヒー, ラーメン, テーブル and スーパー each typed as romaji with `-`, as hiragana with ー, and as katakana.
  - Doubled-vowel romaji (`kouhii`, `raamen`).
  - Negative cases (`ko-ha-`, `kohi`).
  - Full-width romaji, and half-width katakana (`ｺｰﾋｰ`, `ﾍﾞﾝｷｮｳ`).
  - Normaliser outputs.

## I3: an error can no longer lock the app

- **Badge.** `countDueSafe` (in `src/hooks/useLiveQuery.ts`) never rejects. On failure it keeps the last value and logs `console.warn`. Test in `App.test.tsx`: with a card that has no `fsrs` in the DB, the navigation stays and no error screen appears.
- **Root fallback.**
  - `ErrorBoundary` takes a `fallback` prop.
  - New `src/features/backup/RecoveryScreen.tsx`, used by `main.tsx`. It offers Tải lại, Mở Cài đặt (sets `#/settings`, then reloads), Tải file sao lưu, Khôi phục từ file (validate, confirm, restore, restart), and Xóa toàn bộ dữ liệu after the user types XÓA. Nothing in it depends on the router.
  - Tests: `RecoveryScreen.test.tsx` (4) and `ErrorBoundary.test.tsx` (fallback).
- **validateBackup** (`src/db/backup.ts`) now checks every row with a per-table `ROW_CHECKS`:
  - Cards: `id`, `noteId`, `kind` from the known set, the `fsrs` numeric fields, `state` in 0..3, `suspended` boolean, and optional numbers.
  - Notes: `id`, `deckId`, `word`, `reading` and `meaning` as strings; `tags` as `string[]`; `examples` as an array of `{jp}` objects; `createdAt` and `updatedAt` as numbers; plus optional strings, `jlpt` and `pitch`.
  - Logs: `id`, `cardId` and `deckId`; rating 1..4; `reviewedAt` and `durationMs` as numbers; `mode` is srs or practice; `fsrsLog.state` is valid.
  - Decks, kanjiNotes, confusionPairs and meta are checked too.
  - The message is `File sao lưu thiếu dữ liệu: <table> (mục N)`. Existing tests and the UI match on the prefix.
  - `restoreBackup` calls `validateBackup` again before any write.
- **Settings sanitising.**
  - `sanitizeSettings` in `src/db/settings.ts` checks each field. `withDefaults` uses it on every read.
  - `sanitizeMeta` is applied on restore. It sanitises the settings row and drops a non-numeric `extraNew:*`.
- **Tests in `backup.test.ts`.**
  - The tautological "never touches the DB" test was replaced by 13 parametrised corruptions. Each must be rejected by both `validateBackup` and `restoreBackup`, the DB must be unchanged, and `loadQueue` must still work afterwards.
  - A test that a seeded full export validates.
  - A test that restore keeps only well-formed settings fields and drops a bad `extraNew`.
- **liveQuery rule.** Respected: `countDueSafe` chains `.then` after the Dexie reads. The new progress queries are single Dexie chains.

## I4: type mode focus and shortcuts

- `StudyCard.tsx`: in type mode the answer input is focused whenever a card mounts. Flip mode still moves focus only after the learner has acted.
- `StudyPage.tsx`: in type mode, while a card is shown and not yet flipped, single-letter shortcuts (U, E, P) are ignored even if the input has lost focus.
- Test in `StudyPage.test.tsx`: type mode, first card, undo stack depth 1. The input has focus on load, typing `ue` lands in it, and after a blur, `u` and `e` on the body do nothing (undo depth stays 1, the log count stays 1, no navigation). I confirmed this test fails without the fix.
- New e2e test `e2e/type-mode.spec.ts`. It switches to Gõ đáp án with Việt → Nhật and reloads the page. It checks that the input is focused, then types romaji (gakusei, sensei, gakkou, which contain u and e) without clicking. On each card: Enter shows Đúng, Enter shows the back with Nhớ suggested and focused, and Enter grades. The Mới count and badge go down, and the URL never reaches `/notes`.

## I5: import preview

- `PreviewTable.tsx`: error rows show "Nội dung gốc: <source>" (`lang="ja"`, `pre-wrap`) in the status cell. This includes JSON `invalid-record` rows. The CSS is in `import.css`.
- `parseFreeText.ts`: ASCII Latin letters are accepted in a word that also contains kana or kanji (Tシャツ, Ｊリーグ becomes Jリーグ). Vietnamese letters inside a word still make the line unparseable.
- Prefilling the word was **not done**, on purpose. Once Latin is accepted, the only lines that stay unparseable have a first token with no Japanese, so a prefill would put non-Japanese text into the word cell. This is recorded in README.
- Tests:
  - ImportPage: an unparseable line shows its source with `lang=ja`, and the Tシャツ row is parsed. A JSON non-object entry shows its source.
  - `parseFreeText`: Tシャツ and Jリーグ are accepted. A word with Vietnamese letters stays unparseable; this replaces the old test that rejected `abc猫`.

## I6: toasts

- `toast-store.ts`:
  - Each toast has a countdown with `pause` and `resume`. A resume continues with the time that was left, but at least 3 s.
  - Toasts with an action default to 15 s (others stay at 8 s).
  - New `focusAction` option.
- `Toast.tsx`: the toast pauses while hovered (mouseenter/mouseleave) or while focus is inside it (focus/blur, with relatedTarget checked so moving between its own buttons keeps it paused). With `focusAction`, the action button is focused on mount.
- `BulkBar.tsx`: the bulk-delete toast uses `focusAction: true`.
- Tests:
  - `Toast.test.tsx`: hover pause and resume, focus pause and resume (including moving between the toast's buttons), the 15 s action life, and `focusAction`.
  - `NoteTable.test.tsx`: after a bulk delete, Hoàn tác has focus and Enter undoes.

## M2: reminder time in the study day

- `reminderAt(now, dayStartsAt, "HH:MM")` in `src/lib/srs/day.ts` returns the reminder time on the calendar day the study day started. A time earlier than `dayStartsAt` belongs to the following night.
- It is used by `pwa/notify.ts` (`mayNotifyNow`) and by `StudyBanners`.
- `StudyBanners` now gets its time from `useNow()`, refreshed every minute, so the banner appears while the app sits idle. Its live query no longer depends on the time.
- Tests: `day.test.ts` (4 cases); `notify.test.ts` (01:30 after midnight counts as past, and a new study day at 04:30 does not); `StudyPage.test.tsx` (with fake Date and interval, the banner appears from the tick alone at 23:59 and stays after midnight).
- One existing test set `reminderTime: '00:00'`. With the new rule, 00:00 means the night at the end of the study day, so I changed the test to `'04:00'` and added a comment.
- 908a9b9 called `Date.now()` during render, which the lint purity rule rejects. edce5b3 fixes it with `useNow()`. Lint was red between those two commits.

## M3, M4, M5, M8 and README

- **M3.** `canonicalField` uses `Object.hasOwn`. Test: `constructor`, `toString`, `__proto__`, `hasOwnProperty` and `valueOf` all resolve to undefined.
- **M4.** A readings block with zero readings now gets the new error code `block-no-readings`. `missing-reading` now applies only to the word kind, so blocks do not get both messages. Test in `types.test.ts`.
- **M5.** `TABLE_NAMES` is exported from `backup.ts` (it now comes from `ROW_CHECKS`). A test checks that it equals the names of `d.tables`.
- **M8.** `bin/vercel` was deleted, together with its mention in README's code-structure block. No other doc mentioned it. The Vercel hosting section stays, since it describes deploying from GitHub.
- **README.**
  - The manual checklist gains item 9: backup download and restore, and the .ics download, inside the installed iPhone app.
  - Updated decision lines for the badge, the session and the reminder.
  - New section "Bản sửa sau rà soát cuối (2026-12-10)" with the I1 numbers, the method, the remaining gap and the CI choice, plus every other decision of this wave.
  - The perf command is added to the run section, and the type-mode e2e is added to §11 row 11c.

## Not done

- M1, M6, M7, M9 and M10 were deferred, as instructed.
- The I5 word prefill was skipped; the reason is under I5.
- The I1 numbers come only from desktop headless Chromium. Nothing was measured on a phone.

## Concerns

1. **IndexedDB version bump (1 to 2).** It is index-only, and a unit test covers the in-place upgrade from v1. Still, an open older tab could block the upgrade until it closes. Dexie handles that with a `versionchange`, but it has not been tried on a device.
2. **The optimistic display adds state-machine complexity** to `useStudySession`: a write chain, a reconcile mode and the `loadSeq` rules. It is covered by unit and e2e tests, but a second reviewer's read of `useStudySession.ts` would be worthwhile.
3. **The background rebuild still reads all cards on every grade.** This is fine on desktop at 10k words, but unmeasured on phones. It is recorded in README as the remaining gap.
4. **Lint was red between 908a9b9 and edce5b3** (see M2). It is fixed in edce5b3. I did not rewrite history.
