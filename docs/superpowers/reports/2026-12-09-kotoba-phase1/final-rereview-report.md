# Final re-review of the fix wave: Kotoba phase 1 (0261b0c..ca9eebb)

Reviewer: re-review, read-only. Date: 2026-12-10. No subagents were used.

How it was done: the diff file was read in passes (data layer, study session, UI, import/kana, tests), and the changed files were read in full at HEAD where the logic matters (`useStudySession.ts`, `db/study.ts`, `db/db.ts`, `db/backup.ts`, `db/settings.ts`, `db/progress.ts`, `hooks/useLiveQuery.ts`, `hooks/sessionDueCount.ts`, `StudyPage.tsx`, `toast-store.ts`, `Toast.tsx`, `kana/normalize.ts`, `srs/day.ts`, `srs/queue.ts`). No test, lint, build or e2e run was repeated; the implementer's numbers (546 unit tests, 5 e2e specs, 147.3 KB, the 4 ms perf median) are unverified claims. Each claimed test does exist in the diff. The working tree was not touched apart from this report.

### Finding Verdicts

- **I1: ADDRESSED.** The next card is shown synchronously from the in-memory queue before the write (`src/features/study/useStudySession.ts:270-279`), with a serial write chain (`:132-136`) and one reconcile rebuild per grade (`:289-292`). The queue no longer reads note values: it reads keys from the new index and `bulkGet`s only the head notes (`src/db/study.ts:45-50, 75-77`; `src/db/db.ts:36-39`). The badge does not build a second queue while Học is open (`src/hooks/useLiveQuery.ts:79-84`, `src/hooks/sessionDueCount.ts`). The streak history query does not re-run on a grade today (`src/db/progress.ts:9-20`, `StudyPage.tsx:42-54`). The perf script sits outside CI (`perf/grade-latency.spec.ts`, `vitest.config.ts:15`), and README records the numbers and the remaining gap (`README.md:386-390`). The under-50 ms figure itself was not re-measured.
- **I2: ADDRESSED.** `src/lib/kana/normalize.ts:14` applies NFKC and `convertLongVowelMark: false` on both sides; `:29-36` also compares the ー-expanded form so `kouhii` still matches. Tests for コーヒー, ラーメン, テーブル, スーパー, full-width romaji and half-width katakana are in `normalize.test.ts`.
- **I3: ADDRESSED.** `countDueSafe` never rejects (`src/hooks/useLiveQuery.ts:64-72`, used at `:83`). The root boundary now renders `RecoveryScreen` with backup, restore and wipe (`src/main.tsx:17`, `src/features/backup/RecoveryScreen.tsx`). `validateBackup` checks every row's shape (`src/db/backup.ts:47-84, 130-134`), `restoreBackup` validates again before any write (`:157`), and settings are sanitised on restore and on every read (`src/db/backup.ts:144-150`, `src/db/settings.ts:77-90`). The tautological test is replaced by 13 corruption cases (`src/db/backup.test.ts`).
- **I4: ADDRESSED.** The answer field is focused on mount in type mode (`src/features/study/StudyCard.tsx:41-44`), and letter shortcuts are ignored in type mode before the flip (`src/features/study/StudyPage.tsx:89-91`). Covered by a unit test in `StudyPage.test.tsx` and by `e2e/type-mode.spec.ts`.
- **I5: ADDRESSED.** Error rows show `item.source` with `lang="ja"` (`src/features/import/PreviewTable.tsx:127-134`), including JSON invalid-record rows (test in `ImportPage.test.tsx`). ASCII letters are accepted next to kana or kanji (`src/lib/import/parseFreeText.ts:124-125`). The word prefill, which the review marked "ideally", was skipped with a reason recorded in README; that does not leave the finding open.
- **I6: ADDRESSED.** Pause and resume are in `src/ui/toast-store.ts:72-84`, action toasts live 15 s (`:60`), hover and focus-within pause in `src/ui/Toast.tsx:14-31`, and the bulk-delete toast focuses Hoàn tác (`src/features/deck/BulkBar.tsx:71`, `Toast.tsx:14-16`). Tests are in `Toast.test.tsx` and `NoteTable.test.tsx`.
- **M2: ADDRESSED.** `reminderAt` compares within the study day (`src/lib/srs/day.ts:29-37`), and is used by `src/pwa/notify.ts:34` and `src/features/study/StudyBanners.tsx:51`. The banner re-checks on a minute tick through `useNow()` (`StudyBanners.tsx:47`).
- **M3: ADDRESSED.** `src/lib/import/normalizeJson.ts:38` uses `Object.hasOwn`.
- **M4: ADDRESSED.** `block-no-readings` is an error code (`src/lib/import/types.ts:154-155, 168`).
- **M5: ADDRESSED.** The guard test is at `src/db/backup.test.ts:186`; `TABLE_NAMES` is exported from `src/db/backup.ts`.
- **M8: ADDRESSED.** `bin/vercel` is deleted (`bin/` holds only `e2e` and `n`), and its README mention is removed.
- **README manual check: ADDRESSED.** `README.md:217`, item 9.
- **Type-mode e2e: ADDRESSED.** `e2e/type-mode.spec.ts`.

