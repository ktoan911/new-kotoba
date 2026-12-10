# SDD ledger — plan: docs/superpowers/plans/2026-12-09-kotoba-phase1.md

Spec: docs/superpowers/specs/2026-12-09-kotoba-phase1-design.md (+ docs/requirements.md)
Branch: phase1 (created from main 25175b2). User: "ok subagent, làm luôn đi… đừng dừng lại hỏi" — fully autonomous.

Ruling: work on branch `phase1` in place, no separate worktree — single-user local repo, no remote; Docker bind-mounts the repo path — cost if wrong: none, branch is isolated from main.

## Pre-flight scan

| Tasks | Shared file / interface | Finding | Ruling |
|---|---|---|---|
| Global vs 4,5,7,11 | `src/lib/**` must not import `src/db/**`, but lib needs `Card`/`Note`/`Settings` types | conflict | Ruling: `import type` from `src/db/types.ts` is allowed in lib; runtime imports are not — types.ts has no runtime code — cost: none |
| 2 → 6,13–16 | DB handle used by UI and tests | plan says "context or vi.mock" (Task 13) | Ruling: Task 2 adds `getDb(): KotobaDB` / `setDb(d: KotobaDB): void` in `src/db/db.ts`; UI code always calls `getDb()`; UI tests call `setDb(createDb(uniqueName))` — cost: small refactor if wrong |
| 2 → 5,6 | `ReviewLog.deckId`, `ReviewLog.newNote` | Task 5 counts limits from them; Task 6 must set both in `grade` | consistent |
| 6 ↔ 7/9 | `addNote` kind `kanjiReadings` needs readings list for `KanjiNote.readings` | NoteInput has no `readings` field | Ruling: `addNote` derives readings by splitting `readingDotted ?? reading` on `、` — cost: none |
| 9 ↔ 10 | `createDeck` used by import before Task 10 exists | plan already rules: internal `createDeckRow`, Task 10 switches | consistent |
| 3 | `matchesReading('dakU', …)` | wanakana treats uppercase as katakana in some APIs | Ruling: `normalizeKanaAnswer` lower-cases Latin before conversion — cost: none |
| 1 ↔ 12 | App test asserts "Kotoba mỗi ngày" | Task 12 rewrites App | Ruling: layout header keeps the text "Kotoba mỗi ngày"; Task 12 updates App.test if structure changes — cost: none |
| 7 ↔ 8 ↔ 9 ↔ 15 | `ImportItem`, `ParseResult`, `recomputeStatus`, `planImport` | names consistent across tasks | consistent |
| 11 ↔ 16 | backup/ics/stats signatures | consistent | consistent |
| 12 ↔ 13 | `useDueCount` consumes `loadQueue` | consistent | consistent |
| 17 ↔ 12 | toast `durationMs: Infinity` | Task 12 toast must accept Infinity (no auto-dismiss) | Ruling: Task 12 toast treats non-finite duration as sticky — cost: none |

Per-task self-consistency: Tasks 1–18 checked — tests match specified signatures; files created are the ones later modified (Task 10 modifies importService from Task 9; Task 12 modifies App from Task 1; Task 17 modifies vite.config/main/package.json). Task 9 fixture counts (8 notes → +1 = 9) agree with Task 8 output and Task 18 e2e. No test that asserts nothing.

