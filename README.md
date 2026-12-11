# Kotoba mỗi ngày

Ứng dụng web học từ vựng tiếng Nhật theo lặp lại ngắt quãng, cho người Việt, chạy hoàn toàn trong trình duyệt.

- Thẻ hai mặt (mặt trước, mặt sau) như Quizlet: dán văn bản hoặc chọn tệp `.txt/.csv/.tsv`, chọn dấu ngăn giữa hai mặt và giữa các thẻ, xem trước rồi nhập.
- Học mỗi ngày 5–15 phút với lịch ôn FSRS (ts-fsrs): lật thẻ, chấm "Chưa thuộc" / "Đã thuộc", hoàn tác nhiều lần, phím tắt.
- Kho từ nhiều tập (tập con "N3 › Bài 5"), bảng thẻ lọc/sắp xếp/thao tác hàng loạt, form sửa thẻ, xuất tập ra `.tsv`.
- Thống kê cơ bản, sao lưu/khôi phục, file nhắc học `.ics`, thông báo cục bộ.
- PWA: cài lên màn hình chính điện thoại, học được khi không có mạng.

Không AI, không máy chủ, không tài khoản, không API key: mọi dữ liệu nằm trong trình duyệt của bạn. Đây là **giai đoạn 1** (bản dùng được hằng ngày) trong `docs/requirements.md` §11; thiết kế ở `docs/superpowers/specs/2026-12-09-kotoba-phase1-design.md`.

## Chạy dự án

Máy phát triển không cài Node; mọi lệnh chạy qua Docker bằng hai script:

- `bin/n <lệnh>`: chạy trong image `node:22`, thư mục dự án gắn vào `/app`.
- `bin/e2e [tham số Playwright]`: chạy `npm run build && npx playwright test` trong `mcr.microsoft.com/playwright:v1.65.2-noble` (đúng phiên bản `@playwright/test`).

```
bin/n npm install      # cài phụ thuộc
bin/n npm run dev      # chạy thử tại http://localhost:5173
bin/n npm test         # kiểm thử đơn vị (Vitest, TZ=Asia/Ho_Chi_Minh)
bin/n npm run lint
bin/n npm run typecheck
bin/n npm run build    # ra thư mục dist/
bin/n npm run size     # JS tải lần đầu (gzip) phải < 1 MiB, chạy sau build
bin/e2e                # build + Playwright (Chromium)
bin/e2e import         # chỉ chạy e2e/import.spec.ts
bin/e2e --config playwright.perf.config.ts   # đo độ trễ chấm điểm với 10.000 từ (không chạy trong CI)
```

Nếu máy đã có Node 22 thì dùng thẳng npm, không cần Docker:

```
npm ci
npm run dev
npm test && npm run lint && npm run typecheck
npm run build && npm run size
npx playwright install --with-deps chromium   # lần đầu
npx playwright test                            # cần build trước; tự chạy `vite preview` ở cổng 4173
```

Bộ kiểm tra đầy đủ trước khi commit (CI chạy đúng các bước này):

```
bin/n npm run lint && bin/n npm run typecheck && bin/n npm test && bin/n npm run build && bin/n npm run size && bin/e2e
```

## Cấu trúc mã

```
bin/                 n (node:22), e2e (Playwright)
src/
  main.tsx, App.tsx  điểm vào, router (HashRouter), route nặng tách bằng React.lazy
  db/                Dexie: schema (db.ts), kiểu (types.ts), notes, study (chấm, hoàn tác, hàng đợi),
                     decks, importService, backup, settings, statsService
  lib/               logic thuần, không import Dexie/React/db (có Vitest cạnh từng file)
    srs/             fsrs.ts (bọc ts-fsrs), day.ts (mốc 4:00), queue.ts (hàng đợi, giới hạn), format.ts
    flashImport/     split (tách thẻ, đoán dấu ngăn), plan (Mới/Cập nhật/Trùng/Thiếu mặt), tsv (xuất tập)
    kanji/           dict.ts (tải lười data/kanji.json, tách kanji, tra tối đa 12 chữ)
    ics.ts, stats.ts, providers.ts (§10), speech.ts, decks.ts, format.ts, ids.ts …
  data/              n5.tsv (bộ mẫu 15 thẻ, đóng gói vào mã bằng `?raw`)
  features/          màn hình: study, deck, import, stats, settings, backup, about, layout
  hooks/             useLiveQuery (truy vấn sống Dexie, huy hiệu số thẻ), useHasVoice
  ui/                Dialog, Toast, Button, Banner, Chart (SVG), ErrorBoundary
  pwa/               đăng ký service worker, thông báo cục bộ, nhận dạng iOS, kiểm tra header hosting
  styles/            tokens.css (màu, theme sáng/tối), base.css, buttons.css, nav.css, dialog.css, toast.css, forms.css, fonts.ts
scripts/             size.mjs (ngân sách JS), sizeLib.mjs, build-kanji.mjs + hanviet-overrides.json (dữ liệu Hán tự)
public/              icons/, splash/, data/ (kanji.json, LICENSE-kanji.txt),
                     _headers, robots.txt
e2e/                 Playwright: study, import, layout (360 px), offline
.github/workflows/   ci.yml
vercel.json          cấu hình build và header cho Vercel
docs/                yêu cầu gốc và thiết kế giai đoạn 1
```

## Định dạng nhập

Vào **Cài đặt → Nhập thẻ** (hoặc `#/import`): dán văn bản, hoặc chọn tệp `.txt`, `.csv`, `.tsv` (UTF-8), hoặc bấm **Dùng bộ mẫu N5** (15 thẻ, vào tập "Mẫu N5"). Mỗi thẻ có hai mặt:

- **Giữa mặt trước và mặt sau**: Tab, dấu phẩy, gạch ngang ` - ` (có dấu cách hai bên) hoặc dấu tùy chỉnh. App tự đoán theo văn bản cho tới khi bạn chọn. Chỉ dấu ngăn **đầu tiên** của mỗi thẻ tách hai mặt; phần sau đó (kể cả dấu phẩy khác) thuộc mặt sau.
- **Giữa các thẻ**: xuống dòng, chấm phẩy hoặc dấu tùy chỉnh.
- **Đổi mặt trước/sau** khi văn bản ghi nghĩa trước, chữ Nhật sau.
- Ô có ngoặc kép kiểu RFC 4180 (`"…"`, `""` là một dấu ngoặc) giữ được Tab, xuống dòng và dấu ngăn bên trong, như tệp Quizlet, Anki hay bảng tính xuất ra.

```
学生	がくせい · học sinh, sinh viên
先生 - せんせい · giáo viên
"毎日
まいにち"	"mỗi ngày
(xuống dòng trong một mặt)"
```

Xem trước ghi rõ từng thẻ: **Mới**, **Cập nhật** (cùng mặt trước, mặt sau khác: thay mặt sau, giữ tiến độ học), **Trùng** (giống hệt, bỏ qua) và **Thiếu mặt** (bỏ qua, có số dòng). Khóa chống trùng là mặt trước trong tập đích, so sau khi chuẩn hóa (NFC, bỏ khoảng trắng thừa). Nhập vào tập có sẵn (`?deck=<id>` chọn sẵn tập đó) hoặc tập mới; mọi thẻ ghi trong một giao dịch, lỗi giữa chừng thì không ghi gì.

Xuất tập: Kho từ → menu của tập → **Xuất (.tsv)**: mặt trước, Tab, mặt sau, ngoặc kép khi cần; nhập lại được y nguyên. Tệp sao lưu (`.json`) khôi phục ở Cài đặt → Khôi phục, không ở trang nhập.

## Dữ liệu và sao lưu

- **Mọi dữ liệu nằm trong trình duyệt này** (IndexedDB), không gửi lên máy chủ nào. Trình duyệt khác, máy khác, chế độ ẩn danh hay app đã cài trên iPhone đều có kho riêng.
- Xóa dữ liệu trang web của trình duyệt (hoặc iOS dọn bộ nhớ của trang lâu không mở) là **mất hết**. App xin `navigator.storage.persist()` sau lần nhập đầu tiên, nhưng đó không phải bảo đảm.
- **Hãy sao lưu thường xuyên**: Cài đặt → Sao lưu tải về file JSON (định dạng 2) chứa mọi tập, thẻ, lịch ôn, lịch sử ôn và cài đặt. App nhắc khi đã hơn 14 ngày chưa sao lưu. File sao lưu giai đoạn 1 (định dạng 1) vẫn khôi phục được: app chuyển sang thẻ hai mặt giống như khi nâng cấp kho dữ liệu.
- **Khôi phục thay toàn bộ dữ liệu hiện tại** bằng nội dung file (không trộn). App kiểm tra file trước; file sai cấu trúc thì không đổi gì. Muốn chuyển dữ liệu sang máy/trình duyệt khác: sao lưu ở máy cũ, khôi phục ở máy mới.
- Muốn chia sẻ một tập cho người khác (không kèm tiến độ): Kho từ → menu của tập → Xuất (.tsv).
- **Nâng cấp lên thẻ hai mặt (kho dữ liệu phiên bản 3).** Lần đầu mở bản giai đoạn 1.5, app tự chuyển dữ liệu cũ, không mất tiến độ: mặt trước là từ; mặt sau là các dòng cách đọc (bỏ nếu giống từ), Hán Việt, nghĩa, câu ví dụ `câu (cách đọc) — nghĩa`, `Mẹo: …`, `Âm giống: …`; `jlpt` thành nhãn (vd `N5`); ảnh cũ giữ và hiện dưới mặt sau. Mỗi từ giữ **một** thẻ: thẻ Nhận ra nếu đã ôn, không thì thẻ đã ôn nhiều nhất; lịch sử ôn của các thẻ bỏ đi chuyển sang thẻ được giữ. Câu chuyện chữ Hán và cặp từ dễ nhầm bị bỏ.
- **Cảnh báo khi quay lại bản cũ:** sau khi đã mở bản giai đoạn 1.5 (kho dữ liệu phiên bản 3), quay Vercel về bản giai đoạn 1 sẽ **không mở được dữ liệu** (trình duyệt không cho mở kho mới hơn bằng mã cũ). Muốn quay lại thì triển khai lại bản 1.5 (dữ liệu vẫn còn nguyên), đừng xóa dữ liệu trang. Nên sao lưu trước khi cập nhật.

## Dữ liệu Hán tự

