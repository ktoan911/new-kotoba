# Kotoba — Tài khoản bằng mật khẩu, đồng bộ theo tài khoản, AI qua máy chủ

Ngày 15-12-2026 · Nhánh `ktoan911/ai-assistant` · Thay mục "Đồng bộ giữa các máy (Turso)" (tự dán URL/token) và
phần "khóa AI của từng người" của `2026-12-14-kotoba-ai-assistant-design.md`.

## 1. Ý định (lời chủ dự án)

> "tôi muốn thêm tính năng đăng nhập, tách biệt các tập từ giữa các tài khoản nhưng chỉ đăng nhập bằng mật khẩu,
> không cần xác thực gì, có thể tạo tài khoản thoải mái. tất cả các db hiện tại đều thuộc tài khoản có mật khẩu
> <mật khẩu chủ app>" — chọn **dữ liệu theo tài khoản trên mọi máy (đám mây)** — "đưa api key groq lên vercel" — "làm đi".

## 2. Mục tiêu / không làm / phản mục tiêu

**Mục tiêu**
1. Màn **Đăng nhập** chỉ có ô mật khẩu. Mật khẩu có tài khoản → vào. Chưa có → hỏi "Chưa có tài khoản với mật khẩu
   này. Tạo tài khoản mới?" (tránh gõ nhầm thành kho trống). Không email, không xác minh, tạo thoải mái.
2. Mỗi tài khoản một kho từ riêng; đăng nhập ở máy nào cũng thấy đúng kho của mình (đồng bộ qua máy chủ).
3. Dữ liệu đang có trên **mọi máy** thuộc tài khoản `<mật khẩu chủ app>`: đăng nhập bằng mật khẩu đó thì dùng lại kho cũ và
   đẩy lên tài khoản. Mật khẩu khác không thấy kho cũ.
4. AI (Trợ lý, Đặt câu, Nhập vai) dùng **khóa Groq của chủ app** đặt trên Vercel; người dùng không dán khóa; chỉ tài
   khoản đã đăng nhập mới gọi được.
5. Vẫn học được khi mất mạng sau lần đăng nhập đầu (kho cục bộ, đồng bộ khi có mạng).

**Không làm**: đổi mật khẩu, xóa tài khoản trên máy chủ, quên mật khẩu, nhiều thiết bị đăng xuất từ xa, chia sẻ tập
giữa tài khoản.

**Phản mục tiêu**: mật khẩu hay token Turso/Groq nằm trong mã nguồn hoặc bản build (repo công khai); đăng nhập sai một
chữ mà âm thầm mở kho trống; người chưa đăng nhập đốt hạn mức Groq; mất dữ liệu cũ của chủ app.

## 3. Ràng buộc

- Vercel: app Vite tĩnh + **Vercel Functions** trong `api/` (Node, chữ ký Web `export async function POST(request: Request)`).
  Repo GitHub **công khai**: không ghi mật khẩu `<mật khẩu chủ app>` trong mã; dùng biến môi trường.
- Biến môi trường (Production + Preview): `TURSO_URL` (libsql://…), `TURSO_TOKEN`, `ACCOUNT_SECRET` (chuỗi ngẫu
  nhiên dài), `GROQ_API_KEY`, `LEGACY_PASSWORD` (mật khẩu chủ app, chỉ đặt trên Vercel), `AI_DAILY_LIMIT` (tùy chọn, mặc định 30).
- Hợp đồng API cố định ở `src/account/protocol.ts`; tài khoản phía máy ở `src/account/account.ts` (đã viết, có test).
- Đồng bộ dùng lại `SyncEngine` (`src/sync/engine.ts`): chỉ thay `Remote` bằng một remote gọi `/api/sync`.
- CSP: AI và đồng bộ giờ đi `'self'`; bỏ `https://*.turso.io` và `https://api.groq.com` khỏi `connect-src`.
- Kiểm thử không gọi Turso/Groq thật: server dùng `src/test/fakeTurso.ts` và `fetch` giả; e2e mock `/api/*`.
- JS tải đầu < 1 MiB; màn Đăng nhập nhỏ (nằm trong entry).

## 4. Các cách đã cân nhắc

| Cách | Đánh đổi | Chọn |
|---|---|---|
| **A. Hàm Vercel + đồng bộ hiện có** | Kho cục bộ theo tài khoản, chạy offline; máy chủ chỉ là `Remote` có xác thực; ít đổi mã | **Chọn** |
| B. Chỉ online, mọi thao tác gọi máy chủ | Viết lại toàn bộ tầng dữ liệu, mất học offline | Bỏ |
| C. Mỗi tài khoản một CSDL Turso (API nền tảng) | Vẫn cần máy chủ giữ token quản trị, phức tạp, chậm tạo tài khoản | Bỏ |

