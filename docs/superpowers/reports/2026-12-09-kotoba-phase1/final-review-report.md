# Final whole-branch review — Kotoba phase 1 (25175b2..0261b0c)

Reviewer: final code review, read-only. Date: 2026-12-10.

## How this review was done

- Reviewed in passes. The range is 210 files, all insertions (base is the empty scaffold), so I read the files at HEAD directly instead of the 1.2 MB diff: pass 1 spec + README "Quyết định"; pass 2 `src/db/**`; pass 3 `src/lib/**` (srs, import, export, kana, stats, ics, image, decks); pass 4 study feature, hooks, layout, app shell; pass 5 import wizard, backup/restore, settings, deck pages, note form; pass 6 PWA, hosting headers, CI, e2e; pass 7 ledger triage.
- Read in full: every non-test file in `src/db`, `src/lib`, `src/hooks`, `src/pwa`, `src/features/study`, `src/features/import` (except `StepTarget.tsx`), `src/features/settings`, `src/features/backup`, `src/features/layout/AppLayout.tsx`, `DecksPage.tsx`, `NoteTable.tsx`, `BulkBar.tsx`, `deckActions.ts`, `NoteFormPage.tsx` lines 1-420, `ui/Dialog.tsx`, `ui/Toast.tsx`, `ui/toast-store.ts`, `ui/ErrorBoundary.tsx`, all four e2e specs, `index.html`, `vite.config.ts`, `vercel.json`, `public/_headers`, `ci.yml`, `bin/*`.
- Not read (not judged): `DeckDialogs.tsx`, `DeckMenu.tsx`, `DeckTree.tsx`, `NoteFilters.tsx`, `StepTarget.tsx`, `StatsPage.tsx`, `AboutPage.tsx`, `NavBar.tsx`, `ui/Chart.tsx`, `CharGrid`, `Banner`, `Button`, CSS files (only grepped for safe-area and toast rules), and the unit test files (only grepped). Findings below cite only code I read.
- Two things were measured rather than argued, without touching the checkout (repo mounted read-only into the existing Docker images, scripts in the scratchpad):
  1. wanakana behaviour of `normalizeKanaAnswer` (`bin/n node`, script on stdin).
  2. The built `dist/` (built 21:14, same minute as HEAD) driven by Playwright Chromium: edit page of an existing note, a 10,000-word JSON import, and grade-to-next-card latency at 500 / 2,000 / 10,000 words.

## Strengths

