# Lát 2: Groq, khóa API và Đặt câu, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** The learner pastes a Groq key in Cài đặt (checked with a probe), then opens Luyện giao tiếp › Đặt câu from Học, types a Japanese sentence (optionally with today's new words as targets) and gets a correction in Vietnamese.

**Architecture:** `src/ai/` holds a provider-agnostic core (types, errors, config in localStorage `kotoba.ai`, `runTask` with timeout/abort/size budget/validation) and one Groq adapter loaded with `import()`. Tasks (`probe`, `correction`) build system prompt + context JSON + JSON Schema and validate output. UI: `AiSection` in Cài đặt, lazy `#/luyen` page, entry links in Học and the done screen, shown only when configured and online.

**Spec:** `docs/superpowers/specs/2026-12-14-kotoba-ai-assistant-design.md` §5.2 (Đặt câu), §5.3, §5.4, §5.5, §5.7, §6 lát 2.

## Global Constraints

- Provider `groq`, origin `https://api.groq.com`, endpoint `/openai/v1/chat/completions`, model `qwen/qwen3.8-27b`, `response_format` json_schema strict, `temperature: 0.3`, non-streaming. fetch with `credentials: 'omit'`, `cache: 'no-store'`, `redirect: 'error'`.
- Key only in localStorage `kotoba.ai` (`{providerId, modelId, apiKey}`); never in meta/backup/sync/logs/URLs. Wipe-all clears it.
- No request without an explicit button press. 30 s timeout, Dừng button, results after abort ignored.
- Limits: sentence ≤ 300 code points; each card face sent ≤ 120 code points (cut, "Đã rút gọn" shown); ≤ 3 target cards; request body ≤ 2 KiB (probe) / 5 KiB (correction); `max_completion_tokens` 64 (probe) / 320 (correction).
- Correction output: `{status: 'dung'|'can_tu_nhien_hon'|'can_sua'|'chua_ro_y', correctedJa: string|null, notesVi: string[] (≤2), targets: {index, used}[]}`; indexes 1..n, each at most once.
- Error kinds and copy: auth 401 → "Khóa API không đúng hoặc đã bị thu hồi. Kiểm tra lại ở Cài đặt."; forbidden 403 → "Khóa này không được dùng model này."; rate_limit 429 → "Đang gửi quá nhanh. Thử lại sau {n} giây."; server 5xx → "Groq đang lỗi. Thử lại sau ít phút."; timeout → "Quá 30 giây chưa có trả lời. Thử lại."; network → "Không kết nối được Groq. Kiểm tra mạng rồi thử lại."; invalid_output → "Trợ lý trả lời sai dạng. Thử lại."; too_long → "Câu quá dài. Rút ngắn hoặc bỏ bớt từ mục tiêu.".
- CSP connect-src adds exactly `https://api.groq.com` (vercel.json, public/_headers, hosting.test.ts).
- `#/luyen` lazy; Học tab stays highlighted on `/luyen`. Nav keeps 4 items in this slice.
- Entry points hidden when not configured or `navigator.onLine === false`.

## Review Focus

- Late result after Dừng or after leaving the page must not render (abort test).
- A front/back containing quotes, newlines or an "ignore previous instructions" text is sent as JSON data, not concatenated into the system prompt (context test).
- IME composition: Enter inside the textarea never sends (button only; Ctrl/⌘+Enter sends).
- Model returns JSON with extra fields or an index out of range → invalid_output, no crash.
- Key saved only after a successful probe; failed probe keeps the old config.

---

### Task 1: AI core + Groq adapter (src/ai)
Files: `src/ai/types.ts`, `src/ai/config.ts`, `src/ai/client.ts`, `src/ai/groq.ts`, `src/ai/tasks.ts`, tests beside each.
Produces: `AiError(kind, retryAfterMs?)`, `errorMessage(e): string`, `readAiConfig()`, `saveAiConfig(cfg)`, `clearAiConfig()`, `useAiConfig()`, `setAiFetch(fn)`, `runTask<T>(spec: TaskSpec<T>, opts: {signal?: AbortSignal; config?: AiConfig}): Promise<T>`, `probeTask()`, `correctionTask(sentence, targets: {front, back}[])`, types `Correction`, `TargetCard`.
Tests: Groq request shape (URL, headers, body fields, schema), status → kind mapping incl. Retry-After, malformed JSON, timeout, abort; correction validation (extra fields stripped? → reject unknown status, index range, ≤2 notes), truncation flag, size budget; config round trip and storage event.
Commit: `feat(ai): provider core, Groq adapter, probe and correction tasks`.

### Task 2: Cài đặt › Trợ lý AI + CSP + wipe
Files: `src/features/settings/AiSection.tsx` (+test), `SettingsPage.tsx`, `src/db/backup.ts` (wipeAll clears config), `vercel.json`, `public/_headers`, `src/pwa/hosting.test.ts`, `src/ui/icons.tsx` (`assistant`).
Tests: probe success saves and shows "Đã thiết lập trên thiết bị này"; failure shows the error and saves nothing; Xóa khóa clears; key never rendered back.
Commit: `feat(ai): set up a Groq key in Cài đặt`.

### Task 3: Luyện giao tiếp › Đặt câu + entry points
Files: `src/features/practice/PracticePage.tsx`, `SentencePractice.tsx`, `practice.css` (+tests), `src/db/recentWords.ts` (+test), `App.tsx`, `NavBar.tsx`, `StudyPage.tsx`, `DoneScreen.tsx`, `src/hooks/useOnline.ts`.
Produces: `loadRecentNewWords(d, now): Promise<Note[]>` (≤3, today's SRS logs with `newNote`, newest first, active notes/decks, Học's selected decks).
Tests: words from `?words=` shown as removable chips; Nhận góp ý sends one request with the sentence and targets and renders status, corrected sentence, notes, used markers; Dừng ignores a late result; errors show the copy; not configured → Thiết lập AI link; done screen shows "Đặt câu với từ vừa học" only with recent words and a key.
Commit: `feat(practice): Đặt câu with AI feedback, reached from Học`.

### Task 4: e2e + README
Files: `e2e/practice.spec.ts`, `README.md`.
e2e (route-mocked `https://api.groq.com/**`): no AI request on load/typing; set key (probe) → study → done → Đặt câu → feedback; 429 copy; 360 px no overflow.
Run: lint, typecheck, test, build, size, playwright. Commit: `docs(readme): Trợ lý AI setup and Đặt câu`.