### New Breakage in the Fix Diff

No Critical or Important item.

Flagged area (a), `useStudySession.ts`. I traced each listed race and found none broken:
- Double grade: the turn guard still drops a second press, because `show` moves `currentTurn` synchronously (`:141-142, 256`).
- A stale rebuild cannot overwrite newer state: every grade, undo and load bumps `loadSeq`, and it is checked after the awaits (`:180`).
- Undo while a write is pending queues behind that write and undoes it (`:233`).
- Deck or direction change, and day rollover, go through a rebuild that waits for pending writes (`:170`).
- Unmount: pending writes still complete, and the late state update is harmless.
- A failed background write shows the toast and reloads the DB queue (`:283-287`); the test "a grade that cannot be written" covers it.

Flagged area (b), the schema bump. It is index-only, the v1 stores are kept as version 1, an upgrade test exists (`src/db/db.test.ts`), and restore and wipe clear `d.tables`, so they are unaffected. `SCHEMA_VERSION` (backup format) is correctly separate from `DB_VERSION`.

Flagged area (c): only HEAD was considered. The liveQuery rule is respected in the new queries (`countDueSafe`, `loadGoalDaysBefore`, `countReviewsSince`, `bannerState`).

Minor items:

- **Minor.** `src/hooks/useLiveQuery.ts:83`: while Học is open the live query resolves to `0`, and `useLiveQuery` keeps its last result across a deps change. On leaving Học the badge therefore shows 0 until `countDueSafe` resolves (about the rebuild time, so up to roughly 0.5 s at 10,000 words on desktop). Returning `lastDueCount`, or having the session write it, would avoid the flash.
- **Minor.** `src/features/study/useStudySession.ts:297-303` with `:283-286`: if an optimistic grade's write fails and the learner pressed Hoàn tác before the failure surfaced, the queued undo pops the previous grade's entry, not the failed one. The failure toast is shown, but an earlier grading is reverted. This needs a write failure plus an undo within the write time.
- **Minor.** `src/features/study/useStudySession.ts:124`: the write chain is per hook instance. A remount of Học while a write of the previous instance is still queued does not wait for it, so the new instance could show a card whose grade has not landed yet. The window is a few milliseconds and needs a navigation away and back within it. A module-level chain would close it.
- **Minor.** `src/features/study/useStudySession.ts:184-194`: when the reconcile rebuild no longer contains the card on screen (for example the review limit was used up by learning-step answers, deferred M1), the card is replaced while the learner is looking at it, and flipped or typed state is lost.
- **Minor.** `src/db/study.ts:48-49`: a note without a numeric `createdAt` is not in the `[deckId+createdAt]` index, so its cards silently leave the queue. Every write path sets `createdAt`, and `validateBackup` now requires it, so this can only come from data restored under the old shallow validation.

### Out-of-Scope Observations

- `src/db/settings.ts:56` accepts `\d{2}:\d{2}` (so `99:99` passes) while `src/lib/srs/day.ts:30` accepts `\d{1,2}:\d{2}`. Harmless, since the settings UI only saves times matching its own stricter regex.
- An older tab still open on IndexedDB version 1 is closed by Dexie's `versionchange` when a new tab upgrades to version 2. The implementer flagged this as untested on a device; it is inherent in any version bump.
- The background rebuild still reads every card on each grade. README records this as the remaining gap, and nothing was measured on a phone.

### Verdict

**Fix round:** All findings addressed, no new Critical/Important breakage.
