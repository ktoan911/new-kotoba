# Fix wave report

Commits (on `redesign`, after 31d1e9c): see `git log 31d1e9c..HEAD`.

- I1 + M3 + M2 + Anki headers (`src/lib/flashImport/split.ts`, `split.test.ts`): `tabCells` rewritten (a cell fully quoted is unquoted, `"to eat" (polite)` stays literal, unclosed quote runs to the end); comma back cell unquoted when it is exactly one quoted cell (`""` -> `"`, separators and LF/CRLF inside), otherwise verbatim; `cutRecords` resets `cellStart` after `\n` (M3) and after a comma in comma mode; line numbers counted in one pass (50k lines test < 1500 ms); leading `#word:` Anki header lines skipped (also ignored by `detectFaceSep`, line numbers kept). Tests for every example of the report, CRLF in quotes, trailing tab, empty middle cell.
- I2 (`CardFront.tsx`, `StudyPage.test.tsx`, `NoteFormPage.test.tsx`): back text split into runs; each Japanese run (kana, kanji, CJK punctuation, full-width) is `<span lang="ja">`, which base.css already maps to `--font-ja`; Vietnamese stays in Be Vietnam Pro. Test checks only the Japanese run is tagged.
- M5 (`ImportPage.tsx`, test): while the box still holds the loaded sample text, "Cập nhật" rows are planned as "Trùng", so existing/migrated backs are kept (same as `importSampleN5`).
- M4 (`legacy.ts`, `backup.ts` exports `isFsrsCard`, test): malformed/missing fsrs on the kept card -> fresh New card (due = note createdAt), note kept.
- M9 (`NoteFormPage.tsx` + test): "từ" -> "thẻ" in toasts and empty states.
- M1 (`perf/grade-latency.spec.ts`, README): re-targeted to "Thẻ: mặt …" group, `.fc-face-front .card-text`, back detected by card name. Measured at 10,000 cards + 15 + 20,000 logs, 8 grades: grade->next card median 6 ms (max 8), flip after grade median 2 ms, 0 long tasks (target < 50 ms). README perf section updated.
- I3 (`e2e/upgrade.spec.ts`): seeds a real IndexedDB v20 (Dexie 2) with the phase-1 index layout via raw API on `/robots.txt`, loads the app; asserts study card front/back, New count, Kho từ browse count, DB version 30, stores, 3 notes, 1 card per note, all 4 logs kept and re-pointed.

Final: lint clean, typecheck clean, `npm test` 591 passed (64 files), build ok, size 142.4 KB gzip (< 1024), `bin/e2e` 14 passed.
Not touched: M6, M7, M8, M10.
