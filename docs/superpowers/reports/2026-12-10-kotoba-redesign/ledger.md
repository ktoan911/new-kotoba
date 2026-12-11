# SDD ledger — plan: docs/superpowers/plans/2026-12-10-kotoba-redesign.md
Spec: docs/superpowers/specs/2026-12-10-kotoba-redesign-design.md (fable-approved with 12 changes, applied, commit 2ca5bb0)
Branch: redesign (from main 22b9ead). Plan commit: see git log.
Owner instructions (2026-12-10): "làm luôn đi"; going to sleep — "nếu có câu hỏi nào cần review thì nhờ fable review và chốt… tiếp tục đến khi xong toàn bộ giai đoạn". Fully autonomous. No push to main / no deploy until finish; finish = merge to main + push (same as phase 1).

## Pre-flight scan
| Tasks | Shared file / interface | Finding | Ruling |
|---|---|---|---|
| 1 ↔ 3 | Settings type (studyMode, cardDirection…) | T1 removes UI only; T3 removes fields | consistent |
| 1 ↔ 3 | src/lib/kana + wanakana | T1 keeps if import still uses; T3 deletes | consistent |
| 2 → 3 | splitCards/detectFaceSep/planImport/exportTsv/normalizeFace | T3 consumes exactly T2's names | consistent |
| 3 ↔ spec §5.4 | N5 sample location | spec says public/samples/n5.txt; plan says src/data/n5.tsv via dynamic ?raw import | Ruling: plan wins — lazy chunk is precached, no extra fetch path, offline-safe — cost if wrong: none (location only) |
| 3 ↔ 5 | grade keys / GradeBar | T3 minimal 2-button + keys; T5 redesigns and adds swipe/U/Z/E | consistent (T5 supersedes visuals) |
| 3 → 5,6 | showBackFirst setting | produced T3, consumed T5/T6 | consistent |
| 4 → 5,6,8,9 | tokens/classes/Icon | T4 keeps aliases for old vars; T9 removes leftovers | consistent |
| 5 → 6 | DoneScreen link #/flashcards before route exists | plain link; T6 adds route | consistent |
| 5 → 8 | Flashcard cardRef/corner | produced T5, consumed T8 | consistent |
| 6 ↔ 9 | Kho từ deck row "Lật thẻ" action | T6 adds action, T9 restyles | consistent |
| 7 → 8 | loadKanjiDict/lookupKanji/kanjiIn | names match | consistent |
| 7 ↔ vite.config | precache of data/kanji.json | globIgnores has dict/**, splash/** only; data/ precached | consistent |
| 3,5,6,8,9 → 10 | e2e specs | each task updates its specs; T10 completes coverage | consistent |
Per-task self-consistency: T1 ✓ (tests→nav/routes); T2 ✓ (pure lib, tests match signatures); T3 ✓ large (data+UI switch) — files created (legacy.ts, upgrade.test.ts, n5.tsv) vs touched consistent; T4 ✓; T5 ✓; T6 ✓ (BrowsePage + db/browse.ts + lib/shuffle.ts — shuffle.ts not in Files list → Ruling: allowed, named in Interfaces — cost none); T7 ✓ (network needed in Docker for download; fallback local path arg); T8 ✓; T9 ✓; T10 ✓.
Ruling: models — T1 sonnet, T2 sonnet, T3 opus, T4 opus, T5 opus, T6 sonnet, T7 opus, T8 opus, T9 opus, T10 sonnet; reviewers opus (T3/T5/T8 fable-level risk → opus is fine; final review fable) — cost if wrong: extra fix rounds.

## Log
Task 1: dispatched (sonnet), BASE=54692f3
Task 1: DONE 84a2a52 (541 unit, e2e 4/4). Concerns: StudyFilters held Kiểu ôn/Chiều thẻ (removed); leech toggle moved to 'Thẻ hay quên'.
Task 1: review — spec ❌ (DoneScreen still links "Luyện tập tự do" → /practice; test asserts it). Important ×1.
Task 1: minor (deferred): useStudySession.ts:148 comment "flipped or typed state"
Task 1: minor (deferred): StudyPage passes showHanviet though control removed (Task 3 removes field)
Task 1: minor (deferred): db/study.ts typedAnswer option, providers.ts LookupEntry leftovers (Task 3 cleanup)
Task 1: fix round 1/5 (1 addressed, 0 open — dead practice link; commits 84a2a52..adbf7b7)
Task 1: complete (commits 54692f3..adbf7b7, review clean after round 1)
Task 2: dispatched (sonnet), BASE=adbf7b7
Task 2: DONE 01a6a0f (36 lib tests, 577 total). TDD deviation: tests written after impl (no RED). Choices: source trimmed; quotes protect card sep; empty extra tab cells dropped; unclosed quote swallows rest.
Task 2: review — spec ✅, Approved, 0 Critical/Important.
Task 2: minor (deferred, FINAL-REVIEW CANDIDATE): split.ts:401 line counting rescans from start → O(n²) on 20k-line files
Task 2: minor (deferred, FINAL-REVIEW CANDIDATE): split.ts:310 quote after leading newline under semicolon card sep not recognized (cellStart false) → `a\tb;\n"c;d"\te` mis-splits
Task 2: minor (deferred): cutRecords vs tabCells cellStart inconsistency after closing quote; detectFaceSep counts physical lines; unclosed quote swallows rest (UI warning?); missing tests (comma multi-line, CRLF in quotes, trailing tab, empty middle cell)
Task 2: complete (commits adbf7b7..01a6a0f, review clean)
Task 3: dispatched (opus), BASE=01a6a0f
Task 3: DONE_WITH_CONCERNS a613767..7f7df1c (434 unit, e2e 4/4, 136.3KB). Only HEAD green (intermediate commits don't typecheck — accepted: Note type change is atomic). README phase-1 decisions history marked superseded; full rewrite in T10.
Ruling: T3 intermediate commits a613767..d4d1077 not individually green — accepted; Note type change is atomic and only HEAD is a usable state — cost if wrong: bisect over those 3 commits fails to build.
Task 3: review — spec ❌ (versionchange→close→reload handler missing in main.tsx). Important ×1.
Task 3: minor (deferred, FINAL-REVIEW CANDIDATE): ImportPage stale `existing` after switching target deck (dexie-react-hooks keeps previous result) → brief window where dupes show "Mới" and import as duplicates — carry into Task 9 (import restyle)
Task 3: minor (deferred, FINAL-REVIEW CANDIDATE): legacy.ts toCard copies fsrs unvalidated → malformed phase-1 card would break buildQueue; replace with createEmptyCard when invalid
Task 3: minor (deferred): logs of dropped orphan cards dangle (harmless); exampleLine with empty jp yields "— vi"; kanjiReadings notes repeat readings on back (reading line + "Cách đọc:" meaning); upgrade test checks dropped stores only via d.tables
Task 3: note for T10 README: a tab still running phase-1 JS during the v3 upgrade gets VersionError (Dexie default closes it) — tell users to reload old tabs / reopen app after update.
Task 3: fix round 1/5 (1 addressed, 0 open — versionchange reload handler; commits 7f7df1c..dc27b01)
Task 3: minor (deferred): main.tsx wiring of installReloadOnVersionChange untested; STORES_V3 exported for test only
Task 3: complete (commits 01a6a0f..dc27b01, review clean after round 1)
Task 4: dispatched (opus), BASE=dc27b01
Task 4: DONE 0ff4150 (457 unit, e2e 4/4, 137.3KB). Removed old nav/ink vars (no aliases needed; var() declared test added). --color-accent-strong added for amber text; dark on-primary is dark text.
Ruling: regenerate public/icons/* (favicon, PWA 192/512, maskable, apple-touch 180) with the new 言 logo mark in Task 9 — icons are what the user sees on the iPhone home screen; old こ mark mismatches — cost if wrong: small asset churn.
Task 4: review — spec ✅, Approved.
Task 4: minor (deferred → carry to T9): AboutPage credits Klee One/Zen Kaku (stale); delete alias block tokens.css ~121-137 with study.css users; .nav-icon missing from reduced-motion transform override; add contrast pairs (link on info/warning bg, muted on primary-soft, white on statusbar); var() coverage test scans any css not tokens.css
Task 4: complete (commits dc27b01..0ff4150, review clean)
Task 5: dispatched (opus), BASE=0ff4150
Task 5: DONE_WITH_CONCERNS 54f2d41 (479 unit, e2e 6, study 9/9 x3). Concerns: 350ms same-grade guard (grading before flip allowed); mouse drag over text selects (no swipe) — touch swipe anywhere; Flashcard autoFocus prop; Ôn chip = review+learning; CardFront/CardBack kept for note-form preview.
Ruling (T5 concerns): accept all five — same-grade 350ms guard protects the unseen next card (Review Focus 5); mouse-drag selects text so desktop kanji lookup works, touch swipe intact — cost if wrong: desktop users swipe via buttons/keys only.
Controller visual check: 360px study card is short when banners show → carry to T9: let card grow to fill available height (min ~55vh on phones).
Task 5: review — spec ❌ (no-flip-while-selected checked too late), Important ×2 (second touch strands card mid-drag; selection check at click time is dead in real browsers).
Task 5: minor (deferred → carry to T9): phase never returns to 'rest' after spring-back → .is-returning z-index:2 card shadow over grade bar
Task 5: minor (deferred): exclusive-path swipe flies out then pops back; 350ms guard can drop a quick flick on next card (exempt swipes?); swipe grade waits for 220ms fling (U during fling undoes previous); live region recreated per card (unreliable SR announce) → persistent page-level region; touch-action pan-y blocks pinch-zoom; test gaps (touch pointerType, pointercancel, slow drag negative)
Task 5: carry → T8: KanjiSheet must be modal (or block card pointer) so a tap while sheet open never flips/grades.
Task 5: fix round 1/5 (3 addressed, 0 open — second finger, selection-at-press, spring-back rest; commits 54f2d41..4a6b3ff)
Task 5: minor (deferred): selectedAtPress can stay stale after a drag/release outside (swallows one keyboard-click flip)
Ruling: remove the `e.detail > 1` click skip in Flashcard (carried into Task 6) — owner explicitly wants "lật đi lật lại"; a fast double tap must flip twice; word selection is covered by drag-select + 漢 button — cost if wrong: double-click on a word flips the card once.
Task 5: complete (commits 0ff4150..4a6b3ff, review clean after round 1)
Task 6: dispatched (sonnet), BASE=4a6b3ff
Task 6: DONE 84c0230 (500 unit, e2e 8/8). Left=next, right=prev. Removed detail>1 skip. shortcuts.ts extracted. Concern: live query reshuffles on note change while shuffled; no wrap at ends. TDD not RED-first.
Task 6: review — spec ✅, Approved.
Task 6: minor (deferred, FINAL-REVIEW CANDIDATE): BrowsePage reshuffles on any liveQuery emission while shuffled (user silently moved to another card) → keep shuffled id order in state
Task 6: minor (deferred): aria-label on <p> counter not announced; Flashcard doc comment wording; e2e hard-codes 15 sample size
Task 6: complete (commits 4a6b3ff..84c0230, review clean)
Task 7: dispatched (opus), BASE=84c0230
Task 7: DONE_WITH_CONCERNS f77bf90 (542 unit). 6,359 entries; jōyō HV 2,136/2,136 with 8 overrides; kanji.json 569KB/189KB gz precached; NFC-normalized 534 decomposed readings. Concerns: 込→vào (kokuji, not a KANJIDIC2 reading); +4 non-JIS jōyō; 畑 'đèn' left.
Task 7: review — spec ✅, Approved. Controller verified data/kanji.json in dist/sw.js precache; no <base> in index.html.
Ruling: accept 込→vào and the 4 non-JIS jōyō additions (documented); 畑 "đèn" is wrong → add override 畑 điền + scan grade 1–8 kokuji, carried into Task 8 — cost if wrong: one wrong reading shown.
Task 7: complete (commits 84c0230..f77bf90, review clean)
Task 8: dispatched (opus), BASE=f77bf90
Task 8: DONE_WITH_CONCERNS 3fe47c9 (畑 điền) + b7f838b (559 unit, e2e 10/10 incl kanji online+offline, 141.4KB). Concerns: 匂 'cái' left; chip Enter via keyboard drops focus to body; touch path untested on device; one-off unit flake hardened. Extra file SelectionChip.tsx.

## PAUSED (2026-12-11, owner: "dừng đi lưu tiến trình lại mai chạy tiếp")
State: Tasks 1–7 complete and reviewed. Task 8 implemented and committed (3fe47c9, b7f838b; HEAD b7f838b) — its task REVIEW was interrupted (reviewer stopped, no verdict).
Resume steps:
1. `git log --oneline -3` must show b7f838b at HEAD of `redesign` (pushed to origin/redesign).
2. Re-run Task 8 review: package `review-f77bf90..b7f838b.diff` already exists in this workspace; dispatch reviewer (opus) with task-8-brief.md, task-8-report.md, global-constraints.md, reviewer-instructions.md; focus: selection hook, modality (card must not flip/grade while sheet open), focus mgmt, loading/error, flake hardening. Then fix loop as needed.
3. Task 9 (opus): restyle remaining screens. CARRY into its dispatch: regenerate public/icons/* with the new 言 logo (Ruling above); delete token alias block (tokens.css ~121-137) + study.css users; .nav-icon reduced-motion; extra contrast pairs; ImportPage stale `existing` after deck switch (T3 minor); study card should grow to fill height on phones (controller visual check); base.css ~890 lines may be split per component.
4. Task 10 (sonnet): e2e full path, README rewrite (decisions in spec §7, DB v3 rollback warning, phase-1 tab VersionError note, KANJIDIC2 attribution, manual checks incl iOS swipe/selection), final checks.
5. Final whole-branch review (fable) over 22b9ead..HEAD with FINAL-REVIEW CANDIDATE minors; one fix wave; re-review; merge to main (no force) + push; Rulings list; delete workspace (archive ledger to docs/superpowers/reports/2026-12-10-kotoba-redesign/ first).
RESUMED (2026-12-11, owner: 'tiếp đi'). Re-dispatching Task 8 review (opus).
Task 8: review — spec ✅, Important ×1 (touch: chip unmounts via setTimeout(0) before tap's click → click lands on "Lật thẻ" under docked chip → flips).
Task 8: minor (deferred, FINAL-REVIEW CANDIDATE): chip test flake hardening not proven deterministic; absence asserted with fixed 50ms sleeps
Task 8: minor (deferred): keyboard Enter on chip drops focus to body; focus lost after "Thử lại"; entries without Hán Việt show no line (add "Chưa có âm Hán Việt"); coarse detection uses device primary pointer not gesture pointerType; 匂 shows CÁI (belongs to 匄) — owner decision
Task 8: fix round 1/5 (1 addressed, 0 open — touch chip held 600ms until late click; commits b7f838b..0a756a1)
Task 8: minor (deferred): stale chip up to 600ms after a press that ends without click
Task 8: complete (commits f77bf90..0a756a1, review clean after round 1)
Task 9: dispatched (opus), BASE=0a756a1
Task 9: DONE_WITH_CONCERNS bed4cd5..00b7b5d (578 unit, e2e 11/11, 142KB). All 8 carries done. Concerns: icons heavier (pwa-512 111KB, maskable 87KB); bulk bar scrolls sideways at 360 (Xóa off-screen); note form title 'Thêm từ' vs button 'Thêm thẻ'. Controller looked at 360 decks + apple icon: good.
Task 9: review — spec ✅ (all 8 carries verified), Important ×1 (bulk bar at 360: Xóa/Chuyển tập/Học lại hidden behind sideways scroll).
Task 9: minor (deferred, FINAL-REVIEW CANDIDATE): icon PNGs heavy (pwa-512 111KB, maskable 87KB precached) → pngquant once
Task 9: minor (deferred, FINAL-REVIEW CANDIDATE): SettingsPage.test.tsx:166 checkbox query vacuous after role=switch
Task 9: minor (deferred): note form title "Thêm từ" vs button "Thêm thẻ"; unclosedQuoteLine count heuristic (false pos/neg) → splitter should report inQuotes at EOF; phone table header shows TẬP when column hidden; drop-zone dragleave flicker; next-review not a chip; white initial on amber tile 3.4:1 (decorative)
Task 9: fix round 1/5 (1 addressed, 0 open — bulk bar pinned Xóa + ⋯ Menu; commits 00b7b5d..401d741)
Task 9: complete (commits 0a756a1..401d741, review clean after round 1)
Ruling: Task 10 also takes these cheap deferred minors — compress icon PNGs (pngquant via throwaway docker image, no dependency), fix vacuous SettingsPage.test.tsx:166 query, rename note-form title "Thêm từ"→"Thêm thẻ" (and "Sửa từ"→"Sửa thẻ"), hide TẬP header when column hidden, README note on phase-1 tabs (VersionError → reopen app) — they are small and user-visible — cost if wrong: minor churn.
Task 10: dispatched (sonnet), BASE=401d741
Task 10: DONE_WITH_CONCERNS 63e2160 (579 unit, e2e 39/39 repeat-each=3, 142.2KB; icons pwa-512 7.4KB, maskable 12.5KB). Concerns: Lighthouse numbers from phase 1 (labelled); hidden TẬP header untested; maskable 16-colour palette (controller looked: fine).
Task 10: review — spec ❌ (README Quyết định keeps stale phase-1 entries: README:346 cards-per-note/practice, :408 JSON perf import + chiều thẻ, :414 legacy validateBackup fields), Important ×2 (stale entries; §10 provider section centred on removed mnemonic).
Task 10: minor (deferred): README long (69KB) — consider moving decision log to docs/ (owner convention keeps it in README; not moved)
Task 10: minor (deferred, FINAL-REVIEW CANDIDATE): perf/grade-latency.spec.ts looks for region 'Thẻ đang học' (gone since T5) → perf script stale; re-target and re-measure grading latency at 10k (spec §9 <50ms)
Task 10: fix round 1/5 — re-review: both findings addressed, no new issues
Task 10: complete (commits 401d741..31d1e9c, review clean)
Final review: dispatched (fable) over 22b9ead..31d1e9c; packages final-code.diff / final-css.diff / final-tests.diff (data files excluded)
Final review: With fixes — 0 Critical, 3 Important (I1 CSV/tab quoting, I2 back face lang=ja, I3 no real-browser v2→v3 upgrade e2e), 10 Minor. Report: final-review-report.md
Ruling: fix wave scope = I1, I2, I3, M1 (perf spec), M2 (O(n²) lines), M3 (semicolon quote), M4 (legacy fsrs validation), M5 (N5 sample on import page overwriting), M9 (leftover "từ" copy) + skip Anki `#key:value` header lines — all cheap and user-visible — cost if wrong: one extra agent round
Ruling: leave M6 (匂 CÁI, data as published, override list exists), M7 (browse reshuffle needs cross-tab edit), M8 (upgrade in-memory, fine at 10k), M10 (applyImport per-row reads, import <10k is one-off) — cost if wrong: small, user-visible only in edge cases, fixable later
Ruling: declined-to-judge items accepted as-is (Shift-JIS, newline separators, unquoted multi-line Quizlet, FSRS learning steps, Enter on free flip, raw kun notation, no import undo, upgrade progress UI, extra dropped fields, orphan deckId, v2 backup referential integrity, device swipe test, Lighthouse, non-typechecking T3 intermediates) except Anki header lines (added to fix wave) — cost if wrong: owner sees an edge-case quirk and asks for it
Final fix wave: DONE commits 6685ffd..b9a9bc5 (7); unit 591, e2e 14, perf 10k median 6 ms
Final fix wave re-review: all findings addressed, no new Critical/Important. Verified by controller: lint, typecheck, unit 591/591, build, size 142.4 KB, e2e 14/14.
Ruling: park re-review residual minors — NoteFormPage not-found body still says "Từ này có thể đã bị xóa."; split.ts line counter still O(n²) for one very long line split by ; or custom separator; Kho từ/import-preview backs not lang-tagged; legacy↔backup circular import (benign) — no second fix wave per process — cost if wrong: one stray "từ", slow import of a pathological single-line file, Chinese glyph shapes in list views only
Finish: merge redesign → main (ff), push; ledger archived to docs/superpowers/reports/2026-12-10-kotoba-redesign/