## 5. Thiết kế

### 5.1 Máy chủ (`api/`)

- `api/_lib/env.ts`: đọc và kiểm biến môi trường; thiếu → 503 `not_configured`.
- `api/_lib/db.ts`: gọi Turso bằng `pipeline` của `src/sync/turso.ts` (dùng lại, `fetch` thuần). Lược đồ (tạo khi cần,
  `CREATE … IF NOT EXISTS`):
  - `kotoba_accounts(id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)`
  - `kotoba_account_records(account TEXT NOT NULL, tbl TEXT NOT NULL, id TEXT NOT NULL, data TEXT, mod INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL, PRIMARY KEY (account, tbl, id))` + chỉ mục `(account, seq)`.
    `seq` toàn cục tăng dần (`MAX(seq)+1`), upsert chỉ khi `mod` mới hơn — y như `tursoRemote`.
  - `kotoba_ai_usage(account TEXT, day TEXT, n INTEGER, PRIMARY KEY (account, day))`
  - `kotoba_login_attempts(ip TEXT, minute INTEGER, n INTEGER, PRIMARY KEY (ip, minute))`
- `api/_lib/auth.ts`: `accountId(password) = base64url(HMAC-SHA256(ACCOUNT_SECRET, NFC(trim(password))))` (Web Crypto);
  `requireAccount(request)` đọc `Authorization: Bearer`, kiểm có trong `kotoba_accounts`, sai → 401.
- `POST /api/account` (`AccountRequest` → `AccountResponse`): kiểm độ dài mật khẩu (400); giới hạn **10 lần/phút mỗi IP**
  (`x-forwarded-for` đầu tiên; 429 kiểu "per minute … try again in Ns"); có tài khoản → 200; chưa có: `create` → tạo,
  200 `created: true`; không `create` → 404. `legacy = password === LEGACY_PASSWORD`. Không bao giờ log mật khẩu.
- `POST /api/sync` (bearer): `init` → tạo bảng; `push` (≤ `SYNC_PUSH_MAX` dòng, kiểm `tbl` ∈ 4 bảng đồng bộ, `id`
  chuỗi, `mod` số) → upsert trong một transaction gắn `account`; `pull` (`after`, `limit` ≤ `SYNC_PULL_MAX`) →
  `{ rows }` chỉ của tài khoản đó.
- `POST /api/ai` (bearer): chỉ chuyển các trường của `AiProxyRequest`, đặt `model = AI_MODEL`, `stream: false`, chặn
  `max_completion_tokens` ≤ 1000; tăng `kotoba_ai_usage` theo ngày UTC, quá `AI_DAILY_LIMIT` → 429
  `"Rate limit reached on requests per day (RPD) for this account: Limit N. Please try again in XhYm."`; gọi Groq bằng
  `GROQ_API_KEY`, trả **nguyên** status và JSON của Groq (lỗi 429 của Groq cũng đi qua nguyên văn).
- Mọi hàm: chỉ POST (khác → 405), body ≤ `BODY_MAX`, JSON sai → 400, lỗi Turso/Groq → 502 `server`.
- Chạy thử trên máy: plugin Vite trong `vite.config.ts` phục vụ `/api/*` bằng chính các handler khi `npm run dev`
  (biến môi trường lấy từ `.env.local`, không commit). `vite preview`/e2e không có `/api` (e2e mock).

### 5.2 Trình duyệt: đăng nhập và kho theo tài khoản

- `src/main.tsx`: chưa đăng nhập → render **LoginScreen** (không mở DB, không đồng bộ). Đã đăng nhập →
  `setDb(createDb(dbNameFor(account)))` rồi render App như cũ. Đăng nhập/đăng xuất xong → `location.reload()` (đặt lại
  mọi trạng thái trong bộ nhớ: Trợ lý, đồng bộ, hoàn tác).
- **LoginScreen** (360 px, sáng/tối): logo 言, "Kotoba", ô **Mật khẩu** (type password, hiện/ẩn), **Đăng nhập**.
  `not_found` → khối "Chưa có tài khoản với mật khẩu này. [Tạo tài khoản mới] [Nhập lại]". Lỗi khác hiện dưới ô.
  Gợi ý nhỏ: "Mật khẩu là tài khoản: ai biết mật khẩu là vào được. Không có cách lấy lại."