Dữ liệu Hán tự: [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © EDRDG, giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) ([giấy phép của EDRDG](https://www.edrdg.org/edrdg/licence.html)). Tệp đã biến đổi `public/data/kanji.json` vẫn theo CC BY-SA 4.0 (xem `public/data/LICENSE-kanji.txt`).

- `public/data/kanji.json` (được commit) có mọi chữ JIS X 0208 của KANJIDIC2 cùng các chữ thường dụng nằm ngoài JIS X 0208 (𠮟 剝 塡 頰): 6.359 chữ, ~556 KB, ~185 KB gzip. Mỗi chữ: `[hánViệt[], on[], kun[], nghĩaTiếngAnh[], sốNét]`; âm Hán Việt tối đa 3, chữ thường.
- Tạo lại (cần mạng): `bin/n node scripts/build-kanji.mjs`, hoặc tải `kanjidic2.xml.gz` trước rồi `bin/n node scripts/build-kanji.mjs đường/dẫn/kanjidic2.xml.gz` (tệp phải nằm trong thư mục dự án vì Docker chỉ gắn thư mục này; đừng commit tệp XML). Script báo số chữ có âm Hán Việt và **thất bại** nếu ít hơn 2.100 chữ thường dụng có âm.
- `scripts/hanviet-overrides.json` (tối đa 50 mục) thay danh sách âm Hán Việt của một chữ: đưa âm thông dụng lên đầu khi KANJIDIC2 xếp khác, hoặc bổ sung chữ KANJIDIC2 không có âm. `src/lib/kanji/dataSpotCheck.test.ts` kiểm âm đầu của 30 chữ thông dụng.
- App tải tệp lần đầu khi cần tra (`loadKanjiDict`), không nằm trong JS tải đầu; service worker precache tệp nên tra được khi không có mạng.

## Đưa lên mạng (Vercel)

App là web tĩnh (thư mục `dist/`), dùng HashRouter nên không cần rewrite. Hosting chính là **Vercel**, chủ dự án tự gắn từ GitHub; không có gì deploy từ máy hay từ CI.

1. Đăng nhập [vercel.com](https://vercel.com) bằng tài khoản GitHub.
2. **Add New… → Project**, chọn **Import** repo `ktoan911/new-kotoba` (lần đầu cần cho Vercel quyền đọc repo).
3. Kiểm tra cấu hình (đã có sẵn trong `vercel.json`, Vercel tự điền): Framework Preset **Vite**, Build Command `npm run build`, Output Directory `dist`, Install Command mặc định (`npm install`/`npm ci`). Không cần biến môi trường nào.
4. Bấm **Deploy**. Vài phút sau có địa chỉ `https://<tên-dự-án>.vercel.app`.
5. Tên miền riêng (không bắt buộc): Project → **Settings → Domains → Add**, rồi tạo bản ghi DNS theo hướng dẫn Vercel hiện ra (CNAME tới `cname.vercel-dns.com` cho tên miền con, hoặc bản ghi A cho tên miền gốc). HTTPS tự cấp.

Sau đó:

- Mỗi lần push lên `main`, Vercel tự build và cập nhật bản chính (production). Người đang mở app thấy "Có bản mới, tải lại?".
- Mỗi pull request (và mỗi nhánh khác được push) có một **địa chỉ xem trước** riêng, Vercel ghi vào PR.
- GitHub Actions (`.github/workflows/ci.yml`) chạy song song trên mọi push/PR: lint, typecheck, test, build, `npm run size`, Playwright. CI **không** deploy. Nếu muốn chỉ deploy khi CI xanh, bật "Required status checks" cho nhánh `main` trên GitHub.
- `vercel.json` đặt header: cache 1 năm (`immutable`) cho `/assets/*` và `/dict/*`, `no-cache` cho `/`, `/index.html`, `/sw.js`, và Content-Security-Policy chỉ cho phép chính site và Google Fonts. `src/pwa/hosting.test.ts` giữ `vercel.json` khớp với `public/_headers`.
- Trên địa chỉ xem trước, **Vercel Toolbar** (thanh công cụ góp ý của Vercel) bị CSP chặn và không hiện; đó là điều mong đợi, không phải lỗi. Muốn dùng thì tắt Toolbar trong Project → Settings, hoặc chấp nhận không có nó.

**Dự phòng**

- **Cloudflare Pages / Netlify**: dùng được ngay; `public/_headers` (được chép vào `dist/_headers`) mang đúng các header như `vercel.json`. Cloudflare: Workers & Pages → Create → Pages → Connect to Git → chọn repo, Framework preset "Vite", build `npm run build`, output `dist`. Netlify: Add new site → Import from Git, build `npm run build`, publish `dist`.
- **GitHub Pages**: app dùng `base: './'` và HashRouter nên chạy được dưới `https://<user>.github.io/new-kotoba/`. Settings → Pages → Source "GitHub Actions", thêm một workflow build rồi `actions/upload-pages-artifact` (path `dist`) và `actions/deploy-pages`. GitHub Pages không đọc `_headers`, nên không có CSP và cache dài hạn qua header (app vẫn chạy và offline nhờ service worker).

## Thêm provider AI sau này (§10)

Giao diện chỉ được gọi tính năng từ điển, nhận dạng chữ viết tay, gợi ý mẹo nhớ và sửa câu qua bốn interface trong `src/lib/providers.ts`: `DictionaryProvider`, `HandwritingProvider`, `MnemonicProvider`, `SentenceChecker`. Giai đoạn 1 có bản cục bộ rỗng (`emptyDictionaryProvider`, `emptyHandwritingProvider`, `templateMnemonicProvider`, `nullSentenceChecker`); provider trả `null` thì giao diện ẩn tính năng đó.

Để thêm một provider AI:

1. Viết một object cài interface tương ứng, ví dụ `src/lib/providers/aiMnemonic.ts` với `suggest(kanji)` gọi API và trả chuỗi gợi ý (hoặc `null` khi lỗi/không có key, để giao diện tự ẩn).
2. API key: chưa có màn hình nhập key (đúng §10). Khi làm, key **chỉ lưu trên máy người dùng** (bảng `meta` trong IndexedDB, không đưa vào bản sao lưu nếu người dùng không muốn) và **chỉ gửi đi khi họ bấm nút** (không gọi tự động khi mở trang).
3. Chọn provider ở một chỗ (ví dụ một hàm `getMnemonicProvider()` đọc cài đặt): có key thì dùng bản AI, không thì bản cục bộ. Màn hình không đổi.
4. CSP đang chỉ cho phép `connect-src 'self'` và Google Fonts: thêm đúng tên miền của API vào `connect-src` trong cả `vercel.json` và `public/_headers` (và chuỗi CSP trong `src/pwa/hosting.test.ts`).

Tính năng dự kiến nối vào đây: tra nghĩa tiếng Việt cho từ chưa có trong kho, gợi ý mẹo nhớ, sửa câu tự đặt, nhận dạng chữ viết tay khó.

## Các giai đoạn sau

- **Giai đoạn 2, từ điển offline**: script build dữ liệu (JMdict, KANJIDIC, Hán Việt, thứ tự nét `hanzi-writer-data-jp`), trang Tra từ, chi tiết từ, trang Hán tự có thứ tự nét, vẽ chữ để tra (KanjiCanvas), tra theo bộ thủ, thêm từ từ kết quả tra; bật kiểm tra chéo từ điển khi nhập (gợi ý chữ Hán cho khối cách đọc, cách đọc khác JMdict, điền Hán Việt).
- **Giai đoạn 3, phương pháp học**: đoán âm On từ Hán Việt, họ chữ theo thành phần chỉ âm, mẹo nhớ và câu chuyện kanji, ba cấp thẻ (thêm `reading` và `cloze`, mở khóa dần), furigana mờ dần, hộp dán câu, tab Luyện tập.
- Giai đoạn 4 (phân biệt, rảnh tay, shadowing, cao độ, chia động từ, thói quen, JLPT) và giai đoạn 5 (đồng bộ Firebase, tùy chọn) theo §11.

## Tiêu chí hoàn thành §11

Mỗi dòng là một tiêu chí của `docs/requirements.md` §11, kèm bài test tự động (tên file › tên test) hoặc bước kiểm tra tay. "Đạt" = có test xanh trong bộ kiểm tra đầy đủ, hoặc một lần kiểm tra tay đã làm và ghi kết quả ở đây (chỉ Lighthouse trên `vite preview`). "Một phần" / "chờ kiểm tra tay" = chưa có bằng chứng cho phần đó; các bước kiểm tra tay ở mục ngay dưới bảng chưa được làm trên thiết bị thật. E2E nằm ở `e2e/*.spec.ts` (chạy bằng `bin/e2e`), còn lại là Vitest.

| # | Tiêu chí | Kiểm chứng | Trạng thái |
|---|---|---|---|
| 1 | Nhập file mẫu 2 từ thì tạo 2 từ; nhập lại đúng file đó thì 0 từ mới, 2 từ cập nhật, tiến độ giữ nguyên | (giai đoạn 1.5: nhập thẻ hai mặt) `src/db/importService.test.ts` › "adds new rows with one card each, updates the back of an update row and keeps its progress, skips the rest", "exports the deck tree oldest first, and the file imports back as all duplicates"; `src/features/import/ImportPage.test.tsx` › "shows each status in the preview, then imports the new and updated cards and keeps progress"; e2e `import.spec.ts` | Đạt |
| 2 | JSON hỏng thì báo rõ lỗi và không ghi gì; mục thiếu word hoặc meaning bị bỏ qua và có báo số thứ tự | (giai đoạn 1.5: không còn nhập JSON) thẻ thiếu một mặt hiện "Thiếu mặt" kèm số dòng và bị bỏ qua: `src/lib/flashImport/plan.test.ts`, `ImportPage.test.tsx` › "shows each status in the preview, …"; ghi lỗi giữa chừng thì không ghi gì: `importService.test.ts` › "writes nothing when a row to update no longer exists, or the deck is gone" | Đạt |
| 3 | Thẻ mới chấm Quên quay lại sau khoảng 1 phút; chấm Dễ thì không ra lại trong ngày | `src/lib/srs/fsrs.test.ts` › "new card graded Again returns in about 1 minute", "new card graded Easy does not return the same study day"; `src/db/study.test.ts` › "again returns in ~1 minute", "easy not again today" | Đạt |
| 4 | Giới hạn từ mới mỗi ngày được tôn trọng, và đặt lại đúng lúc 4:00 sáng | `src/lib/srs/queue.test.ts` › "respects new limit", "resets at 4:00"; `src/db/study.test.ts` › "daily new limit" (03:59 / 04:00); `src/features/study/StudyPage.test.tsx` › "phiên mở qua 4:00 sáng tính giới hạn từ mới theo ngày mới mà không cần tải lại" | Đạt |
| 5 | Hoàn tác 3 lần liên tiếp khôi phục đúng trạng thái thẻ, log và bộ đếm | `src/db/study.test.ts` › "undo three times"; e2e `study.spec.ts` (phím U trả lại thẻ, số Mới và huy hiệu) | Đạt |
| 6 | (đã bỏ: chế độ gõ đáp án không còn trong app, xem "Quyết định" về bản thiết kế lại) | — | Đã bỏ |
| 7 | Module Hán Việt↔On dự đoán đúng phần vần cuối ≥ 80% trong 100 chữ | — | Giai đoạn 3 |
| 8 | Chia động từ đúng mọi dạng cho 16 từ mẫu | — | Giai đoạn 4 |
| 9a | Sau lần tải đầu, tắt mạng vẫn học được | e2e `offline.spec.ts` › "sau lần tải đầu, tắt mạng rồi tải lại vẫn thấy thẻ và chấm được" (service worker, `context.setOffline(true)`, tải lại, chấm) | Đạt |
| 9b | … và tra được các phần từ điển đã cache | — (chưa có từ điển) | Giai đoạn 2 |
| 10 | Xuất sao lưu, xóa toàn bộ, nhập lại: mọi từ, thẻ, log, cài đặt và câu chuyện kanji giống hệt | `src/db/backup.test.ts` › "export -> wipe -> restore gives identical tables" (so sánh sâu mọi bảng, gồm `meta` và ảnh cũ). Giai đoạn 1.5 bỏ câu chuyện kanji; file sao lưu cũ: "restoring a format-1 file gives the same data as upgrading a phase-1 database" | Đạt |
| 11a | Màn hình 360 px không tràn ngang | e2e `layout.spec.ts` › "360×740: không route nào tràn ngang khi có dữ liệu mẫu" (`/`, `/decks`, `/import`, `/stats`, `/settings`, `/about`, `/notes/new`, `/decks/:id` và mặt sau thẻ, đo sau khi dữ liệu đã hiện, không phải lúc "Đang tải…"; kèm dải gợi ý cài iOS) | Đạt |
| 11b | Lighthouse từ 90 điểm | Kiểm tra tay, đã chạy trong container (xem "Lighthouse" bên dưới): di động 98 / 100 / 100 / 100 (Hiệu năng / Trợ năng / Thực hành tốt / SEO). Trên địa chỉ Vercel thật và điện thoại thật: chờ kiểm tra tay mục 7 | Đạt trên `vite preview` (đã đo, điểm ghi bên dưới); địa chỉ thật chờ kiểm tra tay (mục 7) |
| 11c | Dùng được toàn bộ bằng bàn phím | e2e `study.spec.ts` › học 3 thẻ chỉ bằng Tab/Enter/Space/2/U; `StudyPage.test.tsx` (phím tắt, focus sau khi chấm); `src/ui/Dialog.test.tsx` (Esc, giữ Tab trong hộp thoại). Các màn còn lại (Nhập, Kho từ, form từ, Cài đặt, Thống kê) chưa có test bàn phím: chờ kiểm tra tay mục 8 bên dưới | Một phần: luồng học Đạt; các màn khác chờ kiểm tra tay (mục 8) |
| 12 | Trang Giới thiệu liệt kê đủ nguồn và giấy phép ở mục 8 | `src/features/about/AboutPage.test.tsx` › "liệt kê mọi nguồn dữ liệu ở §8.1 kèm giấy phép", "liệt kê thư viện dùng ở giai đoạn 1 kèm giấy phép", "liệt kê ba phông chữ theo giấy phép SIL OFL" | Đạt |
| 13 | Parser văn bản tự do cho ra đúng bảng "Kết quả mong đợi" ở §4, từng trường và từng cảnh báo | `src/lib/import/parseFreeText.test.ts` › "parseFreeText — sample from requirements §4" (8 mục, từng trường; khối cách đọc thiếu chữ Hán và thiếu 1 cách đọc). Các gợi ý cần từ điển (抱, 参列, しゅえい, điền Hán Việt cho 潰す) bật ở giai đoạn 2 | Đạt (phần không cần từ điển); gợi ý từ điển: Giai đoạn 2 |
| 14 | Tạo tập mới từ đoạn văn bản mẫu, rồi nhập thêm 3 dòng vào chính tập đó: không tạo trùng, từ cũ giữ nguyên tiến độ | e2e `import.spec.ts` (qua giao diện: 7 từ, học さんれつ, thêm 3 dòng → 2 mới + 1 cập nhật, Kho từ có 9 từ khác nhau, さんれつ còn lịch ôn); `src/db/importService.test.ts` › "free text into new deck then 3 more lines" | Đạt |
| 15 | Học một tập con chỉ ra thẻ của tập đó; học tập cha ra cả thẻ của các tập con | `src/db/study.test.ts` › "parent deck includes children"; `src/lib/srs/queue.test.ts` › "child deck only"; `src/features/deck/DecksPage.test.tsx` › "\"Học\" studies only that deck and opens Học hôm nay" | Đạt |
| 16 | Xóa tập với "chuyển từ sang tập khác" không mất từ nào và không mất tiến độ | `src/db/decks.test.ts` › "move: every note of Bài 5 and its subtree goes to N4 with cards and logs unchanged" | Đạt |

### Kiểm tra tay (cần thiết bị thật)

Những mục dưới đây không tự động hóa được trong CI; làm sau mỗi lần deploy quan trọng, trên địa chỉ Vercel thật (HTTPS):

1. **Cài lên iPhone** (Safari, iOS 16.4+): làm theo mục "Cài lên iPhone / Android" bên dưới. Kiểm: biểu tượng こ trên màn hình chính, mở toàn màn hình có màn hình khởi động trắng, thanh trạng thái đọc được ở cả theme sáng/tối, dải gợi ý cài biến mất trong app đã cài.
2. **Cài lên Android** (Chrome): menu ⋮ → Cài đặt ứng dụng; mở từ biểu tượng.
3. **Offline trên điện thoại**: mở app đã cài một lần khi có mạng, bật chế độ máy bay, mở lại: thẻ hiện ra và chấm được.
4. **Thông báo**: Cài đặt → Nhắc học → đặt giờ nhắc sớm hơn giờ hiện tại → Cho phép thông báo → đóng app rồi mở lại (hoặc chuyển sang app khác rồi quay lại): có thông báo "Bạn còn N thẻ cần học hôm nay" một lần trong ngày học. Trên iPhone chỉ chạy khi mở từ biểu tượng trên màn hình chính.
5. **File .ics**: Cài đặt → Nhắc học → tải file `kotoba-nhac-hoc.ics`, mở bằng Lịch (iPhone/Google Calendar): có sự kiện lặp hằng ngày đúng giờ.
6. **Có bản mới**: deploy một thay đổi, mở app đang chạy, chuyển ra rồi vào lại: hiện "Có bản mới, tải lại?", bấm Tải lại thì lên bản mới; đang học thì không tự tải lại.
7. **Lighthouse trên điện thoại/địa chỉ thật**: Chrome DevTools → Lighthouse → Mobile → Analyze page load trên địa chỉ Vercel; ghi điểm (mục tiêu ≥ 90 mỗi nhóm).
8. **Bàn phím các màn còn lại**: chỉ dùng Tab/Shift+Tab/Enter/Space/Esc/mũi tên: Nhập từ (dán, chọn tập, sửa ô trong bảng xem trước bằng Enter/Esc, Xác nhận), Kho từ (mở tập, chọn hàng, thao tác hàng loạt, menu tập, hộp thoại xóa tập), form sửa từ, Cài đặt (mọi ô, Sao lưu, Khôi phục, vùng nguy hiểm), Thống kê. Kiểm: luôn thấy viền focus, không bị kẹt focus, Esc đóng hộp thoại.
9. **Sao lưu, khôi phục và tải .ics trong app đã cài trên iPhone** (mở từ biểu tượng trên màn hình chính, không phải tab Safari): Cài đặt → Sao lưu tải được file `kotoba-backup-….json` (lưu vào Tệp); Khôi phục từ file vừa tải thay đúng dữ liệu; Nhắc học → tải `kotoba-nhac-hoc.ics` mở được bằng Lịch. App đã cài trên iOS xử lý tải file (blob + `<a download>`) khác Safari thường, nên phải thử trên máy thật.

### Lighthouse

Chạy được trong image Playwright với Lighthouse 12.8.2 và Chromium của image (`--headless=new`), trên bản build phục vụ bằng `vite preview` (2026-12-10, sau khi bỏ chặn hiển thị của CSS Google Fonts và thêm mô tả trang, `robots.txt`):

| Cấu hình | Hiệu năng | Trợ năng | Thực hành tốt | SEO | FCP | LCP | TBT |
|---|---|---|---|---|---|---|---|
| Di động (mặc định, giả lập 4G chậm, CPU ×4) | 98 | 100 | 100 | 100 | 1,7 s | 2,0 s | 0 ms |
| Máy tính (`--preset=desktop`) | 100 | 100 | 100 | 100 | 0,4 s | 0,4 s | 0 ms |

Trước khi sửa: di động 79 / 100 / 100 / 82 (CSS Google Fonts ~120 KB chặn hiển thị gần 2 s; thiếu `meta description`; `robots.txt` không có nên máy chủ trả `index.html`).

Lệnh đo lại (sau `bin/n npm run build`):

```
docker run --rm --ipc=host -v "$PWD":/app -w /app -u "$(id -u):$(id -g)" -e HOME=/tmp \
  mcr.microsoft.com/playwright:v1.65.2-noble bash -c '
    npx vite preview --port 4173 --strictPort >/dev/null 2>&1 &
    sleep 3
    export CHROME_PATH=$(ls -d /ms-playwright/chromium-*/chrome-linux*/chrome | head -1)
    npx -y lighthouse@12 http://localhost:4173/ --chrome-flags="--headless=new --no-sandbox" \
      --output=html --output-path=/app/lighthouse-mobile.html --quiet'
```

Thêm `--preset=desktop` để đo cấu hình máy tính. Điểm hiệu năng dao động vài điểm giữa các lần chạy; `lighthouse-*.html` không commit.

## Cài lên iPhone / Android

Kotoba là PWA: cài xong có biểu tượng trên màn hình chính, mở toàn màn hình như app thường và học được khi không có mạng. Dữ liệu vẫn nằm trong máy (trình duyệt), không gửi đi đâu.

**iPhone / iPad (Safari)**

1. Mở địa chỉ của Kotoba bằng **Safari** (Chrome, Firefox hay trình duyệt trong Zalo/Facebook thì bấm "Mở bằng Safari" trước).
2. Bấm nút **Chia sẻ** (hình vuông có mũi tên lên, ở thanh dưới trên iPhone, góc trên trên iPad).
3. Kéo xuống, chọn **Thêm vào Màn hình chính**, để tên "Kotoba" rồi bấm **Thêm**.
4. Mở Kotoba từ biểu tượng mới. Muốn nhận thông báo nhắc học: vào **Cài đặt → Nhắc học → Cho phép thông báo** (cần iOS 16.4 trở lên và phải mở từ biểu tượng trên màn hình chính).

Lưu ý: app cài trên màn hình chính có kho dữ liệu riêng, không dùng chung với tab Safari. Nếu đã học trong Safari trước khi cài, hãy **Sao lưu** trong Safari rồi **Khôi phục** trong app đã cài.

**Android (Chrome)**

1. Mở địa chỉ của Kotoba bằng Chrome.
2. Bấm menu **⋮** → **Cài đặt ứng dụng** (hoặc **Thêm vào màn hình chính**), rồi **Cài đặt**.
3. Mở Kotoba từ biểu tượng mới; thông báo nhắc học bật trong **Cài đặt → Nhắc học**.

Khi có bản mới, app hiện "Có bản mới, tải lại?"; bấm **Tải lại** để cập nhật (app không tự tải lại giữa phiên học).

## Quyết định

Mọi quyết định không có sẵn trong yêu cầu/thiết kế, gom theo chủ đề (mỗi task ghi thêm vào đây).

### Từ thiết kế giai đoạn 1 (TK) và brief

- GĐ1 tạo luôn thẻ `recall` cho mỗi từ thường (§11.1 đòi recognize và recall); luật mở khóa dần §7.1 thêm ở GĐ3. Nhờ hoãn thẻ cùng từ (§5.4), hai thẻ của một từ không ra cùng ngày (TK §6.2).
- Giới hạn "từ mới mỗi ngày" đếm theo **từ** (note), không theo thẻ, đúng chữ "Từ mới mỗi ngày" của §5; thẻ New còn lại của một từ đã giới thiệu đi vào nhóm ôn và tính vào giới hạn lượt ôn (TK §7.3).
- Tham số FSRS giữ **mặc định** của ts-fsrs (chỉ chỉnh `desiredRetention`, bước học, khoảng ôn tối đa trong Cài đặt) vì chưa có bộ tối ưu tham số chạy được trong trình duyệt; log ôn giữ `fsrsLog` đầy đủ để tối ưu sau (TK §7.2).
- **Ngăn hoàn tác mất khi tải lại trang**: chỉ nằm trong bộ nhớ, cách đơn giản nhất (TK §7.5).
- Cảnh báo dồn thẻ chỉ hiện khi ngày nhiều nhất trong 7 ngày tới > 1,5 × trung bình **và** ≥ 20 thẻ, để không báo với kho nhỏ (TK §7.6).
- CSV không có dòng tiêu đề nhận ra được → báo lỗi, gợi ý dùng văn bản tự do (TK §8.3).
- Văn bản tự do: không có dấu ngăn thì từ là token đầu nếu chứa chữ Nhật (TK §8.4; sau đó §4 thắng ở bộ dấu ngăn, xem mục Nhập từ).
- Khối cách đọc trùng theo **chữ Hán** (mỗi chữ một note khối cách đọc); cập nhật thì thay danh sách cách đọc, giữ thẻ và tiến độ (TK §8.5).
- Khôi phục sao lưu là **thay thế toàn bộ**, không trộn (TK §10).
- `hanzi-writer-data-ja` (tên trong §8.1) không có trên npm; GĐ2 dùng gói `hanzi-writer-data-jp`, kiểm tra giấy phép trước khi phát hành.

### Môi trường, công cụ, cấu trúc mã

- tsconfig tách thành `tsconfig.json` (gốc tham chiếu), `tsconfig.app.json`, `tsconfig.node.json` theo mẫu Vite.
- Giữ vite 8 vì vite-plugin-pwa 2.0 cài sạch với nó (không cần ghim vite 7).
- Không cần `@types/wanakana`: wanakana v5 có sẵn kiểu TypeScript. `normalizeKanaAnswer` hạ chữ thường phần Latin trước khi đổi romaji sang kana; dấu `'` được giữ lại vì romaji dùng `n'` cho ん.
- `bin/n` chỉ mở cổng (`-p ${PORT:-5173}:5173`) khi lệnh có `dev` hoặc `preview`, để các lệnh `bin/n npm test` chạy song song không tranh cổng.
- `@playwright/test` ghim đúng `1.65.2` (không dấu mũ) để khớp thẻ ảnh của `bin/e2e`; `@types/node` ở `^22` khớp runtime node:22.
- Thêm phụ thuộc `dexie-react-hooks` (Apache-2.0, cùng tác giả Dexie) để màn hình tự cập nhật khi dữ liệu đổi (`useLiveQuery`, `src/hooks/useLiveQuery.ts`).
- `useHasVoice` nằm ở `src/hooks/useHasVoice.ts` (không ở `src/lib/speech.ts` như kế hoạch ghi) vì `src/lib/**` không được import React; `speech.ts` có thêm `subscribeVoices` để hook dùng.
- Kiểu dáng form dùng chung (`.field`, `.input`, `.choice`, `.form-error`, `.file-pick`, `.status`) nằm ở `src/styles/forms.css`; định dạng ngày/số ở `src/lib/format.ts`, `downloadText` ở `src/lib/download.ts`, tên trạng thái từ (`STATUS_LABELS`) ở `src/lib/stats.ts`, để các màn hình không import chéo thư mục của nhau.
- `npm run size`: gzip (mức 9) các file `<script type="module">` và `<link rel="modulepreload">` mà `dist/index.html` tải; thoát mã 1 khi tổng ≥ 1 MiB. Phần tính nằm ở `scripts/sizeLib.mjs` để Vitest kiểm thử.

### Lịch ôn, hàng đợi, màn Học hôm nay

- Hàng đợi học: note "mới" xét trên mọi thẻ của note (kể cả thẻ tạm ẩn hay kiểu đang tắt); mỗi note mới chỉ ra một thẻ, ưu tiên `recognize` > `recall` > `kanjiReadings` trong các thẻ hợp lệ. Thẻ Learning/Relearning không tính vào giới hạn lượt ôn. Thẻ New của note đã bắt đầu vào nhóm ôn không xét `due`. Chọn "Tất cả" = mọi tập gốc chưa lưu trữ (tập có `parentId` trỏ tới tập không tồn tại coi như gốc). Log `newNote` đếm một lần mỗi note (qua `cardId` → thẻ → note; không thấy thẻ thì đếm theo log).
- Chấm điểm: log ghi `newNote = true` khi mọi thẻ của note còn New ngay trước lượt chấm, không xét log (cùng luật với nhóm thẻ mới của `buildQueue`; log luyện tập không ảnh hưởng lịch). "Học lại từ đầu" (`resetProgress`) giữ log nhưng từ đó lại tính là từ mới; `resetProgress` xóa `buriedUntil`, giữ cờ tạm ẩn. Bộ đếm trong ngày lấy log `srs` có `reviewedAt` trong `[dayStart, nextDayStart)`.
- Tự tạm ẩn thẻ hay quên (`leechAutoSuspend`): chỉ khi lượt chấm làm tăng `lapses` và `lapses` mới ≥ 8 (theo §5 "khi đến 8 lần"), nên thẻ người học đã bỏ tạm ẩn không bị ẩn lại ở các lượt sau.
- Ngăn hoàn tác chỉ nằm trong bộ nhớ và thuộc một DB: chấm trên DB khác thì xóa ngăn cũ; `undo(d)` trả `false` nếu bản ghi trên cùng không thuộc `d`. Hoàn tác lượt chấm của thẻ đã bị xóa (cùng note) không tạo lại thẻ. Khôi phục sao lưu cần gọi `clearUndo()`.
- Huy hiệu "Học hôm nay" và tiêu đề tab (`useDueCount`) = Mới + Đang học + Cần ôn của `loadQueue` với tập đang chọn (`selectedDeckIds`) và chiều thẻ (`cardDirection`) trong cài đặt, tức đúng con số màn Học hiện. Khi màn Học đang mở, huy hiệu lấy đúng số đếm của phiên học (không dựng hàng đợi lần thứ hai mỗi lượt chấm); ở màn khác, số này tính lại khi DB đổi và mỗi phút (để thẻ đang học đến hạn và mốc sang ngày mới hiện ra mà không cần thao tác). Đếm lỗi thì giữ số cũ và ghi cảnh báo vào console, không làm sập app. Huy hiệu ghi tối đa "99+", tiêu đề tab ghi số đủ.
- Truy vấn sống (`useLiveQuery`): Dexie chỉ theo dõi các lần đọc nằm trong "vùng" của truy vấn, và một `await` gốc (của hàm async như `getSettings`, có khi cả của promise Dexie, tùy trình chạy) có thể làm mất vùng đó, khiến màn hình không tự cập nhật (huy hiệu "Học hôm nay" đứng yên sau khi đổi cài đặt trong Chromium). Vì vậy truy vấn sống bắt đầu mọi lần đọc trước `await` đầu tiên (`Promise.all([getSettings(d), …])`), hoặc nối bằng `.then` của promise Dexie; `loadQueue` nhận `settings` truyền vào để khỏi tự `await getSettings`.
- Học hôm nay — thẻ: thẻ `recall` mặt trước là nghĩa nên mặt sau không lặp lại nghĩa (hiện chữ Nhật trong ô genkō); thẻ `kanjiReadings` mặt sau hiện các cách đọc (bản có dấu chấm nếu có), không hiện nghĩa "Cách đọc: …". Câu ví dụ chỉ tô đậm khi `word` xuất hiện đúng nguyên dạng (dạng chia như 食べます không được tô). Chip chữ Hán là các chữ Hán khác nhau trong `word`, theo thứ tự, không bấm được (GĐ2). Nút "Phát âm" đọc `reading` (kana, đọc chắc chắn đúng hơn chữ Hán), tốc độ theo `speechRate`; nút và phím P chỉ có ở mặt sau.
- Mẹo nhớ "tự mở khi bấm Quên": bấm Quên chuyển ngay sang thẻ khác, nên mẹo nhớ được mở sẵn ở lần **gặp lại** thẻ đó (thẻ đã bấm Quên trong phiên này, hoặc thẻ đang học lại).
- Phím tắt bị bỏ qua khi focus ở ô nhập/ô chọn/vùng soạn thảo hoặc khi có hộp thoại; Space/Enter trên nút hay liên kết giữ nghĩa gốc (bấm nút đó). Lật xong focus vào mặt sau (để trình đọc màn hình đọc đáp án); sau mỗi lượt chấm/hoàn tác focus về nút "Hiện đáp án". Lúc mở trang không tự đặt focus.
- Mỗi lần thẻ hiện ra có một "lượt" riêng; bấm chấm hay hoàn tác là lượt đó hết hiệu lực ngay, nên lần bấm thứ hai (nút hay phím) trước khi thẻ kế tiếp kịp hiện bị bỏ qua, không chấm thẻ cũ hai lần. Chấm lỗi thì vẫn tải lại thẻ để chấm lại được.
- `durationMs` của lượt chấm = thời gian từ lúc thẻ hiện tới lúc chấm, tối đa 60 giây. Chấm xong thì thẻ kế tiếp hiện ngay từ hàng đợi trong bộ nhớ; lượt ghi chạy nền theo thứ tự, rồi phiên dựng lại hàng đợi một lần (`loadQueue`) mà không thay thẻ đang hiện; hoàn tác và lúc hết hàng đợi đã biết thì chờ dựng lại (xem "Bản sửa sau rà soát cuối"). Nhờ vậy mốc 4:00 sáng và thẻ đang học đến hạn vẫn được tính mà không cần tải lại trang (và mỗi phút khi đang ở màn hình hoàn thành).
- Màn hình hoàn thành: con dấu 済 (ghi số ngày chuỗi) chỉ hiện khi hôm nay đã ôn ít nhất một lượt; nếu chưa ôn lượt nào (tập chọn không có thẻ đến hạn) thì tiêu đề là "Chưa có thẻ nào cần học". "Quay lại lúc HH:MM" lấy từ `nextLearningDue`. Nút "Học thêm 5 từ" luôn hiện.
- Liên kết "Viết mẹo nhớ" của thẻ hay quên mở `#/notes/:id?focus=mnemonic`; form sửa từ (Task 14) đưa focus vào ô mẹo nhớ khi có `focus=mnemonic`.
- Dải nhắc học: hiện khi đã qua `reminderTime` của ngày học hiện tại (`reminderAt`: giờ nhắc tính trong ngày học bắt đầu lúc `dayStartsAt`, nên 01:00 sáng vẫn thuộc ngày học hôm trước và giờ nhắc trước `dayStartsAt` là đêm cuối ngày học; thông báo khi mở app dùng cùng luật; dải kiểm tra lại mỗi phút), còn thẻ và chưa đóng trong ngày học này; đóng thì lưu `meta['reminderDismissed'] = dayKey` của ngày học. Dải nhắc sao lưu không đóng được, có nút "Sao lưu" mở Cài đặt. Bấm "Dùng bộ mẫu N5" không hiện toast (thẻ đầu hiện ra là đủ; toast sẽ che bốn nút chấm).
- Bốn nút chấm ở theme tối dùng màu nhạt hơn cùng tông (đỏ `#f0705b`, chàm `#9db3ec`, xanh lá `#5cc28a`, hổ phách giữ nguyên) với chữ mực, vì đỏ/chàm/xanh của theme sáng gần như chìm vào nền `#0f131c` (chàm chỉ 2,2:1); nút hổ phách ở theme sáng có viền `#a06d00` vì nền hổ phách trên trắng chỉ 1,8:1. Có test kiểm tra tương phản chữ ≥ 4,5:1 và viền nút ≥ 3:1 với nền ở cả hai theme. Thanh nút chấm (và nút "Hiện đáp án") dính ở đáy màn hình, ngay trên thanh tab, để nằm trong tầm ngón cái.

### Nhập từ (giai đoạn 1, đã thay bằng nhập thẻ hai mặt, xem "Thiết kế lại giai đoạn 1.5")

- Nhập JSON/CSV: chuẩn hóa NFKC chỉ cho phần không phải kana/kanji (katakana nửa độ rộng đổi sang toàn độ rộng, kana/kanji giữ nguyên); Hán Việt nhập vào không hợp lệ (không viết hoa, thiếu nguyên âm, có số, hoặc từ không có chữ Hán) vẫn giữ và gắn cảnh báo; từ có chữ Hán mà thiếu cách đọc gắn cảnh báo `missing-reading`; `jlpt` không hợp lệ bị bỏ kèm cảnh báo; CSV cần cột `word`/`kanji` trong dòng tiêu đề; file JSON rỗng báo lỗi; mỗi bản ghi là một mục riêng (gộp trùng thuộc `plan`).
- Nhập văn bản tự do: dòng chỉ gồm kana (có thể có `.`) luôn được coi là dòng khối cách đọc, kể cả khi không có ghi chú `( N cách đọc )`; khối và "chữ Hán đứng ngay trước" xét theo dòng liền nhau thật trong văn bản (dòng trống hoặc dòng `#` làm đứt khối). Theo §4 ("dấu phẩy, dấu cách hoặc `_`", thắng câu "trước dấu ngăn đầu tiên , 、 ， tab" của TK §8.4): từ kết thúc ở dấu ngăn đầu tiên trong `,` `、` tab `_` khoảng trắng; cách đọc là token kế tiếp (cùng bộ dấu ngăn) nếu toàn bộ token là kana (cho phép `.`); phần còn lại là nghĩa và Hán Việt. Từ không có chữ Nhật hoặc có chữ Latin → lỗi `unparseable` (lỗi này mất khi người dùng nhập từ hoặc nghĩa). `source` là dòng gốc sau khi đã đổi `\r\n`, dấu cách toàn góc, NBSP và `，`.
- Khối cách đọc sau khi sửa ô: `block-no-kanji` (lỗi) mất khi ô Từ là đúng một chữ Hán (gõ nhiều chữ vẫn lỗi, vì mỗi chữ chỉ có một note khối cách đọc); `block-missing-readings` là **cảnh báo** (không chặn ghi, theo TK §8.4) và được tính lại từ số cách đọc sẽ ghi, cùng luật với `addNote`: `readingDotted ?? reading` tách theo `、`, so với `expectedCount`. Màn hình sửa ô cách đọc của khối phải cập nhật cả `readingDotted` (hoặc xóa nó) để cảnh báo khớp với thứ được ghi. Bộ kiểm tra `missing-word` bỏ qua mục `kanjiReadings` vì `block-no-kanji` đã báo trường hợp đó.
- Kế hoạch nhập (`planImport`): trùng trong cùng file thì giữ mục sau, mục trước bỏ qua với lý do "Trùng với dòng N trong file" (N là số thứ tự của mục được giữ, dùng chữ "dòng" cho cả JSON/CSV). Note không lưu kiểu, nên note khối cách đọc có sẵn là note có thẻ `kanjiReadings` (cùng cách nhận với `updateNote`): `loadPlanContext(d)` đọc tập, note và tập id đó (`readingsBlockNoteIds`) để truyền vào `planImport`; không truyền thì mọi note được so như từ thường. Nghĩa của note không ảnh hưởng việc khớp. Từ có cả trong tập đích và tập khác → cập nhật bản trong tập đích; có ở nhiều tập khác → dùng bản đầu tiên. Mục lỗi chỉ vào `errors`, không tham gia gộp trùng.
- Tập khi nhập: "Tạo tập mới" trùng tên với một tập có sẵn cùng tập cha thì dùng luôn tập đó (không tạo tập trùng tên); tập mới người dùng chọn được tạo cả khi mọi mục bị bỏ qua. Mục có `deck` dạng đường dẫn chưa có ("N3 › Bài 5") tạo các tập còn thiếu dưới tổ tiên sâu nhất đã có (so khớp đường dẫn đầy đủ), mỗi (tập cha, tên) chỉ tạo một lần; `deck` một tên không thấy thì tạo tập gốc. Vì `›` là dấu ngăn đường dẫn, tên tập không chứa `›`.
- Ghi nhập (`applyImportPlan`): cập nhật chỉ ghi đè trường mục nhập có giá trị (`tags`/`examples` không rỗng thì thay cả danh sách), không đụng thẻ và `fsrs`. Khối cách đọc khi cập nhật **thay** danh sách cách đọc bằng danh sách trong mục nhập (TK §8.5; nhờ vậy nhập lại bỏ được cách đọc sai), giữ thẻ và tiến độ, cập nhật `KanjiNote.readings`; danh sách mới không có dấu chấm thì xóa `readingDotted` cũ; nghĩa luôn là "Cách đọc: " + danh sách (bản có dấu chấm nếu có). "Chuyển sang tập này" = cập nhật nội dung rồi đổi `deckId`.
- "Dùng bộ mẫu N5": file `public/samples/sample-n5.json` được đóng gói vào mã (import `?raw`) nên dùng được khi offline; nhập vào tập "Mẫu N5" (dùng lại nếu đã có), từ đã có trong tập đó thì cập nhật, đã có ở tập khác thì giữ ở tập cũ.
- Nhập: các từ mới của một lần nhập có `createdAt` lần lượt `now`, `now + 1`, `now + 2`… theo thứ tự trong file (cả bộ mẫu N5), nên từ mới ra để học đúng thứ tự file (hàng đợi xếp từ mới theo `createdAt`).
- Trình nhập 4 bước (`#/import`): bước 1 có ô dán, "Chọn file" (.txt/.csv/.json, đọc bằng `file.text()`), hai liên kết tải `samples/sample-2.json` và `samples/sample-freetext.txt`, "Dùng bộ mẫu N5". Văn bản dán bị lỗi (vd. JSON hỏng) thì hiện lỗi và nút "Tiếp tục" bị tắt đến khi sửa văn bản; file lỗi chỉ hiện lỗi (chọn file khác là thử lại). File/văn bản là bản sao lưu của Kotoba thì mở hộp thoại khôi phục (`src/features/backup/RestoreDialog.tsx`, Cài đặt dùng lại): hiện ngày sao lưu và số tập/từ/thẻ/lượt ôn, nút "Thay toàn bộ dữ liệu"; file sao lưu sai cấu trúc hiện lý do và không đổi gì; khôi phục xong mở Kho từ. `?deck=<id>` chọn sẵn "Thêm vào tập có sẵn" với tập đó; file `{deck, words}` chọn sẵn tập có đường dẫn đó, chưa có thì "Tạo tập mới" với tên đó. "Thêm vào tập có sẵn" bị tắt khi chưa có tập nào; danh sách tập có ô tìm (không dấu) và ghi "(đã lưu trữ)" cạnh tập lưu trữ.
- Bảng xem trước: ô sửa được ghi khi rời ô hoặc nhấn Enter (Esc trả lại giá trị cũ), không ghi theo từng phím, nên mỗi lần sửa chỉ kiểm tra lại dòng đó và lập lại kế hoạch một lần (vẫn mượt với 10.000 dòng; bảng cuộn ảo). Ô tùy chọn để trống thì bỏ trường đó (không ghi chuỗi rỗng đè lên dữ liệu cũ khi cập nhật). Ô cách đọc của từ đi qua `normalizeReadingField` (romaji → hiragana, dấu chấm tách ra `readingDotted`); ô cách đọc của khối cách đọc nhận các cách đọc ngăn bằng `、`, `,`, `/` hoặc dấu cách và cập nhật cả `readings`, `reading`, `readingDotted`. JLPT là ô chọn (— / N5…N1); tag ngăn bằng dấu phẩy, `;` hoặc `、`. Mục khối cách đọc không có ô nghĩa (nghĩa luôn là "Cách đọc: …"). Câu hỏi "Từ đã có trong tập này" luôn hiện (mặc định "Cập nhật nội dung, giữ tiến độ"); câu hỏi tập khác chỉ hiện khi có từ đã ở tập khác (mặc định "Giữ ở tập cũ"). Danh sách mục lỗi hiện tối đa 50 dòng, còn lại xem bằng bộ lọc "Chỉ dòng có cảnh báo/lỗi". Không có mục nào để ghi thì nút "Xác nhận nhập" bị tắt.
- Sau lần ghi thành công đầu tiên trong trang Nhập (nhập, bộ mẫu N5 hoặc khôi phục) gọi `navigator.storage.persist()` một lần. "Học ngay" đặt `selectedDeckIds` thành các tập vừa ghi rồi mở `#/`; "Xem trong Kho từ" mở tập đầu tiên (tập người dùng chọn đứng đầu).

### Tập thẻ và Kho từ

- Note khối cách đọc: `updateNote` cập nhật lại `KanjiNote.readings`; xóa note không xóa `KanjiNote` (vì còn từ khóa/câu chuyện của chữ). `ensureCardsForEnabledKinds` bỏ qua note khối cách đọc.
- Quản lý tập (`db/decks.ts`): tên tập được cắt khoảng trắng, không được rỗng hay chứa `›`; tập cha phải tồn tại. Đặt cha là chính nó hoặc tập con cháu bị chặn. Gộp tập vào chính nó bị chặn; gộp chuyển note và tập con trực tiếp sang đích, giữ thẻ và log. Gộp vào một tập con cháu của chính nó: tập đích lên thế chỗ tập nguồn (nhận tập cha của nguồn, hoặc thành tập gốc), rồi nhận note và các tập con khác của nguồn. Xóa tập áp cho cả cây con, **kể cả tập con đã lưu trữ**; "Chuyển các từ sang tập…" không nhận đích nằm trong cây đang xóa. Log ôn giữ nguyên `deckId` cũ (log là lịch sử), nên giới hạn từ mới riêng của tập đích trong hôm nay không tính các từ đã học hôm nay ở tập bị xóa/gộp; giới hạn chung vẫn tính. Xóa hoặc gộp tập thì bỏ id tập đó khỏi `selectedDeckIds` trong cùng giao dịch (danh sách thành rỗng nghĩa là "Tất cả").
- Lưu trữ tập: tập nằm dưới một tập đã lưu trữ cũng coi như lưu trữ (chọn học riêng tập đó không ra thẻ).
- Số liệu ở Kho từ (`listDecksWithCounts`): trả mọi tập (cả tập lưu trữ); "số từ" và "số đến hạn" của một tập tính **cả cây con mà "Học" sẽ học**, tức bỏ tập con lưu trữ (và mọi thứ dưới nó); riêng tập đã lưu trữ (hoặc nằm dưới tập lưu trữ) thì tính cả cây con của chính nó, kể cả tập lưu trữ. "Đến hạn" đếm **thẻ** (không phải từ) đang ôn hoặc đang học (không tính thẻ Mới), không tạm ẩn, không bị hoãn (`buriedUntil` còn hiệu lực), thuộc kiểu thẻ đang bật hoặc `kanjiReadings` (như hàng đợi) và có `due` trước mốc đầu ngày học kế tiếp; không áp giới hạn lượt ôn mỗi ngày.
- Xuất tập: JSON đúng định dạng §4 `{deck, words}` (`deck` là đường dẫn "N3 › Bài 5"), mỗi từ chỉ có trường có giá trị trong word, reading (bản có dấu chấm nếu có), meaning, hanviet, pos, jlpt, tags, examples, mnemonic; không xuất `soundAlike`, ảnh, `pitch` (để file chia sẻ gọn; bản sao lưu giữ đủ). Note khối cách đọc xuất thành `{"kind": "kanjiReadings", "word": "抱", "readings": ["かか.える", "だ.く"]}` (không có `meaning`, vì nghĩa luôn là "Cách đọc: …"); nhập JSON nhận lại dạng này thành khối cách đọc. Văn bản tự do: mỗi từ một dòng `từ,cách đọc nghĩa HÁN VIỆT` (từ chỉ có kana thì bỏ phần cách đọc, vì parser lấy chính từ làm cách đọc), khối cách đọc là dòng chữ Hán rồi mỗi cách đọc một dòng. Note nào là khối cách đọc do bên gọi truyền vào (`blockNoteIds`, note có thẻ `kanjiReadings`).
- Kho từ — cột tập: tập con nằm dưới tập cha; tập lưu trữ xếp sau, chữ mờ, không có nút "Học" (kể cả tập nằm dưới tập lưu trữ, vì học sẽ không ra thẻ). "Học" đặt `selectedDeckIds = [id]` rồi mở `#/`. Từ 768 px cột tập và bảng nằm cạnh nhau; dưới 768 px `#/decks` chỉ có danh sách tập, `#/decks/:id` chỉ có bảng và liên kết "← Các tập". Id tập không tồn tại thì hiện "Chọn một tập để xem các từ." (không chuyển trang, để tập vừa tạo kịp hiện ra). Màu tập chọn trong sáu màu có sẵn (hoặc không màu); hộp thoại sửa tập cho đổi cả tập cha (không liệt kê chính nó và tập con cháu).
- Kho từ — các từ của một tập = đúng tập hợp mà "số từ" đếm (tập và các tập con "Học" sẽ học; tập lưu trữ thì cả cây con). Xuất JSON/văn bản tự do dùng cùng tập hợp đó, theo thứ tự `createdAt`, gộp dưới đường dẫn của tập; tên file là đường dẫn đổi `›`, dấu cách và ký tự cấm thành `-`, giữ chữ có dấu ("N3-Bài-5.json").
- Kho từ — số liệu tập trong truy vấn sống: `listDecksWithCounts` mở transaction rồi `await getSettings` nên ném `PrematureCommitError` trong `useLiveQuery`; phần tính được tách thành hàm thuần `countDecks` (dùng chung, cùng luật), màn hình đọc settings/decks/notes/cards song song trước `await` rồi gọi `countDecks`. Bảng từ đọc note bằng một `where('deckId').equals(id)` cho mỗi tập thay vì `anyOf` (con trỏ, chậm hơn hàng trăm lần với 10.000 dòng).
- Bảng từ: tìm theo nghĩa và Hán Việt không dấu, không phân biệt hoa thường (`normalizeVietnamese`); từ và cách đọc so nguyên dạng (viết thường), vì bỏ dấu kiểu NFD sẽ làm か khớp が. Gõ xong 150 ms mới lọc. Mặc định xếp theo thứ tự thêm; bấm tiêu đề cột để xếp, bấm lần nữa để đảo. "Lần ôn tới" = `due` sớm nhất của các thẻ không tạm ẩn và không còn Mới ("—" nếu mọi thẻ còn Mới hoặc từ bị tạm ẩn); "Số lần quên" = tổng `lapses` các thẻ. Dưới 1024 px mỗi hàng hai dòng (từ, cách đọc, trạng thái / nghĩa, lần ôn tới, số lần quên), từ 1024 px một dòng đủ sáu cột. Chọn nhiều chỉ tính các hàng đang hiện theo bộ lọc; sau mỗi thao tác hàng loạt bỏ chọn hết.
- Bảng từ — "Hay quên" (TK §7.6): từ có thẻ `lapses ≥ 6` (`LEECH_LAPSES`, dùng chung với thẻ học) hiện nhãn "Hay quên" và liên kết "Viết mẹo nhớ" (`#/notes/:id?focus=mnemonic`) trong ô trạng thái; hàng đó cao hơn một dòng 44 px (trên điện thoại ô trạng thái xuống dòng thứ ba). Bộ lọc Trạng thái có thêm "Hay quên". Ô chọn của mỗi hàng và "Chọn tất cả" là một `<label>` phủ kín ô 44 px.
- Thao tác hàng loạt: "Xóa" và "Học lại từ đầu" hỏi lại bằng hộp thoại; hộp thoại đóng trước rồi mới ghi và hiện toast (vùng toast bị `inert` khi hộp thoại mở). Xóa hiện toast "Đã xóa N từ" kèm "Hoàn tác" (`restoreSnapshot`, 8 giây). "Bỏ tag" chọn trong các tag mà các từ đã chọn đang có. "Chuyển tập" không liệt kê tập đang xem.
- Xóa tập: hộp thoại không chọn sẵn cách nào; "Xác nhận" chỉ bấm được khi đã chọn "Xóa luôn các từ", hoặc đã chọn "Chuyển các từ sang tập…" và chọn tập nhận (danh sách không có tập đang xóa và cây con của nó, kể cả tập con lưu trữ).
- Form từ: một ô "Cách đọc", chuẩn hóa đúng như khi nhập (hàm chung `normalizeReadingField` trong `src/lib/import/reading.ts`): romaji đổi sang hiragana, từ chỉ có kana mà để trống cách đọc thì cách đọc là chính từ đó, dấu chấm trong cách đọc kana tách ra `readingDotted` (không có thì xóa `readingDotted`); nhờ vậy khóa trùng `từ + cách đọc` của từ tạo bằng form khớp với lần nhập sau. Note khối cách đọc (có thẻ `kanjiReadings`): ô "Các cách đọc (ngăn bằng 、)", không có ô nghĩa (nghĩa tự đặt lại thành "Cách đọc: " + danh sách, như khi nhập), chữ Hán chỉ đọc (đổi chữ sẽ để `KanjiNote` cũ sai); `updateNote` cập nhật `KanjiNote.readings`. Form chỉ tạo từ thường (khối cách đọc tạo qua Nhập). Ô để trống được xóa khỏi note. Cao độ là các số nguyên ngăn bằng dấu phẩy. Câu ví dụ trống bị bỏ; dòng có nghĩa/cách đọc mà thiếu câu tiếng Nhật thì báo lỗi. Lưu từ mới → mở bảng của tập; lưu khi sửa → quay lại trang trước (mở thẳng link thì về bảng của tập). Xem trước là thẻ `recognize` (hoặc `kanjiReadings`) như sau khi lật, dùng lại `CardFront`/`CardBack` (thêm prop `preview` ẩn nút Phát âm/Sửa).
- Ảnh minh họa: dán (Ctrl+V) ở bất kỳ đâu trong form hoặc "Chọn ảnh"; thu nhỏ bằng canvas còn cạnh dài ≤ 400 px, lưu WebP 0,85, trình duyệt không mã hóa được WebP thì JPEG 0,85 trên nền trắng. Giải mã bằng `createImageBitmap`, không có thì `<img>` + `img.decode()` (luôn kết thúc, kể cả ở jsdom); lỗi hiện toast "Không đọc được ảnh này. Hãy thử ảnh khác."

### Sao lưu, cài đặt, nhắc học, thống kê

- Sao lưu/khôi phục: `validateBackup` kiểm tra đầy đủ **trước** khi đụng DB (chấp nhận đối tượng hoặc chuỗi JSON; `schemaVersion` cũ hơn được nhận, mới hơn bị từ chối; mỗi bảng phải là mảng, mỗi dòng phải có khóa). `restoreBackup` xóa và ghi trong một transaction `rw` trên mọi bảng (lỗi giữa chừng thì hoàn lại, dữ liệu cũ còn nguyên) rồi xóa ngăn xếp hoàn tác; `wipeAll` cũng xóa ngăn xếp hoàn tác. Bản sao lưu gồm cả bảng `meta` (cài đặt, `extraNew:*`, `lastBackupAt`); `lastBackupAt` ghi sau khi chụp nên file chứa dấu thời gian của lần sao lưu **trước** đó (hoặc không có). Khi khôi phục, `lastBackupAt` được đặt thành max(giá trị trong file, `exportedAt` của file), nên dải nhắc sao lưu không hiện ngay sau khi khôi phục; `exportedAt` phải là số hữu hạn.
- Cài đặt tự lưu: ô chọn, nút chọn và danh sách lưu ngay; ô gõ và thanh trượt lưu sau 400 ms ngừng gõ (hoặc khi rời ô, rời trang). Giá trị sai hiện lỗi tiếng Việt và không lưu: bước học là các token `^\d+[mhd]$` lớn hơn 0, cách nhau bằng dấu cách (cần ít nhất một bước, "Bước học không hợp lệ"); từ mới/ngày 0–200, lượt ôn tối đa 0–9999, khoảng ôn tối đa 1–36500 ngày, mục tiêu tối thiểu 1–1000 thẻ (0 sẽ làm hỏng chuỗi ngày); giờ sang ngày mới chọn 0:00–23:00; tốc độ giọng 0,5–1,5. Khôi phục/xóa dữ liệu làm các ô đang hiện nhảy theo giá trị mới.
- Nhắc học: file `kotoba-nhac-hoc.ics`, `UID` tạo một lần (`meta.reminderUid`, trong transaction để hai lần bấm liền nhau vẫn cùng một UID; xóa toàn bộ dữ liệu thì tạo UID mới), sự kiện bắt đầu hôm nay nếu chưa tới giờ nhắc, không thì ngày mai (dựng bằng ngày giờ địa phương, `reminderStartDate`). "Cho phép thông báo" lưu `notificationsEnabled = (quyền == 'granted')`; trang ghi rõ trình duyệt chỉ báo khi app đang mở, file .ics mới là cách nhắc chắc chắn.
- Vùng nguy hiểm: nút "Xóa" chỉ bật khi ô gõ, sau khi chuẩn hóa NFC, đúng bằng `XÓA` (không bỏ khoảng trắng, không đổi hoa thường); xong hiện toast "Đã xóa toàn bộ dữ liệu".
- Thống kê: chuỗi ngày đếm log `srs` mỗi ngày học (theo `dayStartsAt`); tỉ lệ nhớ chỉ tính log `srs` có trạng thái trước khi chấm là Review, trong 30 ngày trượt (đến `now`); dự báo bỏ thẻ tạm ẩn và thẻ chưa ở trạng thái Review; trạng thái từ bỏ qua thẻ tạm ẩn (mọi thẻ tạm ẩn mới là "Tạm ẩn", từ chưa có thẻ tính là "Mới"); "số từ mới theo tuần" chia theo cửa sổ trượt 7×24 giờ lùi từ `now`; lịch nhiệt gồm mọi log (cả luyện tập), đủ 365 ngày kể cả ngày 0.
- Thống kê: một lần đọc `loadStats` trong truy vấn sống (mọi lần đọc bắt đầu trước `await`), số liệu dẫn xuất ghi nhớ bằng `useMemo`. Ô số: chuỗi hiện tại/dài nhất, tỉ lệ nhớ 30 ngày so với mục tiêu ("—" khi chưa có lượt ôn Review), thời gian học hôm nay, tổng số từ, số từ đã thuộc (đúng sáu ô của TK §9/§6.5; không có ô "cần ôn hôm nay", vì số đó đã ở huy hiệu "Học hôm nay" với đúng phạm vi tập và giới hạn). Kho trống (không có từ và không có lượt ôn trong năm) hiện trạng thái trống với "Học hôm nay" và "Nhập từ". Lịch nhiệt: cột là tuần (thứ Hai trên cùng), 5 mức theo phần tư của ngày nhiều nhất; trên điện thoại cuộn ngang trong khung riêng và mở ở các tuần gần nhất. Màu biểu đồ là token `--chart-bar`, `--heat-0…4` (theme tối đảo độ sáng: ít = tối, nhiều = sáng). "20 từ hay quên nhất" xếp theo tổng `lapses` các thẻ của từ, bấm mở form sửa.
- `.ics`: giờ thả nổi, CRLF, gấp dòng 75 octet UTF-8 (không cắt giữa ký tự), thoát `\`, `;`, `,` và xuống dòng trong giá trị TEXT.

### Giao diện chung, Giới thiệu, provider §10

- Giao diện: `theme: 'auto'` không đặt `data-theme` trên `<html>` (CSS tự theo `prefers-color-scheme`); `light`/`dark` đặt `data-theme` tương ứng. Bảng màu tối viết hai lần trong `tokens.css` (cho chọn tay và cho hệ thống), có test giữ hai khối giống nhau. Mọi màu chữ đạt tương phản WCAG AA trên nền của nó; màu nhấn đỏ son dùng `#f0705b` cho chữ ở nền tối (đỏ son gốc chỉ đạt 3,6:1 trên `#0f131c`).
- Thanh điều hướng: biểu tượng là một chữ Hán trong ô vuông (学 練 辞 庫 計 設, theo ý tưởng giấy genkō yōshi, ẩn với trình đọc màn hình). Thanh trên cùng từ 768 đến 1023 px (iPad dọc) ẩn tên app và chữ Hán biểu tượng để sáu mục không tràn ngang; từ 1024 px hiện đủ. Mục "Kho từ" sáng khi ở `/decks*` và `/notes/*`; "Cài đặt" sáng khi ở `/settings`, `/import`, `/about` (Nhập và Giới thiệu thuộc Cài đặt theo TK §9). Route không tồn tại chuyển về `#/`.
- Hộp thoại không đóng khi bấm ra nền (tránh mất dữ liệu đang gõ); đóng bằng Esc, nút × hoặc nút trong hộp thoại. Khi hộp thoại mở, phần còn lại của trang được đặt `inert` (kể cả vùng toast), Esc/Tab được bắt ở cấp `document` nên vẫn chạy khi focus rơi ra ngoài. Toast có thêm nút × để đóng sớm; nhiều toast thì xếp chồng.
- Phông Google Fonts nạp bằng `<link>` (`display=swap`), không chặn hiển thị: `index.html` có `<link rel="preload" as="style">` và một stylesheet `media="print"` có `data-webfonts`, `src/styles/fonts.ts` (`enableWebFonts`, gọi trong `main.tsx`) đổi sang `media="all"` (CSP cấm `onload` nội tuyến; Task 18, để Lighthouse di động ≥ 90); mỗi phông có danh sách phông hệ thống dự phòng nên app vẫn dùng được khi offline mà chưa có phông. `index.html` có `viewport-fit=cover` để `env(safe-area-inset-bottom)` có giá trị trên iPhone.
- Trang Giới thiệu ghi tác giả cho từng nguồn §8.1; giấy phép JMdict ghi "EDRDG, CC BY-SA 4.0" (bản giấy phép EDRDG hiện hành); hanzi-writer-data-ja ghi "theo giấy phép AnimCJK, kiểm tra trước khi phát hành" như §8.1, sẽ chốt ở GĐ2 khi đưa dữ liệu vào.
- Provider §10: ngoài ba bản cục bộ trong kế hoạch, thêm `emptyHandwritingProvider` (trả danh sách rỗng) vì §10 đòi bản cục bộ cho mỗi interface; GĐ2 thay bằng KanjiCanvas.

### PWA, iOS, hosting

- PWA: đăng ký service worker qua `virtual:pwa-register` trong `src/pwa/registerSW.ts` với `injectRegister: false`, nên `index.html` sau build không có script inline (CSP `script-src 'self'`). Toast "Có bản mới, tải lại?" không tự tắt; lần cài đầu hiện toast 4 giây "Đã sẵn sàng dùng ngoại tuyến". Precache theo `globPatterns`; `includeManifestIcons: false` vì icon đã nằm trong `globPatterns`.
- Google Fonts: CSS dùng `StaleWhileRevalidate` (theo brief Task 17; TK §11 ghi `CacheFirst` cho cả hai), file font dùng `CacheFirst` 1 năm, tối đa 30 file, nhận cả phản hồi opaque.
- Icon: chữ 言 trắng trên ô vuông bo góc nền chuyển sắc chàm → tím, như logo trên thanh điều hướng (`public/icons/icon.svg`, vẽ tay, chữ 言 là các nét vẽ nên không cần phông). PNG (192, 512, maskable 512 với chữ thu vào 80% giữa, apple-touch 180 không trong suốt) và 12 ảnh khởi động iOS tạo bằng `scripts/build-icons.mjs` (Chromium của Playwright, chạy trong image Playwright, lệnh ở đầu tệp); chạy lại sau khi sửa `icon.svg`. Bỏ `pwa-64x64.png` và `favicon.ico`, favicon dùng `icon.svg`.
- Thông báo cục bộ: kiểm tra khi app mở và mỗi lần quay lại app (`visibilitychange` → `visible`). Quyền đọc từ `Notification.permission` lúc gọi (cài đặt có thể còn bật sau khi người dùng chặn quyền). Số thẻ đếm như huy hiệu Học (tập đã chọn, chiều thẻ). "Đã báo hôm nay" tính theo ngày học (`dayStartsAt`), ghi `meta.lastNotifiedDay` sau khi báo thành công. Chờ service worker tối đa 10 giây; lỗi chỉ ghi `console.warn`; hai lần gọi chồng nhau dùng chung một lần chạy.
- Service worker: mỗi lần app quay lại màn hình (`visibilitychange` → `visible`) gọi `registration.update()` để app đã cài vẫn thấy bản mới (lỗi khi offline bỏ qua); toast "Có bản mới, tải lại?" chỉ hiện một cái dù được báo nhiều lần. `notifyIfDue` dừng sớm (trước khi đếm thẻ) khi đã báo hôm nay hoặc chưa tới giờ nhắc. Test dùng `src/test/pwa-register-stub.ts` thay cho module ảo `virtual:pwa-register` (alias trong `vitest.config.ts`).
- Hosting: `vercel.json` (framework `vite`, build `npm run build`, output `dist`) mang đúng các luật của `public/_headers` (giữ lại cho Cloudflare Pages/Netlify); `src/pwa/hosting.test.ts` bắt hai file khớp nhau và đúng CSP của TK §11. Không cần rewrites vì dùng HashRouter. `manifest.webmanifest` và `workbox-*.js` để cache mặc định của host (đã kiểm tra lại mỗi lần; file workbox có hash).
- iOS: thanh trạng thái `black-translucent`; `.app` đệm `env(safe-area-inset-top)` và `.app::before` tô dải cao bằng vùng an toàn trên bằng màu thanh điều hướng (chàm), nên chữ trắng của thanh trạng thái luôn đọc được ở cả hai chế độ sáng/tối. Thanh điều hướng, nội dung, toast và hộp thoại đệm thêm vùng an toàn trái/phải (tai thỏ khi xoay ngang). Có cả `apple-mobile-web-app-capable` và `mobile-web-app-capable`.
- Màn hình khởi động iOS: 12 ảnh dọc cho các cỡ iPhone (SE 2/3 đến 16/17 Pro Max), nền `#f4f5fb` (màu nền trang), biểu tượng ở giữa rộng 25%, PNG (~45 KB mỗi ảnh), tạo bằng `scripts/build-icons.mjs` từ `public/icons/icon.svg`. Không có ảnh tối hay ngang (iPhone mở app ở chiều dọc). Không precache (`globIgnores: ['splash/**']`): iOS tự tải ảnh lúc cài. `dict/**` cũng bỏ khỏi precache để dành cho từ điển giai đoạn 2. `src/pwa/ios.test.ts` kiểm tra mỗi thẻ `apple-touch-startup-image` trỏ tới file có đúng kích thước theo `media` và không có kênh trong suốt.
- Gợi ý cài trên iOS (trang Học): chỉ hiện trên iPhone/iPad (kể cả iPadOS báo là Mac nhưng có cảm ứng) khi chưa chạy dạng app đã cài; đóng là ẩn hẳn (`meta.iosInstallHintDismissed`). Trong Chrome/Firefox/Edge trên iOS và trình duyệt trong app (Zalo, Facebook, Instagram, LINE, Google) hiện biến thể "mở trang này bằng Safari, …", vì Safari là cách thêm vào Màn hình chính chắc chắn trên mọi bản iOS.

### Thiết kế lại giai đoạn 1.5 (đang làm)

- Bỏ Luyện tập, Tra từ, chế độ gõ đáp án và các ô chọn "Kiểu ôn", "Chiều thẻ", "Kiểu thẻ", furigana, Hán Việt, tự phát âm. Thanh điều hướng còn 4 mục (Học, Kho từ, Thống kê, Cài đặt); `#/practice` và `#/lookup` chuyển về `#/`.
- Mô hình thẻ hai mặt: `Note {front, back, tags, image?}`, một thẻ mỗi note. IndexedDB phiên bản 3 bỏ bảng `kanjiNotes`, `confusionPairs`, thêm chỉ mục `[deckId+front]` (tra trùng khi nhập), giữ `[deckId+createdAt]` (hàng đợi). Hàm thuần `migrateLegacy`/`legacyToFlash` (`src/db/legacy.ts`) dùng chung cho nâng cấp DB và khôi phục sao lưu định dạng 1. Thẻ cũ được giữ nguyên trạng thái tạm hoãn/chôn; `unlockedAt` và `kind` bỏ. Note cũ không có thẻ nào được tạo một thẻ Mới. Lượt ôn trỏ tới thẻ không còn (đã mồ côi từ trước) giữ nguyên. Dòng cài đặt được lọc bỏ các trường đã gỡ ngay khi nâng cấp; thêm `showBackFirst` ("Hiện mặt sau trước", Cài đặt → Thẻ học).
- Kiểu `ReviewLog` giữ nguyên (`mode`, `typedAnswer?` để đọc log cũ); `grade` không còn nhận `typedAnswer`. Chấm còn hai nút: "Chưa thuộc" (1, ←) = Again, "Đã thuộc" (2, →) = Good; vẫn chỉ chấm sau khi lật. Phát âm đọc mặt trước.
- "Dùng bộ mẫu N5" (trang Học trống) chỉ **thêm** thẻ chưa có trong tập "Mẫu N5", không ghi đè mặt sau đã sửa (hay đã chuyển từ dữ liệu cũ). Ở trang Nhập, nút này chỉ điền văn bản mẫu để xem trước, rồi nhập như mọi văn bản (thẻ có mặt sau khác là "Cập nhật").
- Nhập vào "Tập mới" luôn tạo tập gốc. Form thẻ không có chỗ tải ảnh mới (đặc tả §5.1), ảnh cũ được giữ khi lưu. Bỏ bộ lọc JLPT (JLPT giờ là nhãn) và liên kết "mẹo nhớ" ở huy hiệu "Hay quên". Xuất tập chỉ còn `.tsv`, gồm cả các tập con như trước. Gỡ `wanakana`, `CharGrid`, `lib/image.ts` (không còn dùng).

- **Dữ liệu Hán tự (task 7).** Nguồn duy nhất là XML KANJIDIC2 của EDRDG (trường `reading r_type="vietnam"`), tải trong Docker bằng `fetch` của Node, giải nén bằng `node:zlib`, tách bằng regex theo từng khối `<character>` (không thêm phụ thuộc). Lấy chữ có mã `jis208` **và** mọi chữ lớp 1–8 (thường dụng), để 𠮟 剝 塡 頰 (thường dụng nhưng ngoài JIS X 0208) cũng có mặt. Âm Hán Việt được chuẩn hóa NFC (KANJIDIC2 viết một số âm bằng dấu tổ hợp, vd `ho` + dấu nặng rời), giữ nguyên kiểu bỏ dấu của nguồn (`thủy`); test so âm sau khi bỏ khác biệt vị trí dấu. Chỉ lấy nghĩa không có `m_lang` (tiếng Anh), `stroke_count` đầu tiên, giữ nguyên ký hiệu `.`/`-` của âm Kun. JSON gọn, mỗi chữ một dòng để diff dễ đọc khi build lại.
- Override Hán Việt (8 mục): đổi thứ tự 生 sinh, 本 bản, 読 độc, 山 sơn, 会 hội (KANJIDIC2 xếp sanh, bổn, đậu, san, cối trước); 込 → `vào` (chữ Nhật tự tạo, KANJIDIC2 ghi `liêu`; KANJIDIC2 cũng dùng nhãn theo nghĩa cho các chữ tự tạo khác như 峠 đèo, 枠 khung); 𠮟 và 剝 lấy đúng âm của dị thể JIS X 0208 trong KANJIDIC2 (叱 sất; 剥 bác, phốc, bóc).
- `loadKanjiDict` tải `new URL('data/kanji.json', document.baseURI)`: app dùng `base: './'` và HashRouter, `document.baseURI` là trang `index.html` (phần `#/…` không tính), nên đường dẫn đúng cả khi app nằm trong thư mục con; trùng với mục precache `data/kanji.json` (tính theo phạm vi service worker). Lỗi tải (mạng hoặc HTTP không ok) bị quên đi để lần gọi sau tải lại.
- Trang Giới thiệu: thêm mục "Dữ liệu Hán tự", sửa bảng phông chữ thành Be Vietnam Pro và Noto Sans JP (Klee One, Zen Kaku Gothic New đã bỏ ở thiết kế mới).

- **Giao diện các màn còn lại (task 9).** Kho từ có ô "Tìm tập" lọc theo tên/đường dẫn tập (khớp không dấu, hiện danh sách phẳng theo đường dẫn); "Nhập thẻ" và "Thêm thẻ" ở đầu trang (khi đang mở một tập thì nhắm vào tập đó), "Tạo tập mới" là ô viền đứt cuối danh sách. Tập không có màu dùng nền chuyển sắc của logo cho ô chữ cái đầu. Trên điện thoại, bảng từ của tập không có tập con ẩn cột Tập. Thanh thao tác hàng loạt nổi trên thanh điều hướng. Nút "Xóa" và nút đóng luôn nằm cố định cạnh nhau; "Gắn tag", "Chuyển tập", "Tạm ẩn" hiện thẳng; "Bỏ tag", "Bỏ tạm ẩn", "Học lại từ đầu" nằm trong menu "⋯" (dùng được bằng phím mũi tên, Home/End, Esc; vẫn hỏi lại bằng hộp thoại như cũ). Trên điện thoại các nút xuống dòng vừa khung 360 px, không cuộn ngang. Trang Nhập nhận cả tệp kéo thả vào ô dán. Cảnh báo ngoặc kép: khi tách theo Tab/phẩy, một thẻ trải nhiều dòng mà có số dấu `"` lẻ thì báo dòng của thẻ đó (`unclosedQuoteLine`). Khi đổi tập nhận, kết quả đọc thẻ có sẵn được gắn mã tập; chưa khớp thì coi như đang tải (không hiện trạng thái, nút Nhập tắt). Ô "Chuỗi hiện tại" ở Thống kê dùng nền màu chính (cặp chữ/nền đã có test) thay vì nền chuyển sắc, vì chữ trắng trên đầu sáng của dải chuyển sắc chưa đạt 4.5:1. Cài đặt: các mục bật/tắt là công tắc (`role="switch"`), giao diện chọn bằng nút phân đoạn, Nhập thẻ và Giới thiệu là hai dòng liên kết, "Thẻ hay quên" gộp vào "Thẻ học". Màn Học kéo trang xuống sát thanh điều hướng để thẻ cao hơn khi có banner.

### Task 18: kiểm thử đầu-cuối, CI, README

- Hosting chính là **Vercel**, chủ dự án tự gắn repo từ GitHub (thay Cloudflare Pages của §12/TK §11 theo yêu cầu chủ dự án 2026-12-09). CI (`.github/workflows/ci.yml`) chạy trên mọi push/PR: `npm ci`, lint, typecheck, `npm test`, build, `npm run size`, Playwright Chromium; **không có bước deploy** (không wrangler, không Vercel CLI). Báo cáo Playwright (`playwright-report/`, `test-results/`) được tải lên làm artifact khi lỗi. `public/_headers` giữ cho Cloudflare Pages/Netlify; GitHub Pages là dự phòng còn lại.
- Playwright chỉ chạy Chromium, `webServer` là `npx vite preview --port 4173 --strictPort` trên `dist/` đã build (`bin/e2e` và CI build trước). Vitest bỏ qua `e2e/**`; `e2e/` có `tsconfig.e2e.json` riêng (cần lib DOM cho `page.evaluate`).
- E2E để service worker chạy như người dùng thật (không chặn), nên toast 4 giây "Đã sẵn sàng dùng ngoại tuyến" có thể hiện giữa chừng: các bước bàn phím không bị ảnh hưởng, còn cú bấm của Playwright tự chờ đến khi toast không che nút. Bài 360 px dùng user agent iPhone để đo cả dải gợi ý cài iOS.
- E2E học (`study.spec.ts`) kiểm huy hiệu số thẻ trên thanh điều hướng và tiêu đề tab `(N) Kotoba` giảm ngay sau mỗi lượt chấm, không tải lại (lỗi truy vấn sống chỉ xảy ra trong Chromium, fake-indexeddb không bắt được).
- Test `useLiveQuery.test.tsx` "countDue trong liveQuery phát lại [2, 1]…" từng hỏng khoảng 1/4 lần: nguyên nhân không phải độ trễ mà test chấm một thẻ ngẫu nhiên (thứ tự UUID) rồi chọn "một thẻ recognize còn New" có thể là thẻ đã bị hoãn của chính từ vừa chấm. Test giờ chấm đúng thẻ của từng từ và chờ các lần phát (`vi.waitFor`) thay vì khẳng định sau một khoảng nghỉ cố định.
- Lighthouse di động lúc đầu 79 điểm hiệu năng, 82 SEO: CSS Google Fonts (~120 KB) được nạp không chặn hiển thị (xem mục Giao diện), thêm `<meta name="description">` và `public/robots.txt` (`User-agent: *`, `Allow: /`). Sau đó 98 / 100 / 100 / 100. Test: `src/styles/fonts.test.ts`.
- Thêm test "reports missing word with index" cho tiêu chí §11 "mục thiếu word… có báo số thứ tự" (trước chỉ có test cho thiếu meaning).

### Bản sửa sau rà soát cuối (2026-12-10)

- **Độ trễ chấm điểm (§9 "dưới 50 ms", kho 10.000 từ).** Đo bằng `perf/grade-latency.spec.ts` (Playwright Chromium headless trên `dist/`, máy để bàn): bộ mẫu N5 + 10.000 từ nhập bằng JSON + 20.000 lượt ôn cũ; thời gian từ lúc nhấn phím chấm tới khi thẻ kế tiếp có trong DOM, 8 lượt.
  - Trước (0261b0c): trung vị **1.823 ms** (tối đa 1.882); không có lượt ôn cũ: 1.332 ms. Luồng chính bị chặn 66 ms mỗi lượt chấm (long task).
  - Sau: trung vị **4 ms** (tối đa 5); không có lượt ôn cũ: 2 ms. Lật thẻ ngay sau khi chấm (trong lúc ghi và dựng lại hàng đợi chạy nền): trung vị 5 ms, tối đa 12 ms. Không còn long task nào.
  - Cách làm: (1) thẻ kế tiếp hiện ngay từ hàng đợi trong bộ nhớ (bỏ các thẻ cùng từ mà `grade` sẽ hoãn), số đếm tính lại từ hàng đợi đó; lượt ghi chạy nền theo thứ tự rồi dựng lại hàng đợi **một lần**, giữ nguyên thẻ đang hiện (cả trạng thái đã lật) nếu nó vẫn còn trong hàng đợi. Cơ chế "lượt" chống chấm hai lần và hoàn tác hai lần giữ nguyên, có test. Ghi lỗi thì báo và hiện lại hàng đợi theo DB. (2) `loadQueue` không đọc note nữa: tập và ngày tạo của mọi note lấy từ chỉ mục `[deckId+createdAt]` (IndexedDB phiên bản 2, chỉ thêm chỉ mục, không đổi dữ liệu; định dạng sao lưu vẫn là 1), chỉ lấy đủ note của 20 thẻ đầu hàng đợi (`bulkGet`), nên ảnh và câu ví dụ không bị đọc mỗi lượt chấm. (3) Khi màn Học mở, huy hiệu lấy số của phiên học, truy vấn đếm riêng không chạy. (4) Chuỗi ngày học đọc lịch sử trước hôm nay một lần (truy vấn sống chỉ theo dõi khoảng `reviewedAt < đầu ngày`, nên lượt chấm hôm nay không làm nó chạy lại) và chỉ đếm lại số lượt hôm nay.
  - Còn lại: lần dựng lại chạy nền vẫn đọc mọi thẻ (khoảng 0,5 s cho 20.000 thẻ trên máy để bàn, chậm hơn nhiều trên điện thoại); nó không chặn tương tác trong phép đo nhưng tốn pin. Chấm thẻ cuối của hàng đợi đã biết (hoặc nhanh hơn 20 thẻ trước khi lần dựng lại kịp xong), hoàn tác và đổi tập/chiều thẻ vẫn chờ dựng lại xong. Chưa đo trên điện thoại thật.
  - Kiểm thử thời gian: **không đưa vào CI** (đồng hồ trên máy CI dùng chung dao động). Script đo nằm ngoài `e2e/` (`playwright.perf.config.ts`, thư mục `perf/`, Vitest cũng bỏ qua) và chỉ báo lỗi khi trung vị vượt 150 ms (đổi bằng `PERF_CEILING_MS`; số từ và số lượt ôn đổi bằng `PERF_WORDS`, `PERF_LOGS`). CI giữ các test đơn vị về hành vi: thẻ kế tiếp hiện trước khi lượt chấm được ghi, không hiện thẻ cùng từ vừa chấm, lần dựng lại giữ thẻ đang lật, lịch sử chuỗi ngày không chạy lại khi thêm lượt ôn hôm nay.
- **Không để một lỗi khóa app.** Đếm thẻ cho huy hiệu lỗi thì giữ số cũ. Màn lỗi gốc có "Mở Cài đặt", tải file sao lưu, khôi phục từ file và xóa toàn bộ (gõ XÓA), không cần router. `validateBackup` kiểm hình dạng từng dòng (các trường app đọc: `fsrs` của thẻ, `kind`, `noteId`; chuỗi, `tags`, `examples`, ngày tạo của note; `cardId`, `reviewedAt`, `mode`, `fsrsLog` của lượt ôn…), báo "File sao lưu thiếu dữ liệu: bảng (mục N)"; `restoreBackup` kiểm lại trước khi ghi. Dòng cài đặt được lọc từng trường khi khôi phục và mỗi lần đọc (`withDefaults`); bộ đếm "+5 từ mới" không phải số thì bỏ.
- **Xem trước khi nhập.** Dòng lỗi hiện "Nội dung gốc" (`lang="ja"`), kể cả mục JSON không phải object. Từ có chữ Latin ASCII cạnh kana/kanji (Tシャツ, Jリーグ) được nhận; chữ có dấu tiếng Việt trong từ vẫn là lỗi. Không điền sẵn ô Từ cho dòng không tách được: sau khi nhận chữ Latin, những dòng còn lỗi đều không có token tiếng Nhật đầu dòng, điền sẵn chỉ đưa chữ không phải tiếng Nhật vào ô Từ. Khối cách đọc không có cách đọc nào là lỗi (`block-no-readings`), không còn là cảnh báo.
- **Toast.** Dừng đếm giờ khi rê chuột lên hoặc focus ở trong toast, đếm tiếp phần còn lại (ít nhất 3 giây). Toast có nút hành động sống 15 giây. Sau khi xóa hàng loạt, focus chuyển tới nút "Hoàn tác".
- **Giờ nhắc** so trong ngày học (xem dòng "Dải nhắc học" ở trên), cho cả dải nhắc và thông báo.
- Bỏ `bin/vercel` (không dùng; chủ dự án deploy từ GitHub). Danh sách bảng của sao lưu có test đối chiếu với các bảng của DB. Tra tên trường JSON dùng `Object.hasOwn`.