- Clean layering that the plan asked for and the code keeps: pure `src/lib/**` (queue, limits, stats, parsers, plan, export, ics) with only `import type` from `db/types`; `src/db/**` owns transactions; UI goes through `getDb()`. The queue (`lib/srs/queue.ts`, `queueLimits.ts`) is a pure function of its inputs and easy to test.
- Data safety is taken seriously where it matters most: `applyImportPlan`, `restoreBackup`, `wipeAll`, `deleteDeck`, `mergeDecks`, `grade` and `undo` are each one transaction; `validateBackup` runs before any write; restore failure leaves old data; `undo` re-pushes its entry on failure; deck delete/merge unselects the deck in the same transaction.
- Import planning is one pure plan that drives both the preview and the write, so what the user sees is what gets written. Duplicate policies, deck-path creation and readings blocks are handled consistently between parser, plan, service, export and the note form (`normalizeReadingField` shared).
- The Dexie liveQuery tracking rule is respected in every live query I read (`countDue`, `loadProgress`, `bannerState`, `loadDecks`, `loadNotesAndCards`, `loadStats`, `studyableDecks`, `IosInstallHint`, `BackupSection`): reads start before the first native await or are chained with Dexie `.then`. I also confirmed in real Chromium that `NoteFormPage`'s `getNoteDetail` (a transaction with sequential awaits inside a live query, not covered by e2e) loads the edit form correctly.
- Session robustness: the turn counter in `useStudySession` genuinely prevents double grading and double undo; grading failure still reloads the card.
- No unsafe HTML sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`) and no `alert/confirm/prompt` anywhere in `src`. CSP is strict (`script-src 'self'`, no inline script, SW registered from a module), identical in `vercel.json` and `public/_headers`, and pinned by a test. Imported JSON cannot inject an image URL (the import format has no `image` field) and a restored remote image URL is blocked by `img-src 'self' data: blob:`.
- PWA: `registerType: 'prompt'` with a sticky "Có bản mới" toast and no auto-reload mid-session; update check on foreground; sample files precached; offline e2e actually reloads offline and grades.
- README is honest: §11 criteria table marks keyboard use as partial and lists the manual checks still owed, and "Quyết định" records every deviation I went looking for.
- Measured good news: 10,000-word JSON import parses in about 1 s, plans in under 100 ms and writes in 4.3 s in one transaction; the virtualised word table shows 10,000 rows in about 350 ms.

## Issues

### Critical

None.

### Important

**I1. Grading latency grows with the whole database and misses spec §9 ("chấm điểm phản hồi dưới 50 ms. Kho 10.000 từ vẫn mượt") by a wide margin**

- Where: `src/features/study/useStudySession.ts:85-121, 143-162`; `src/db/study.ts:31-63`; `src/hooks/useLiveQuery.ts:34-49`; `src/features/study/StudyPage.tsx:37-48`; `src/features/study/StudyBanners.tsx:26-46`.
- What: every grade awaits the write and then a full `loadQueue`, which reads every card and every note (`d.cards.toArray()`, `d.notes.toArray()`, including each note's image data URL) and rebuilds the queue. The same grade also retriggers the nav badge's `countDue` (a second full `loadQueue`), `loadProgress` (every SRS log ever written, to recompute the streak) and `bannerState`. The next card is not shown until the session's reload finishes.
- Measured on desktop headless Chromium against the built app, key press to next card in the DOM: about 90 ms at 515 words, about 300 ms at 2,015 words, about 1,400 ms at 10,015 words (5 grades each, stable). Phones will be several times slower, and the log table only grows.
- Why it matters: this is the single most repeated interaction of the app and an explicit spec number. A learner adding 10 words a day feels it within months; a learner who imports a big list feels it on day one. No test or README entry covers it, so it would ship unnoticed.
- How to fix (in order of payoff): (1) show the next card from the in-memory queue immediately and persist in the background, doing the full rebuild only on undo, day rollover, deck/direction change and the minute tick; (2) stop loading notes for the queue: `buildQueue` only needs `id`, `deckId`, `createdAt`, so read cards plus a light note projection and `bulkGet` the notes of the head cards; (3) derive the badge from the session's counts while Học is mounted, or debounce `countDue`; (4) compute the streak from an indexed range or cache per day instead of reading all logs on each grade. Add a Playwright timing check at 10,000 words so it cannot regress. If the fix is deferred, it must be a recorded decision in README with the measured numbers, not silence.

**I2. Type mode marks correct answers wrong for every katakana word with a long vowel (ー)**

- Where: `src/lib/kana/normalize.ts:7-9` (`normalizeKanaAnswer`), used by `matchesReading` and `isTypedAnswerCorrect` (`useStudySession.ts:56-65`).
- What: `toHiragana` with default options converts the long-vowel mark only when the source is katakana. The stored reading of a katakana word is the word itself, so the target normalises to `こうひい` while the learner's romaji `ko-hi-` or hiragana `こーひー` normalises to `こーひー`. Verified by running the function: `ra-men`/`らーめん` vs `ラーメン`, `ko-hi-`/`こーひー` vs `コーヒー`, `te-buru` vs `テーブル`, `su-pa-` vs `スーパー` all return false; only typing katakana or doubled vowels (`raamen`) matches.
- Why it matters: the bundled N5 sample contains コーヒー, so the first-run experience hits it. The UI then pre-highlights "Quên" and puts focus on it, and Enter grades with the suggestion, so a correct answer is recorded as a lapse unless the learner notices. Spec §5 requires romaji and katakana to compare equal after normalisation; criterion 6 passes only because its examples have no ー.
- How to fix: `toHiragana(text, { convertLongVowelMark: false })` on both sides (or normalise ー consistently), and apply `normalize('NFKC')` first so full-width romaji and half-width katakana also match (both verified failing today; this is ledger line 46). Add tests for コーヒー / ラーメン with romaji, hiragana and katakana input.

**I3. A failing due-count query replaces the entire app with the error screen, and a damaged backup can make that permanent**

- Where: `src/features/layout/AppLayout.tsx:19` + `src/hooks/useLiveQuery.ts:46-49` (error rethrown during render, above the per-route boundary, caught only by the root boundary in `src/main.tsx:16`); `src/db/backup.ts:57-87` (`validateBackup` checks only that each row has its key).
- What: `useDueCount` runs in the layout, every minute and on every DB change. Any rejection (a transient IndexedDB failure, which iOS Safari is known to produce after the app has been in the background, or data that `buildQueue` cannot handle) unmounts the whole UI including navigation. Separately, `validateBackup` accepts a card without `fsrs`, a note without `tags`/`examples`, or a `settings` row whose `enabledKinds`/`selectedDeckIds` are not arrays; after restoring such a file `loadQueue` throws on every load, so the root error screen comes back after every "Tải lại" and Settings (restore again, wipe) can no longer be reached. Recovery needs browser dev tools or deleting the installed app.
- Why it matters: restore is the app's only disaster-recovery path and it accepts a file from disk; "invalid file changes nothing" is the documented promise. The transient case loses whatever the user was typing in a form.
- How to fix: catch inside `countDue` (return 0 or keep the last value) so the badge can never take the app down, or give `NavBar` its own boundary; make the root fallback offer a way to Settings. Extend `validateBackup` to check the fields the app dereferences: `card.fsrs` numeric fields and `state` in 0..3, `card.noteId`/`kind`, `note.deckId`/`word`/`reading`/`meaning` strings and `tags`/`examples` arrays, `log.cardId`/`reviewedAt`/`mode`, and sanitise the `settings` meta row through a validator instead of trusting it. Add a test that a structurally wrong row is rejected before any write (ledger line 141 notes the current test is tautological).

**I4. In type mode the answer field is not focused on the first card, so typing an answer fires the U / E shortcuts**

- Where: `src/features/study/StudyCard.tsx:39-43` (`focusOnShow` is false until the learner has graded once); `src/features/study/StudyPage.tsx:80-105`.
- What: opening Học in "Gõ đáp án" mode and starting to type sends keys to the document handler. `e` navigates away to the note form; `u` calls undo, and because the undo stack is module-level and survives navigation (`src/db/study.ts:21`), it silently reverts the previous grading from an earlier visit, with no redo.
- Why it matters: romaji answers contain `u` and `e` constantly (`ue`, `uchi`, `eki`). Silent loss of a recorded review is the worst outcome a keyboard shortcut should have.
- How to fix: in type mode focus the input when the card mounts regardless of `acted` (the "no focus on page load" rule exists for screen readers in flip mode), or ignore letter shortcuts in type mode until the card is flipped. Add a test: type mode, first card, press `u` with a non-empty undo stack, nothing is undone.

**I5. Unparseable free-text lines appear as blank rows in the preview, so the user cannot see what to fix**

- Where: `src/features/import/PreviewTable.tsx:107-184` (no use of `item.source`); `src/lib/import/parseFreeText.ts:120-127`.
- What: an unparseable line becomes an item with empty word, reading and meaning; the row shows "Dòng N · Lỗi" and empty cells. The original text exists in `item.source` but is never displayed. The parser also rejects any word containing a Latin letter (`/\p{Script=Latin}/u.test(word)`), so real vocabulary such as `Tシャツ,ティーシャツ áo phông` always lands here.
- Why it matters: free text is the format the spec calls the user's main one, and spec §4 rule 9 says such lines are marked "để người dùng sửa tay". Retyping from memory after counting lines in the source is not that.
- How to fix: show `item.source` in error rows (for example under the status cell, `lang="ja"`), and ideally prefill the word cell with the first token. Consider accepting Latin letters in a word when it also contains kana or kanji. Same display for `invalid-record` JSON rows (ledger line 206).

**I6. "Hoàn tác" after a bulk delete is not reachable by keyboard and its timer cannot be paused**

- Where: `src/ui/toast-store.ts:13, 38-40`; `src/ui/Toast.tsx`; `src/features/deck/BulkBar.tsx:47-76`.
- What: the delete toast lives 8 s with no pause on hover or focus. After the confirm dialog closes, its opener (the bulk bar's Xóa button) unmounts with the cleared selection, focus falls to `<body>`, and the toast region is the last thing in the tab order, behind the navigation and the whole table. `deleteNotes` also removes the notes' review logs, so a missed undo loses history for good.
- Why it matters: spec §6.4 makes this toast the only safety net for bulk delete, spec §9 requires full keyboard use and WCAG AA (2.2.1 Timing Adjustable). README already lists keyboard use outside Học as unverified; this is a concrete failure in that gap.
- How to fix: pause the timer while the toast is hovered or has focus within; give toasts that carry an action a longer life; when an action toast appears after a dialog-driven operation, move focus to its action button (or make the region reachable with a documented shortcut). Unit-test pause/resume.

### Minor

- **M1. Review limit is consumed by learning-step answers.** `src/lib/srs/queueLimits.ts:9-12` counts every non-`newNote` SRS log, so repeated Again/Good on learning and relearning cards reduce "Lượt ôn tối đa mỗi ngày", although README says learning cards do not count against it. Count only logs whose `fsrsLog.state` was Review (plus the New sibling cards that the queue treats as reviews).
- **M2. Reminder time is compared on the wall clock.** `src/features/study/StudyBanners.tsx:38-43` and `src/pwa/notify.ts:36-44`: between 00:00 and `dayStartsAt` the study day is still "yesterday" but `minutes >= reminderTime` is false, so banner and notification vanish after midnight. The banner also re-evaluates only on a DB change (`StudyBanners.tsx:51`), so an idle open app does not show it when the time passes (spec §6.6 "khi app đang mở và đã qua giờ nhắc"). Compare against `dayStart + offset` and add the minute tick. Ledger line 172.
- **M3. `canonicalField` looks up a plain object.** `src/lib/import/normalizeJson.ts:35-37`: keys such as `constructor`, `toString`, `__proto__` resolve to inherited members instead of `undefined`. I traced it and it is harmless today (the value lands under a junk key), but use `Object.hasOwn` or a `Map` since this parses untrusted files.
- **M4. A readings block with zero readings is only a warning.** `src/lib/import/types.ts:152-171`: `{"kind":"kanjiReadings","word":"抱"}` or clearing the cell writes a note with meaning "Cách đọc: " and a card that can never be answered. Make zero readings an error code. Ledger line 205.
- **M5. Backup table list is hand-maintained with no guard.** `src/db/backup.ts:23-50, 90-99`: `exportBackup`/`restoreBackup` name seven tables while `restoreBackup`/`wipeAll` clear `d.tables`. A table added in phase 2 would be cleared on restore and never exported. Add the one-line test `Object.keys(TABLE_KEYS)` equals `d.tables.map(t => t.name)`. Ledger line 142.
- **M6. Sticky toasts sit on top of the grade bar on phones.** `src/styles/base.css:568-573` and `study.css:447` anchor both just above the tab bar; the e2e helper comment acknowledges toasts cover the buttons. The "Có bản mới, tải lại?" toast never times out, so it hides the grade buttons until dismissed. Raise the toast region above the study controls on the study page or place it at the top on narrow screens.
- **M7. Import writes one `addNote` per item.** `src/db/importService.ts:140-142` with `src/db/notes.ts:54-65`: each call re-reads settings and builds a scheduler. Measured 4.3 s for 10,000 words, which is acceptable; a bulk path would make it sub-second if it ever matters.
- **M8. `bin/vercel` runs `npx -y vercel@latest`** (`bin/vercel:15`): unpinned CLI executed with the user's Vercel credentials mounted. Pin a version, or drop the script since README says deploys happen from GitHub.
- **M9. Note form can create a second note with the same word + reading in the same deck** (`NoteFormPage.tsx:298-303`); a later import then updates only the first match (`plan.ts:163`). A warning on save would be enough.
- **M10. `DoneScreen` shows only HH:MM for `nextLearningDue`** (`DoneScreen.tsx:12`), which reads as today even when a `1d` step or a late-night card puts it on the next day.

## Ledger triage

Line numbers are those of `final-review-triage.txt`.

Promote, fix before merge:

| Line | Item | Ruling |
|---|---|---|
| 46 | NFKC missing in `normalizeKanaAnswer` | Important, fold into I2 (same function, same tests). Verified failing for full-width romaji and half-width katakana. |
| 151 | Toast timer does not pause | Important, I6. |
| 153 | `useDueCount` error takes down the app; two queue builds per grade | Important: first half is I3, second half is part of I1. The "60 s tick while hidden" part can stay deferred. |
| 169 | Streak query reads all logs on each grade | Important as part of I1 (it is one of the four full-table reads per grade). |
| 171 | Type mode first card not focused | Important, I4. |
| 206 | Unparseable / invalid-record rows blank | Important, I5. |

Cheap enough to include in the same fix wave, but not blocking (stay Minor):

| Line | Item | Note |
|---|---|---|
| 142 | No `TABLE_KEYS == d.tables` guard test | M5. Do it before phase 2 adds a table at the latest. |
| 172 | Reminder banner clock check | M2. |
| 205 | Empty readings block is a warning | M4. |
| 141 | "invalid backup never touches DB" test tautological | Replace when I3's validation lands. |

Already resolved, close the line: 32 (folded into fix round 1), 185 (fixed in b5ae719; root cause documented in README).

Can stay deferred (no user-visible harm found, or cosmetic, or test-only): 33, 35, 40 (now inside a transaction in `settings.ts:54-60`, so effectively done), 41, 42, 47, 52, 55, 69, 70, 71, 72, 73 (Settings UI forbids disabling both kinds), 81, 82, 83, 84, 85, 86, 87, 88, 90, 99, 100, 101, 102, 104, 111, 112, 113, 114, 115, 116, 130, 131, 132, 140, 143, 152, 154, 173, 183 (dialogs close through `flushSync` before the write, and the remaining double-click cases are idempotent), 184, 207 (the confirm button is disabled by `busy` before a second click can be delivered; editing cells during the write cannot change the captured plan), 208, 221 (the UI regex is stricter than the lib one, so they cannot disagree in a harmful direction), 222, 232, 237, 243.

Rulings:

- Line 161 is stale and should be amended before anyone acts on it. It says CI deploys through the Vercel CLI when a token is present and "after final review: deploy production from machine with bin/vercel". The shipped state (README, `ci.yml`, the review brief) is the opposite: no deploy step, the owner connects the repo in Vercel. Nothing in this review authorises a deploy; the sentence about deploying from the machine should be struck.
- Line 65 (`newNote` = every card of the note is New at grade time): checked against `study.ts:78-80` and `queue.ts:94`; the two sides agree and the ruling is sound.
- Lines 6, 12, 13, 15, 17, 18, 22, 31, 38, 229: no objection. Line 17 is correct but incomplete, see I2.

## Declined to judge

- Lookup, Practice, Hán Việt, conjugation, streak freeze, "Chỉ có 2 phút", JLPT readiness: later phases per spec §11, placeholders only.
- Spec §12 asks for a Cloudflare Pages deploy job and PR previews; replaced by Vercel-from-GitHub on the owner's instruction (README, 2026-12-09). Owner decision, not reviewed as a defect.
- Whether backup and `.ics` downloads (`downloadText`, blob URL + `<a download>`) work inside an installed iOS home-screen app: needs a real device; not in README's manual list, worth adding.
- iOS install, splash images, status bar, notifications, Lighthouse on the real URL: README lists them as manual checks still to do; I did not verify them.
- Two tabs open at once (undo stack per tab, restore or wipe in one tab while the other studies, both tabs notifying): spec describes a single user and is silent; not judged.
- FSRS parameter quality and scheduling outcomes: delegated to ts-fsrs by spec.
- `crypto.randomUUID` needs iOS 15.4+ / a secure context: spec names no minimum browser.
- DST transitions in `dayStart`/`nextDayStart`: Vietnam and Japan have none; not analysed.
- Visual design fidelity, contrast values and the CSS in general: covered by token tests I did not read; not reviewed line by line.
- `.superpowers/` artefacts are untracked and ignored; whether they should be archived is a process question.
- Free-text export round-trip for words containing separators or Latin letters: already recorded as ledger 130 and spec-mandated ambiguity.

## Recommendations

1. Fix wave before merge, roughly in this order: I2 (one-line change plus tests), I4, I3 (catch in `countDue` first, then validation), I5, I6, then I1.
2. I1 is the only item that needs design. If it cannot be done before merge, land steps (2) and (3) of its fix (light note projection, single queue build per grade), re-measure, and record the numbers and the remaining gap in README so the owner decides knowingly.
3. Add the cheap guards while there: M5 test, M4 error code, M3 `Object.hasOwn`.
4. Add e2e coverage for the two places where fake-indexeddb cannot be trusted and nothing currently runs in Chromium: opening `#/notes/:id` (works today, verified by hand) and a type-mode card.
5. Add "backup download and restore on the installed iPhone app" to README's manual checklist.
6. Amend ledger ruling 161 so it matches the no-deploy decision.

## Assessment

**Ready to merge: With fixes.**

The architecture, transactions, import pipeline, CSP and PWA setup are sound and I found no data-corruption or security defect. Six Important issues remain, five of them small and one (grading latency scaling with database size, measured at 0.3 s for 2,000 words and 1.4 s for 10,000 against a 50 ms spec target) needing either a fix or an explicit recorded decision before this goes to main.