- Cài đặt: mục **Tài khoản** thay mục Đồng bộ cũ: "Đã đăng nhập", trạng thái đồng bộ (lần cuối/lỗi), **Đồng bộ ngay**,
  **Đăng xuất** (hỏi xác nhận nếu còn thay đổi chưa đồng bộ; dữ liệu trên máy vẫn giữ để đăng nhập lại nhanh).
- `src/sync/sync.ts`: bỏ URL/token tự dán; remote = `accountRemote(fetch)` gọi `/api/sync` với `authHeader()`. Đồng bộ
  chạy khi đã đăng nhập (mở app, quay lại, có mạng, 2 giây sau thay đổi, 5 phút một lần). Lần đầu của một tài khoản
  trên máy (meta `remote` trong kho trạng thái khác `account:<16 ký tự token>`) → `engine.reset()` rồi đồng bộ: kho cũ
  của `<mật khẩu chủ app>` được đẩy lên hết, máy mới kéo về hết. 401 → đăng xuất và về màn Đăng nhập.
- Xóa toàn bộ dữ liệu: như cũ (đồng bộ xóa cả trên tài khoản), vẫn đăng nhập.
- Trợ lý: bỏ `data_action` `disconnect_sync`, thêm `sign_out` (danger). `open_screen settings` vẫn mở Cài đặt.

### 5.3 AI qua máy chủ

- `src/ai/groq.ts`: gửi tới `/api/ai` với `authHeader()` thay vì `api.groq.com` với khóa; thân giữ nguyên trừ `model`.
  Đọc phản hồi/lỗi như cũ (Groq passthrough). 401 → `not_configured` ("Hãy đăng nhập lại").
- `src/ai/config.ts`: "đã thiết lập AI" = đã đăng nhập (`useAiReady` theo `useAccount`). Bỏ `kotoba.ai` khỏi
  localStorage (xóa khi gặp). Cài đặt › **Trợ lý AI** chỉ còn dòng: "Dùng khóa Groq của máy chủ · mỗi tài khoản 30 lượt
  AI mỗi ngày". Bỏ form dán khóa và bước kiểm tra.
- Thông báo lỗi: "per day … for this account" → "Đã hết lượt AI hôm nay của tài khoản này. Thử lại sau …".

### 5.4 Kiểm thử

- Server: Vitest cho từng handler với `fakeTurso` và `fetch` Groq giả: tạo/đăng nhập/404/400/429 theo IP, legacy,
  push/pull tách tài khoản (A không thấy dòng của B), upsert theo `mod`, 401, AI passthrough + giới hạn ngày + không
  cho đổi `model`, thiếu env → 503.
- Client: LoginScreen (đăng nhập, hỏi tạo, lỗi), main gate, accountRemote với fakeTurso qua handler thật, reset lần
  đầu, 401 → đăng xuất, Cài đặt Tài khoản, AI gọi `/api/ai`.
- e2e: fixture `e2e/fixtures.ts` đăng nhập sẵn (localStorage) và mock `/api/account`, `/api/sync` (bộ nhớ), `/api/ai`;
  mọi spec import `test` từ đó. Spec mới `e2e/login.spec.ts`: màn đăng nhập, hỏi tạo tài khoản, đăng xuất, hai tài
  khoản không thấy tập của nhau (đổi tài khoản trên cùng trình duyệt).

## 6. Hướng dẫn chủ app (README)

Tạo `ACCOUNT_SECRET` (`openssl rand -base64 32`), đặt 5 biến trên Vercel, redeploy; đăng nhập bằng `<mật khẩu chủ app>` trên từng
máy đang có dữ liệu để đẩy lên. Nên tạo khóa Groq mới thay khóa đã lộ trong chat.

## 7. Quyết định (Claude)

- Token = HMAC của mật khẩu: máy chủ không lưu mật khẩu; lộ CSDL không dò ngược được mật khẩu khi không có `ACCOUNT_SECRET`.
- `legacy` do máy chủ báo (so với `LEGACY_PASSWORD`), không so trong mã trình duyệt (repo công khai).
- Đăng xuất giữ kho cục bộ (đăng nhập lại không phải kéo lại); máy dùng chung nên đăng xuất khi xong.
- Giới hạn 30 lượt AI/ngày/tài khoản để một người không dùng hết 100 lượt/ngày của khóa Groq.
- Cài đặt học, khóa trước đây và hoàn tác vẫn theo từng máy, từng tài khoản (nằm trong kho cục bộ của tài khoản).