## Progress
Task 1: dispatched (BASE 25175b2, implementer sonnet)
Owner instruction (2026-12-09, going to sleep): any question/contested ruling that needs review → dispatch a reviewer subagent with model `fable` to review and decide; follow its verdict and log it here as `Ruling (fable): …`.
Task 1: implementer DONE 3f2915a; review dispatched (sonnet)
Task 1: review — spec ❌ (playwright not pinned exactly; README "Quyết định" empty), Important: pin @playwright/test 1.65.2
Task 1: Ruling: bin/n publishes -p only when the command contains `dev` or `preview` (plan-mandated always-publish breaks concurrent runs) — cost if wrong: dev server unreachable → trivial revert
Task 1: minor (deferred): @types/node ^26 vs node:22 runtime — folded into fix round 1 (one-liner)
Task 1: minor (deferred): tsconfig.node.json includes not-yet-existing playwright.config.ts (harmless)
Task 1: fix round 1/5 (4 addressed, 0 open — playwright pin, README decisions, bin/n port, @types/node; commits 3f2915a..e76d1f9)
Task 1: minor (deferred): bin/n port match is exact-word dev/preview only (latent)
Task 1: complete (commits 25175b2..e76d1f9, review clean)
Task 2: dispatched (BASE e76d1f9, implementer sonnet)
Ruling: commit trailer names the model that actually wrote the commit (subagent's own attribution reminder) — more accurate than a fixed Opus line — cost: none
Task 2: implementer DONE ea6f924; review dispatched (sonnet)
Task 2: minor (deferred): saveSettings read-then-write outside a transaction (settings.ts:35)
Task 2: minor (deferred): README "Quyết định" missing notificationsEnabled=false default + getDb reuses default db
Task 2: minor (deferred): db.test setDb/getDb test leaves module-level current on a closed DB
Task 2: complete (commits e76d1f9..ea6f924, review clean)
Task 3: dispatched (BASE ea6f924, implementer sonnet)
Task 3: implementer DONE 81bb2ef; review dispatched (sonnet)
Task 3: minor (deferred, likely worth fixing in final wave): normalizeKanaAnswer/isKanaChar don't NFKC-normalize → full-width Latin / half-width katakana typed answers fail (normalize.ts:194, detect.ts:1-9)
Task 3: minor (deferred): punctuation strip is a hand list (misses 〜 … - ’) (normalize.ts:3); splitReadings ignores ，／; meaning paren strip ignores （）
Task 3: complete (commits ea6f924..81bb2ef, review clean)
Task 4: dispatched (BASE 81bb2ef, implementer sonnet)
Task 4: implementer DONE 6c9a974; review dispatched (sonnet)
Task 4: review — Approved w/ Important: `as never` on step strings hides StepUnit mismatch → fix round 1 dispatched (parseSteps + fallback)
Task 4: minor (deferred): format.ts rounding at unit boundaries (29.6d→'30 ngày', <365d→'12 tháng'); toFsrsCard loose casts
Interface note for Task 16: validate learning/relearning steps with `parseSteps(steps: string[]): StepUnit[] | null` from src/lib/srs/fsrs.ts
Task 4: fix round 1/5 (1 addressed, 0 open — parseSteps + fallback; commits 6c9a974..576f9c2)
Task 4: minor (deferred): invalid steps fall back silently (UI must validate via parseSteps — Task 16); step defaults duplicated in fsrs.ts and DEFAULT_SETTINGS
Task 4: complete (commits 81bb2ef..576f9c2, review clean)
Task 5: dispatched (BASE 576f9c2, implementer opus — core scheduling logic)
Task 5: implementer DONE a21f911; review dispatched (opus)
Task 5: complete (commits 576f9c2..a21f911, review clean)
  Deferred minors (T5): subtreeIds ignores archived ANCESTORS of an explicitly selected child (fix: skip root whose ancestorIds include archived, or cascade/prune in archive task); findDeckByPath single-name ambiguity; no explicit 2-sibling selection test; learn-ahead == now+20min boundary test; srsLogs export unused outside module.
  Carry: whoever builds logsToday (study loader) MUST test the 03:59/04:00 boundary itself.
Task 6: BASE a21f911; implementer dispatched (opus)
Task 6: implementer agent a1f5fee3ecd98c078
Task 6: implementer DONE_WITH_CONCERNS ef5fc79; review dispatched (opus)
Ruling: grade's newNote = "every card of the note is state 0 at grade time" (drop the "no prior log" clause) — buildQueue offers a note as new exactly when all its cards are state 0, so a reset note would occupy a new slot while never consuming one → unbounded new words after resetProgress; practice logs (Phase 2) must not make a word "not new" either — cost if wrong: reset words count against today's new limit (that is the intended reading of "từ mới hôm nay").
Carry to Task 11: restoreBackup must call clearUndo().
Task 6: review → Needs fixes (2 Important: newNote≠buildQueue def / practice logs; leech re-suspends every grade at lapses≥8)
Ruling (plan-mandated finding, leech): auto-suspend only when THIS grade increments lapses and the new lapses ≥ leechThreshold(8) — spec §5 "tự tạm ẩn khi đến 8 lần" beats TK §7.5.4's "lapses ≥ 8" literal; a manual unsuspend must stick — cost if wrong: a leech that the user unsuspended keeps coming back until its next lapse.
Task 6: minor (deferred): undo-3 test lacks pre-buried sibling / same-note-two-levels / Relearning-sibling cases
Task 6: minor (deferred): updateNote leaves stale KanjiNote if readings block's word changes
Task 6: minor (deferred): addTags/removeTags/moveNotes hard-code Date.now()
Task 6: minor (deferred): undo of grade whose card was deleted returns true but does nothing
Task 6: minor (deferred): addNote creates card-less word note if enabledKinds lacks recognize & recall (settings validation must forbid)
Task 6: fix round 1/5 (2 addressed, 0 open — newNote rule; leech only on lapse reaching 8; commits ef5fc79..2d693d3)
Task 6: complete (commits a21f911..2d693d3, review clean after round 1)
Task 7: BASE 2d693d3
Task 7: implementer dispatched (sonnet) agent a333f6c807ea96172
Task 7: implementer DONE_WITH_CONCERNS 62d41bc; review dispatched (opus)
Task 7: review → Needs fixes (1 Important: recomputeStatus doesn't re-derive field warnings, falsely errors kanjiReadings, ignores error codes, Mục/Dòng prefix)
Ruling (partly plan-mandated, recomputeStatus): TK §8.6 "sửa ô thì chạy lại kiểm tra dòng đó" wins over the brief's one-line contract — recomputeStatus re-derives every field-level warning from the item via one shared validator set (same code normalizeRecord uses), keeps non-derived warnings (e.g. duplicate-in-file) untouched, exempts kanjiReadings from meaning, derives status from an error-code set, and is extensible so Task 8 can register block-* validators — cost if wrong: small refactor.
Task 7: minor (deferred): jlpt-invalid test is vacuous (warning already from missing-reading)
Task 7: minor (deferred): missing-reading fires for Latin words; README says kanji-only
Task 7: minor (deferred): isHanVietToken accepts F/J/W/Z & foreign Latin letters
Task 7: minor (deferred): string examples / lone example_vi silently dropped
Task 7: minor (deferred): JSON error position 0-based post-BOM; Firefox line/col ignored
Task 7: minor (deferred): CJK compat ideographs NFKC'd; combining dakuten not composed
Task 7: minor (deferred): CSV full-width comma delimiter, space-before-quote, source=JSON not raw line
Task 7: minor (deferred): no tests for NBSP / CRLF in quoted cell / tie-break; double JSON.parse in detectFormat
Task 7: fix round 1/5 (1 addressed, 0 open — recomputeStatus validator registry; commits 62d41bc..4c634c0)
Task 7: minor (deferred): blanking jlpt field doesn't clear jlpt-invalid; registry is global (Task 8 must register at module load once)
Task 7: complete (commits 2d693d3..4c634c0, review clean after round 1)
Task 8: BASE 4c634c0
Task 8: implementer dispatched (opus) agent a4a80abc8a6c06332
Task 8: implementer DONE_WITH_CONCERNS 6c1f898; review dispatched (opus)
Ruling (amends my T8 ruling 1): block-missing-readings is a WARNING, not an error — requirements §4/TK §8.4 call it "cảnh báo"; making it an error would block importing a kanji block whose 3rd reading the user doesn't know (no KANJIDIC in GĐ1) — cost if wrong: one line (add to errorCodes).
Carry to Task 15 (import wizard edit UI): editing reading cell of a kanjiReadings item must update/clear readingDotted.
Task 8: review → Needs fixes (1 Important, plan-mandated: separator search over whole line makes "学校 がっこう trường học, ngôi trường" / "粗末_そまつ_thô sơ" yield garbage word, only a warning)
Ruling (plan-mandated finding): spec §4 "dấu phẩy, dấu cách hoặc _, không theo thứ tự cố định" beats TK §8.4's "before first , 、 ， \t" literal — the word ends at the first of {, 、 \t _ whitespace}; reading is the next token if it is kana (dots allowed); a word containing Latin letters or whitespace is an error ('unparseable') — cost if wrong: a rare multi-token Japanese word must be entered via JSON/CSV.
Task 8: minor (deferred): isHanVietToken accepts WIFI etc. (dup of T7 minor)
Task 8: minor (deferred): trailing uppercase word in meaning taken as hanviet (A型 → 'A', ok) — spec-mandated; add documenting test
Task 8: minor (deferred): unparseable items list missing-word first; UI should show unparseable message first
Task 8: minor (deferred): removing hanviet can leave trailing ';' (add ';' to EDGE_SEPS)
Task 8: fix round 1/5 (1 addressed, 0 open — token-based word/reading boundary; commits 6c1f898..d1c477b)
Task 8: minor (deferred): reading only taken when whole next token is kana ('猫,ねこmèo con' → no reading, visible via missing-reading) — accepted narrowing
Task 8: complete (commits 4c634c0..d1c477b, review clean after round 1)
Task 9: BASE d1c477b
Task 9: implementer dispatched (opus) agent ae922b193bb4c44c5
Task 9: implementer DONE_WITH_CONCERNS c4b40b5; review dispatched (opus)
Task 9: review → Needs fixes (1 Important: block-note detection by meaning text vs DB's kanjiReadings card kind)
Ruling (corrects my own T9 decision 2): block-note update REPLACES the readings list (TK §8.5 "thay danh sách cách đọc", a design Quyết định) instead of merging — merge makes a wrong reading unremovable by reimport — cost if wrong: a partial block import drops readings the user had (visible in preview as an update).
Task 9: minor (deferred): duplicate-skip reason says "dòng" for JSON/CSV (itemLabel convention Mục/Dòng exists)
Task 9: minor (deferred): otherDeck 'copy' can create a second block note for same kanji
Task 9: minor (deferred): blank newDeckName with parentId silently writes into parent
Task 9: minor (deferred): reimport test doesn't assert full card set / log content unchanged
Task 9: minor (deferred): misplaced file doc comment importService.ts:11
Task 9: minor (deferred): "Tạo tập mới" may reuse an archived same-name deck
Task 9: carry to Task 15: preview edits must store undefined (not '') for cleared optional cells, or update overwrites with empty
Task 9: carry to Task 17 (PWA): precache public/samples/*
Task 9: carry to Task 15: UI must call loadPlanContext(d) for planImport ctx
Task 9: fix round 1/5 (2 addressed, 0 open — block detection by card kind; readings replace; commits c4b40b5..00cbefc)
Task 9: complete (commits d1c477b..00cbefc, review clean after round 1)
Task 10: BASE 00cbefc
Task 10: implementer dispatched (opus) agent abc9640288120974c
Ruling (T10): block notes exported with optional blockNoteIds param; JSON block = {kind:'kanjiReadings', word, readings}; normalizeRecord accepts it — export→import must round-trip blocks — cost if wrong: small format extension.
Ruling (T10): T5 minor subtreeIds archived-ancestor fixed in T10; deleteDeck/mergeDecks prune settings.selectedDeckIds; dueCount excludes New cards.
Task 10: implementer DONE_WITH_CONCERNS 90870f4; review dispatched (opus)
Task 10: review → Needs fixes (3 Important: round-trip never reaches applyImportPlan/DB; counts include archived descendants unlike Học; merge into descendant refused)
Ruling (T10 merge into descendant): handle it — lift target to source's parent, reparent source's other children to target, move notes, delete source — requirements "gộp hai tập" has no restriction — cost if wrong: none (strictly more permissive).
Ruling (amends T10 ruling 5): dueCount also filters by enabledKinds ∪ {kanjiReadings} like buildQueue, and excludes archived descendants for a non-archived deck — the number must match what Học shows.
Task 10: minor (deferred): free-text export ambiguity for meanings with uppercase tokens ("đồng ý, OK") — document/pin
Task 10: minor (deferred): blockReadings duplicates savedReadings rule
Task 10: minor (deferred): newPerDay not validated (negative/NaN)
Task 10: carry to Task 14: build blockNoteIds via loadPlanContext for exports
Task 10: fix round 1/5 (3 addressed, 0 open — DB round-trip test; counts match Học; merge into descendant; commits 90870f4..fa5027b)
Task 10: complete (commits 00cbefc..fa5027b, review clean after round 1)
Task 11: BASE fa5027b
Task 11: implementer dispatched (sonnet) agent a431ac5fc4b809b3e
Task 11: implementer DONE_WITH_CONCERNS 1e8d917; review dispatched (opus)
Task 11: review → Needs fixes (1 Important: restore leaves stale lastBackupAt → reminder nags right after restoring a recent backup)
Task 11: minor (deferred): stats.test.ts:85 dead assertion; no 03:59/04:00 tests for computeStreak/heatmap/studyTimeToday
Task 11: minor (deferred): "invalid backup never touches DB" test is tautological
Task 11: minor (deferred, FINAL-REVIEW CANDIDATE): no guard test that TABLE_KEYS == d.tables (future table silently lost)
Task 11: minor (deferred): computeStreak with minDailyGoal<=0; schemaVersion accepts 0/negatives; unneeded cast statsService.ts:37
Task 11: carry to Task 16: ics startDate built in local time; stable per-device uid; overloadWarning gets forecast(...,7,...)
Task 11: fix round 1/5 (1 addressed, 0 open — lastBackupAt on restore; commits 1e8d917..91c35b4)
Task 11: complete (commits fa5027b..91c35b4, review clean after round 1)
Task 12: BASE 91c35b4
Task 12: implementer dispatched (opus) agent a3bad91b99e541d00
Task 12: implementer DONE_WITH_CONCERNS 4842d9d; review dispatched (opus)
Task 12: review → Needs fixes (2 Important: top bar overflows 768–925px; Dialog trap/Esc lost after backdrop click)
Task 12: minor (deferred, FINAL-REVIEW CANDIDATE): toast timer doesn't pause on hover/focus (WCAG 2.2.1; undo reachability)
Task 12: minor (deferred): ErrorBoundary key=pathname remounts pages on every route change
Task 12: minor (deferred, FINAL-REVIEW CANDIDATE): useDueCount error rethrown into AppLayout → whole app error screen; 60s tick while hidden; 2 queue builds per grade
Task 12: minor (deferred): no left/right/top safe-area insets; theme flash on load; About tables 14px/13px; hanzi-writer-data row author; vacuous useDueCount test; low-contrast borders/dark grade fills
Task 12: fix round 1/5 (2 addressed, 0 open — nav fits 768–1023; dialog inert + document-level keys; commits 4842d9d..055f7ea)
Task 12: carry to Task 17: PWA "Có bản mới" toast must be sticky (Infinity) — inert under an open dialog otherwise
Task 12: complete (commits 91c35b4..055f7ea, review clean after round 1)
Task 13: BASE 055f7ea
Task 13: implementer dispatched (opus) agent aefad7effb98f849d
USER (2026-12-09): "deploy bằng vercel luôn nhé" → overrides spec's Cloudflare Pages + plan's "không deploy từ máy".
Ruling: hosting = Vercel. Task 17: cache headers go in vercel.json (headers: long cache for hashed assets, no-cache for index.html & sw.js; SPA uses HashRouter so no rewrites needed) instead of Cloudflare _headers. Task 18: CI = lint/typecheck/test/build/e2e; deploy step via Vercel CLI only if secrets.VERCEL_TOKEN set (skip otherwise); README documents Vercel. After final review: deploy production from machine with bin/vercel (Docker wrapper, creds in ~/.local/share/kotoba-vercel). Device login started; waiting for user to approve.
USER (2026-12-09, follow-up): "cứ đẩy lên github tôi deploy thủ công cũng được, cứ code xong toàn bộ đi" → no deploy from machine; push to GitHub at the end; user deploys on Vercel manually.
Ruling (supersedes the Vercel-deploy ruling above): keep vercel.json headers (so a manual Vercel import works well) + CI without any deploy step; README documents "import the GitHub repo into Vercel". Vercel login cancelled. GitHub: SSH works as ktoan911 but no repo exists and no gh/API token → cannot create one; asked user to create an empty repo; at the end push main+phase1 if the remote exists, else leave exact commands in the report.
Note: controller commit 396b51a (bin/vercel, .gitignore) landed on top of Task 13 BASE 055f7ea while the T13 implementer runs — T13 review diff will include it; harmless.
Task 13: implementer DONE_WITH_CONCERNS c088a3b; review dispatched (opus)
Controller finding (from T13 implementer, confirmed real): useDueCount (T12) loses Dexie liveQuery tracking because reads happen after an await → badge/title frozen after grading. → goes into T13 fix round.
Controller finding: imported notes share one createdAt → new-card order random; must preserve file order (createdAt = now + index) → T13 fix round.
Task 13: carry to Task 14: note form focuses mnemonic when ?focus=mnemonic
Task 13: minor (deferred): streak query reads all review logs on each grade
Task 13: review → Needs fixes (1 Important: double-grade window — busy released before React commits next card)
Task 13: minor (deferred, FINAL-REVIEW CANDIDATE): type mode first card input not focused → typing 'u'/'e' triggers undo/edit shortcuts
Task 13: minor (deferred, FINAL-REVIEW CANDIDATE): reminder banner re-checks clock only on DB change; wall-clock check wrong between 00:00 and dayStartsAt
Task 13: minor (deferred): undo dropped silently while grade pending; Kiểu ôn change steals focus; done screen not announced; "Học thêm 5 từ" no-op without feedback; done-screen flash after sample import; banner negative/error-path tests
Task 13: carry to Task 18: e2e must check nav badge decrements after grading (liveQuery freeze not reproducible in fake-indexeddb)
Task 13: fix round 1/5 (2 addressed, 1 open — undo not turn-gated; commits c088a3b..60578de)
Task 13: fix round 2/5 (1 addressed, 0 open — undo turn-gated; commits 60578de..cb59808)
Task 13: complete (commits 055f7ea..cb59808, review clean after round 2)
Task 14: BASE cb59808
Task 14: implementer dispatched (opus) agent a603b4abd85f22441
Task 14: implementer DONE_WITH_CONCERNS a720e9b; review dispatched (opus)
Task 14: review → Needs fixes (3 Important: form reading not normalized like import → dup keys/romaji; 20px checkboxes; no "Hay quên" label in Kho từ — plan omission, TK §7.6)
Ruling (plan omission): add the Hay quên (any card lapses ≥ 6) marker + "Viết mẹo nhớ" link to the Kho từ table in T14 — TK §7.6 names Kho từ explicitly — cost: small.
Task 14: minor (deferred, FINAL-REVIEW CANDIDATE): BulkBar no busy state, double-click queues second op; modifyNotes anyOf could use bulkGet/bulkPut
Task 14: minor (deferred): paste image file wins over text in text fields; loadDetail error → "not found"; deck due counts stale across 4:00 (no minute tick); archived-ancestor rule duplicated x3; query normalized per row; test name contradicts body; image src allow only data:image/
Task 14: minor (deferred, FINAL-REVIEW CANDIDATE): flaky useLiveQuery.test.tsx countDue [2,1] test (fixed pause() delays) — fails ~1/6
Task 14: fix round 1/5 (3 addressed, 0 open — normalizeReadingField shared; 44px labels; Hay quên marker; commits a720e9b..1e2dbfa)
Task 14: complete (commits cb59808..1e2dbfa, review clean after round 1)
Task 15: BASE 1e2dbfa
Task 15: implementer dispatched (opus) agent ab059b5e483a69684; RestoreDialog in src/features/backup/ for T16 reuse

== PAUSED by user (2026-12-10 01:01): "dừng các agent và lưu tiến trình đi, mai tôi chạy tiếp" ==
State at pause:
- HEAD 1e2dbfa on branch phase1. Tasks 1–14 COMPLETE (all reviewed clean).
- Task 15 (import wizard): implementer (agent ab059b5e483a69684) STOPPED mid-implementation, nothing committed. BASE 1e2dbfa.
  Untracked partial files left in the tree: src/features/backup/, src/features/import/{ImportPage.test.tsx,PreviewTable,StepDone,StepPreview,StepSource,StepTarget,useImportWizard(.test)}.ts(x); placeholder ImportPage.tsx unchanged. Its last message: "Now StepDone, RestoreDialog and ImportPage." Backup tarball: .superpowers/sdd/2026-12-09-kotoba-phase1/wip-task15/.
  No task-15-report.md yet.
RESUME: try SendMessage to ab059b5e483a69684 ("continue Task 15 from where you stopped; files are in the tree") — if not resumable, dispatch a fresh opus implementer with the same dispatch (brief task-15-brief.md + the 7 controller decisions recorded in this ledger/transcript: undefined for cleared cells, normalizeReadingField on reading edits, block readingDotted/readings sync, debounce re-plan, dup policies, backup → reusable src/features/backup/RestoreDialog.tsx, ?deck preselect, persist() once, samples links, Học ngay/Xem trong Kho từ), telling it to review/finish the partial files. Then review loop, then Tasks 16 (brief extracted), 17, 18, final whole-branch review (triage FINAL-REVIEW CANDIDATE minors), finish branch.
- GitHub: no repo yet (ktoan911/kotoba not found); user must create it; then push main + phase1. No deploy from machine (user deploys Vercel manually).

== RESUMED (2026-12-10) by user: "tiếp đi. git đây https://github.com/ktoan911/new-kotoba" ==
GitHub remote origin = git@github.com:ktoan911/new-kotoba.git. Remote main has only "Initial commit" (README "# new-kotoba"), unrelated history. Pushed phase1 (1e2dbfa). At finish: merge origin/main into local main with --allow-unrelated-histories (keep our README), merge phase1, push main — never force.
Task 15: previous implementer belongs to the old session → dispatch fresh opus implementer to finish the partial untracked files.
Task 15: implementer (fresh, agent a64389aeb74db7664) DONE_WITH_CONCERNS 7ae8f19; review dispatched (opus)
Task 15: review clean (Approved, 0 Critical/Important)
Task 15: minor (deferred, FINAL-REVIEW CANDIDATE): readings block cleared to zero readings is only a warning → kanjiReadings note with nothing to grade can be written
Task 15: minor (deferred, FINAL-REVIEW CANDIDATE): unparseable/invalid-record rows show blank — show item.source
Task 15: minor (deferred, FINAL-REVIEW CANDIDATE): nothing locked while writing (fieldset disabled + ref guard)
Task 15: minor (deferred): "Xem trong Kho từ" wrong deck when new-deck name matches existing + item deck paths; no tests for edit-then-confirm/double-click/copy/restore-failure; draft lost when row scrolls away; focus lost under filter; warnings listed under "Mục lỗi"; deck.css/format cross-feature imports (move to styles/ & lib/); useImportWizard 385 lines mixing pure+hook; chosenTarget survives source change
Task 15: complete (commits 1e2dbfa..7ae8f19, review clean)
Task 16: BASE 7ae8f19
Task 16: implementer dispatched (opus) agent acdf95323970d05dd (also moves shared form css/format out of deck/)
Task 16: implementer DONE_WITH_CONCERNS f51f1a3; review dispatched (opus)

== PAUSED by user (2026-12-10 09:35) — second pause ==
State: HEAD f51f1a3 on phase1, working tree clean. Tasks 1–15 COMPLETE. Task 16 implemented (f51f1a3, BASE 7ae8f19) — its REVIEW was STOPPED before finishing (no verdict).
RESUME: re-package review (review-package PLAN 7ae8f19 f51f1a3 — file review-7ae8f19..f51f1a3.diff already exists) and re-dispatch the Task 16 opus reviewer with the same prompt (11 controller decisions listed in the dispatch: debounced save/no stale write, number ranges, last kind can't untick, theme path, backup lastBackupAt, ics local-time + stable uid in meta, persist guard, NFC XÓA, stats charts role=img + aria-label, RestoreDialog reuse, no cross-feature imports). Then fix loop if needed → Task 17 (brief extracted; ADAPT: also vercel.json with same headers/CSP as public/_headers, PWA update toast must be durationMs Infinity) → Task 18 (CI without deploy step; README Vercel manual import; e2e must check nav badge decrements after grading) → final whole-branch review (triage all FINAL-REVIEW CANDIDATE minors) → merge to main (merge origin/main --allow-unrelated-histories, keep our README) and push main + phase1, no force.
== RESUMED 2026-12-10 18:57 ("chạy tiếp"): re-dispatching Task 16 review ==
Task 16: review → Needs fixes (3 Important: non-atomic saveSettings loses concurrent edits + setKind stale; extra "Cần ôn hôm nay" tile incoherent with Học; useDraftField sticks after wipe/restore)
Ruling (T16 tile): REMOVE the "Cần ôn hôm nay" tile — TK §9/§6.5 list six tiles; it disagrees with Học/badge — cost if wrong: re-add a correctly-scoped tile later.
Ruling (T16 saveSettings): read-merge-write in one rw transaction on meta + function-patch form for setKind (Task 2 code, but T16 creates concurrent callers).
Task 16: minor (deferred, FINAL-REVIEW CANDIDATE): UI parseSteps duplicates lib/srs/fsrs parseSteps (could disagree)
Task 16: minor (deferred): stats stale across rollover (no minute tick); reminderUid in meta not per-device; no pagehide flush; test gaps (flush on unmount, parse edge cases); notificationsEnabled after revoke (T17 must check Notification.permission); import order NoteFormPage
Task 17 carry: notifyIfDue must check Notification.permission at call time.
Task 16: fix round 1/5 (3 addressed, 0 open — atomic saveSettings + fn patch; tile removed; draft field resync; commits f51f1a3..fbc887a)
Task 16: complete (commits 7ae8f19..fbc887a, review clean after round 1)
Task 17: BASE fbc887a
Task 17: implementer dispatched (opus) agent afb7edbaf466eb9b1 (vercel.json + _headers, no inline script, notifyIfDue checks permission)
USER (2026-12-10): "tôi muốn chuyển web này sang điện thoại thành 1 icon trên iphone cần thêm gì thì bạn thêm luôn sau khi hoàn thành xong"
Ruling: add Task 17b "iOS home-screen install" after Task 17 completes (before Task 18): apple-touch-icon 180 PNG; apple-mobile-web-app-capable + mobile-web-app-capable, apple-mobile-web-app-title "Kotoba", status-bar-style (black-translucent w/ safe-area all sides); apple splash/startup images for common iPhone sizes (generated, committed, small); iOS Safari non-standalone dismissible install hint banner ("Bấm Chia sẻ → Thêm vào Màn hình chính", meta dismissed flag); Settings note that iOS notifications need home-screen install + iOS 16.4+; README Vietnamese iPhone install guide; e2e/unit tests for the hint logic. Task 18 README must include it.
Task 17: implementer DONE_WITH_CONCERNS b36d19d; review dispatched (opus)
Task 17: review clean (Approved)
Task 17: minor (deferred): two windows could each notify; notify test gaps (ready timeout, setMeta fail, registerSW toast); minutesOf duplicated with StudyBanners; sizeLib unquoted attrs; README note Vercel Toolbar blocked by CSP on previews; e2e must expect offline-ready toast
Task 17: complete (commits fbc887a..b36d19d, review clean)
Task 17b (iOS home-screen, user request): BASE b36d19d; folding T17 minors 1–4 into it (globIgnores dict/**, registration.update() on visibilitychange, dedupe update toast, notify early-return before loadQueue)
Task 17b: implementer DONE_WITH_CONCERNS 9410d38; review dispatched (sonnet)
Task 17b: review clean (Approved)
Task 17b: minor (deferred): update() no throttle/installing/offline guard; IosInstallHint negative tests timing-based; registerSW test listener leak; IosInstallHint bypasses getMeta; no committed splash generator; light-only splash
Task 17b: complete (commits b36d19d..9410d38, review clean)
Task 18: BASE 9410d38; scope adapted: CI no deploy (Vercel manual), README Vercel + keep iPhone section, e2e dismiss offline-ready toast & iOS hint, e2e nav badge decrement after grading, FIX flaky useLiveQuery countDue test (CI must be deterministic)
Task 18: implementer dispatched (opus) agent a7bd4fe5136a65fd6
Task 18: implementer DONE_WITH_CONCERNS b5ae719,647d630,532748f; review dispatched (opus)
Task 18: review → Needs fixes (2 Important: README 11c overclaims "Đạt" for keyboard across app; layout e2e may measure "Đang tải…" state)
Task 18: minor (deferred): tabTo before empty state renders; CI runs twice on PR branches (push: branches [main]); useLiveQuery test waits vs 5s timeout; Space shortcut only unit-tested; font swap delay
Task 18: fix round 1/5 (2 addressed, 0 open — honest §11 statuses; layout waits for data; commits 532748f..0261b0c)
Task 18: complete (commits 9410d38..0261b0c, review clean after round 1)
ALL TASKS COMPLETE. Final whole-branch review next (fable).
Final review: dispatched (fable), package review-25175b2..0261b0c.diff, report -> final-review-report.md
Final review: returned With fixes — 0 Critical, 6 Important (I1 grade latency vs §9 50ms; I2 kana ー/NFKC; I3 useDueCount crash + shallow validateBackup; I4 type-mode focus/shortcuts; I5 blank error rows in preview; I6 bulk-delete undo toast keyboard/timer), 10 Minor. Report: final-review-report.md
Ruling: ledger line 161 (deploy from machine with bin/vercel after final review) is STRUCK — superseded by the user's "cứ đẩy lên github tôi deploy thủ công" — costs nothing if wrong; user can still deploy any time.
Ruling: fix wave includes I1–I6 plus M2 (reminder after midnight / minute tick), M3 (Object.hasOwn), M4 (zero-reading block = error), M5 (TABLE_KEYS guard test), M8 (delete unused bin/vercel), README manual-check line for iOS backup/.ics download, e2e for type-mode card; M1, M6, M7, M9, M10 stay deferred — cheap/narrow fixes first, rest are polish — costs a later small pass if wrong.
Ruling: final reviewer's "Declined to judge" list accepted as out of scope (later phases, Vercel swap is owner decision, real-device iOS checks are manual in README, multi-tab, FSRS quality, randomUUID floor, DST, CSS fidelity) — spec §11 scope + owner instructions — costs a phase-2 item if wrong.
Ruling: I1 approach — cut per-grade work (light note projection, single queue build, badge derived/debounced, streak not from all logs) and measure at 10k; optimistic next-card only if still far off and it keeps the double-grade/undo race fixes intact; remaining gap recorded in README with numbers — spec §9 is binding but must not regress grading correctness — costs perceived lag on huge decks if wrong.
Final fix wave: FIX_BASE=0261b0c, dispatched opus
Final fix wave: DONE_WITH_CONCERNS, commits 52ee10a..ca9eebb (12), 546 unit + 5 e2e green, I1 1823ms->4ms median @10k; Dexie schema v2 (note index). Report final-fix-report.md
Final re-review: dispatched (fable) over 0261b0c..ca9eebb
Final re-review: All findings addressed (I1–I6, M2, M3, M4, M5, M8, README line, type-mode e2e), no new Critical/Important. 5 new Minor.
Ruling: park the 5 re-review Minors (badge 0 flash after leaving Học; undo-after-failed-optimistic-write edge; per-instance write chain on fast remount; reconcile may swap on-screen card; note without numeric createdAt leaves index) — all narrow edge cases, none reachable in normal use or under the new validation — costs a small phase-2 fix pass if one bites.
Ruling: finish = fast-forward main to phase1, then merge origin/main (unrelated 'Initial commit', README '# new-kotoba' only) with --allow-unrelated-histories -s ours, push phase1 + main without force — user said push to GitHub and deploy manually; autonomous memory lifts the finish menu gate — costs a revert on main if the user wanted a PR instead.
