# Kotoba mỗi ngày — Thiết kế giai đoạn 1

Ngày: 2026-12-09 · Trạng thái: đã duyệt hướng tiếp cận (chủ dự án: "ok duyệt, làm luôn đi")

Tài liệu yêu cầu gốc: [docs/requirements.md](../../requirements.md). Mọi số mục (§4, §5…) dưới đây trỏ vào file đó. Tài liệu này không lặp lại yêu cầu; nó ghi **phạm vi giai đoạn 1**, **cách làm đã chốt** và **các quyết định ở chỗ yêu cầu chưa rõ**. Khi hai tài liệu mâu thuẫn, yêu cầu gốc thắng, trừ những chỗ ghi "Quyết định" ở đây (đã có lý do).

## 1. Mục đích

Chủ dự án tự học từ vựng tiếng Nhật mỗi ngày và đang ghi từ theo định dạng văn bản tự do (§4). Giai đoạn 1 phải cho ra **một app dùng được hằng ngày**: nạp từ (JSON, CSV, văn bản tự do), học theo FSRS 5–15 phút, quản lý tập thẻ, sao lưu, chạy offline như PWA. Từ điển offline, phương pháp học nâng cao và luyện tập là giai đoạn 2–4.

Thất bại dù "chạy được" nếu: mất dữ liệu học (migrate, khôi phục, xóa tập), lịch ôn sai (thẻ ra sai lúc, giới hạn từ mới không đúng, ngày mới không đổi lúc 4:00), parser văn bản tự do đoán sai trường với dữ liệu thật của chủ dự án, hoặc app chậm/lỗi trên điện thoại.

## 2. Phạm vi

### Trong giai đoạn 1 (theo §11.1)

- Khung dự án, môi trường chạy (Docker), lint, test, CI/deploy workflow, `_headers`.
- IndexedDB (Dexie) với schema đầy đủ của §4 (cả các bảng dùng ở giai đoạn sau, để khỏi migrate sớm).
- Tập thẻ: tạo, đổi tên, mô tả, màu, tập con, gộp, chuyển từ, lưu trữ, xóa (xóa từ hoặc chuyển từ), giới hạn từ mới riêng, xuất JSON và văn bản tự do.
- Nhập 4 bước: JSON, CSV, văn bản tự do, có xem trước sửa được, xử lý trùng. **Không** có kiểm tra chéo từ điển (gợi ý 抱, 参列, しゅえい, điền Hán Việt): giai đoạn 2.
- Kho từ: danh sách tập, bảng từ cuộn ảo, lọc, sắp xếp, thao tác hàng loạt, form thêm/sửa đầy đủ (kể cả ảnh), danh sách thẻ và lịch sử chấm.
- Học hôm nay với FSRS: thẻ `recognize`, `recall` và `kanjiReadings` (từ khối cách đọc), lật thẻ và gõ đáp án, hoàn tác nhiều cấp, phím tắt, thẻ hay quên, cảnh báo dồn thẻ, "+5 từ mới", màn hình hoàn thành, kho trống.
- Cài đặt (§5 + giao diện, phát âm), sao lưu và khôi phục, nhắc sao lưu 14 ngày, file nhắc .ics, dải nhắc, thông báo cục bộ, trang Giới thiệu, vùng nguy hiểm.
- PWA: cài được, chạy offline, báo "Có bản mới, tải lại?".
- Thống kê cơ bản (mục 9 dưới đây).
- Interface provider của §10 (chỉ định nghĩa và bản cục bộ đơn giản).

### Ngoài giai đoạn 1

Tra từ, trang Hán tự, vẽ chữ, bộ thủ, script dữ liệu từ điển (GĐ2); Hán Việt → On, họ chữ, câu chuyện kanji, mở khóa ba cấp, `reading`/`cloze`, furigana mờ dần, dán câu, tab Luyện tập (GĐ3); phân biệt, rảnh tay, shadowing, cao độ, chia động từ, đóng băng chuỗi, câu hỏi thói quen, phiên 2 phút, độ sẵn sàng JLPT (GĐ4); đồng bộ (GĐ5). Tab **Tra từ** và **Luyện tập** vẫn có trên thanh điều hướng (§6 đòi sáu mục) nhưng hiện trạng thái trống: "Tính năng này có ở giai đoạn 2/3".

## 3. Hướng tiếp cận

| Cách | Đánh đổi | Kết luận |
|---|---|---|
| **A. Bộ công nghệ §3, logic thuần tách khỏi UI** (Vite + React + TS strict, Dexie, ts-fsrs, wanakana, vite-plugin-pwa; mọi luật nằm trong `src/lib/*` thuần, có Vitest; UI mỏng) | Phải viết tay vài thành phần UI nhỏ (dialog, toast, biểu đồ SVG) | **Chọn.** Đúng §3, dễ test các tiêu chí §11, bundle nhỏ |
| B. Thêm thư viện UI/biểu đồ (MUI, Chart.js…) | Nhanh hơn chút, nhưng vi phạm "không dùng thư viện UI nặng" và ngân sách 1 MB | Loại |
| C. Framework khác (Next.js, SvelteKit) | Trái §3, không cần SSR | Loại |

Chủ dự án duyệt hướng A.

## 4. Môi trường chạy

Máy không cài Node. Theo cách của dự án aws-quiz:

- `bin/n <lệnh>`: chạy trong `node:22` (`docker run --rm -i -v $PWD:/app -w /app -u $(id -u):$(id -g) -e HOME=/tmp -p ${PORT:-5173}:5173 node:22 …`). Ví dụ `bin/n npm install`, `bin/n npm test`, `bin/n npm run dev -- --host 0.0.0.0`.
- `bin/e2e [args]`: build rồi chạy Playwright trong `mcr.microsoft.com/playwright:v<phiên bản @playwright/test>-noble` (đã có sẵn image v1.65.2 trên máy).
- Phiên bản thư viện đã kiểm tra trên npm (12/2026): ts-fsrs 6.0.1, dexie 4.4.7, wanakana 5.3.1, vite-plugin-pwa 2.0.0, @tanstack/react-virtual 3.14.x, react-router-dom 7.x, vite 8.x, @playwright/test 1.65.2. Nếu vite-plugin-pwa chưa hỗ trợ vite 8 thì dùng vite 7 (ghi lý do vào README).

## 5. Cấu trúc mã

```
bin/                 n, e2e
src/
  main.tsx, App.tsx  router (HashRouter), layout, thanh điều hướng
  db/                schema Dexie (db.ts), kiểu (types.ts), repo/hàm truy cập theo bảng
  lib/
    srs/             fsrs.ts (bọc ts-fsrs), day.ts (mốc ngày), queue.ts (hàng đợi), format.ts (nhãn khoảng)
    kana/            normalize.ts (chuẩn hóa đáp án), detect.ts (isKana/isKanji…)
    import/          normalizeJson.ts, parseCsv.ts, parseFreeText.ts, detectFormat.ts, plan.ts (kế hoạch ghi)
    export/          freeText.ts, json.ts, backup.ts
    ics.ts, stats.ts, ids.ts, providers.ts (§10)
  features/
    study/ deck/ import/ stats/ settings/ lookup/ practice/ (2 cái cuối là trạng thái trống)
  ui/                Dialog, Toast (có Hoàn tác), Button, Tabs, Badge, Chart (SVG), CharGrid (ô genkō yōshi)
  styles/            biến màu, theme sáng/tối
public/
  samples/           sample-2.json, sample-n5.json (15 từ), sample-freetext.txt
  _headers, icons
tests/ (hoặc cạnh file, *.test.ts) · e2e/ (Playwright)
```

Logic thuần (`src/lib`) không import Dexie hay React. Lớp `src/db` gói Dexie; component chỉ gọi hàm trong `db/` và `lib/`.

## 6. Dữ liệu

### 6.1 Schema Dexie v1

Bảng và chỉ mục (kiểu đúng như §4):

- `decks`: `id, parentId, name`
- `notes`: `id, deckId, [word+reading], updatedAt, *tags, jlpt`
- `cards`: `id, noteId, kind, fsrs.due, fsrs.state, suspended`
- `reviewLogs`: `id, cardId, reviewedAt, mode`
- `kanjiNotes`: `char`
- `confusionPairs`: `[a+b]`
- `meta`: `key` — chứa `settings`, `lastBackupAt`, `extraNew:<dayKey>`, `schemaVersion` app.

`id` dùng `crypto.randomUUID()`. Thời gian là epoch ms. `Card.fsrs` lưu đúng kiểu `Card` của ts-fsrs với `due`/`last_review` đổi sang số (ms) khi ghi và đổi lại `Date` khi đưa vào ts-fsrs (hàm `toFsrs/fromFsrs` trong `lib/srs/fsrs.ts`). Tương tự `fsrsLog`.

Mọi thay đổi schema sau này: tăng `db.version(n)` kèm `.upgrade()`; có test mở DB phiên bản cũ có dữ liệu rồi nâng cấp.

`navigator.storage.persist()` gọi khi app khởi động lần đầu có dữ liệu (sau lần nhập đầu tiên), kết quả hiện ở Cài đặt.

### 6.2 Note sinh thẻ nào

- Từ thường: sinh một thẻ cho mỗi kiểu trong `settings.enabledKinds` ∩ {`recognize`, `recall`} (mặc định cả hai). **Quyết định:** GĐ1 tạo luôn thẻ `recall` (§11.1 đòi recognize và recall); luật mở khóa dần §7.1 thêm ở GĐ3. Nhờ luật hoãn thẻ cùng từ (§5.4), hai thẻ không ra cùng ngày.
- Bật thêm một kiểu trong Cài đặt thì tạo thẻ còn thiếu cho mọi note; tắt thì không xóa thẻ mà loại kiểu đó khỏi hàng đợi.
- Note từ **khối cách đọc**: `word` = chữ Hán, `reading` = các cách đọc bỏ dấu chấm nối bằng `、`, `readingDotted` = bản có dấu chấm, `meaning` = `"Cách đọc: " + readingDotted`. Chỉ sinh một thẻ `kanjiReadings`. Đồng thời ghi `KanjiNote.readings` cho chữ đó. Mặt trước là chữ Hán, mặt sau là các cách đọc.

### 6.3 Cài đặt mặc định

Theo bảng §5: `desiredRetention 0.9`, `learningSteps ['1m','10m']`, `relearningSteps ['10m']`, `newPerDay 10`, `maxReviewsPerDay 200`, `maximumInterval 3650`, `dayStartsAt 4`, `fuzz true`. Thêm: `enabledKinds ['recognize','recall']`, `reminderTime '20:00'`, `autoPlayAudio false`, `showHanviet true`, `furiganaMode 'auto'`, `minDailyGoal 5`, `streakFreezesPerWeek 1` (dùng ở GĐ4), `theme 'auto'`, `speechRate 1`, `leechAutoSuspend false`, `studyMode 'flip'`, `cardDirection 'mixed'`, `selectedDeckIds []` (rỗng = tất cả). Settings lưu một bản ghi `meta['settings']`, đọc qua hàm có giá trị mặc định cho trường thiếu (để thêm trường mới không cần migrate).

## 7. Lịch ôn và hàng đợi (`lib/srs`)

### 7.1 Ngày học

`dayKey(ts, dayStartsAt)` = ngày lịch địa phương (YYYY-MM-DD) của `ts − dayStartsAt giờ`. `dayStart(ts)` / `nextDayStart(ts)` tính tương ứng. "Đến hạn hôm nay" = `due < nextDayStart(now)`. Test phải chạy với múi giờ cố định (`TZ=Asia/Ho_Chi_Minh` trong script test) và kiểm tra quanh mốc 3:59/4:00.

### 7.2 FSRS

`createScheduler(settings)` gọi `fsrs({ request_retention, maximum_interval, enable_fuzz, learning_steps, relearning_steps })` của ts-fsrs 6. Không tự viết thuật toán. `previewIntervals(card, now)` trả 4 nhãn cho bốn nút qua `format.ts`: `< 1 ph`, `10 ph`, `3 giờ`, `3 ngày`, `1,2 tháng`, `1,5 năm` (dấu phẩy thập phân, tháng = 30 ngày, năm = 365 ngày).

### 7.3 Đếm trong ngày

Tính lại từ `reviewLogs` (`mode 'srs'`, `reviewedAt ≥ dayStart`):
- **Giới hạn "từ mới" đếm theo từ (note), không theo thẻ** (**Quyết định**, đúng chữ "Từ mới mỗi ngày" của §5). Một note là "từ mới" khi mọi thẻ của nó còn ở trạng thái New và chưa có log nào. Thẻ đầu tiên của note được chấm thì note tính là đã giới thiệu hôm nay. Các thẻ New còn lại của một note đã giới thiệu (ví dụ thẻ `recall` ra vào hôm sau) **không** tính vào giới hạn từ mới; chúng đi vào hàng đợi như thẻ ôn và tính vào giới hạn lượt ôn.
- **Số từ mới đã học hôm nay** = số note có log đầu tiên (log sớm nhất của note) nằm trong hôm nay.
- **Số lượt ôn đã làm** = log hôm nay của thẻ không phải "thẻ đầu tiên của từ mới".
- **Giới hạn chồng nhau**: giới hạn chung luôn áp dụng. Mỗi tập có đặt `newPerDay` tạo thêm một giới hạn cho cả cây con của nó, đếm số từ mới đã học hôm nay trong cả cây con đó. Một từ chỉ được ra nếu mọi giới hạn trên đường từ tập của nó lên gốc (và giới hạn chung) đều còn chỗ. Học "Tất cả" hay nhiều tập cùng lúc: các giới hạn riêng vẫn giữ, nằm bên trong giới hạn chung.
- **"+5 từ mới hôm nay"** cộng 5 vào giới hạn chung và vào mọi giới hạn riêng cho riêng ngày hôm đó (`extraNew:<dayKey>`).

### 7.4 Dựng hàng đợi (hàm thuần)

`buildQueue({cards, notes, decks, logsToday, settings, now, deckIds, direction})` trả về danh sách thẻ theo §5:
1. Thẻ Learning/Relearning có `due ≤ now`, sắp theo `due`.
2. Thẻ Review đến hạn hôm nay (cắt theo giới hạn ôn còn lại) xen với thẻ New (cắt theo giới hạn mới còn lại, theo thứ tự `note.createdAt`): cứ 3 thẻ ôn chèn 1 thẻ mới; hết ôn thì ra hết thẻ mới còn lại.
3. Hết thẻ: thẻ Learning có `due ≤ now + 20 phút` (học trước).
- Loại: `suspended`, `buriedUntil > now`, kiểu không bật, kiểu không khớp `direction` (`ja-vi` = recognize + kanjiReadings, `vi-ja` = recall, `mixed` = tất cả), note không thuộc cây tập đã chọn, tập đã lưu trữ.
- Học một tập = tập đó và mọi tập con (đệ quy).

Sau mỗi lần chấm, phiên gọi lại `buildQueue` (đủ nhanh với 10.000 từ nếu lọc qua chỉ mục `fsrs.due`; đo trong test hiệu năng đơn giản).

### 7.5 Chấm, hoãn, hoàn tác

`grade(cardId, rating, {durationMs, typedAnswer})` trong một transaction Dexie:
1. `scheduler.next(card, now, rating)` → thẻ mới + log.
2. Ghi thẻ, thêm `ReviewLog` (`mode 'srs'`).
3. **Hoãn thẻ cùng từ**: mọi thẻ khác của note chưa có `buriedUntil` đủ xa được đặt `buriedUntil = nextDayStart(now)`. Ngoại lệ: thẻ đang ở Learning/Relearning của chính note không bị hoãn (để bước học 1/10 phút chạy đúng).
4. Thẻ hay quên: nếu `lapses ≥ 8` và `leechAutoSuspend` thì `suspended = true`.
5. Đẩy vào **ngăn hoàn tác trong bộ nhớ** một bản ghi `{cardBefore, siblingsBefore: [{id, buriedUntil}], logId, suspendedBefore}`.

`undo()` lấy bản ghi trên cùng, trong một transaction: khôi phục thẻ, khôi phục `buriedUntil` của thẻ anh em, xóa log. Bộ đếm tự đúng vì tính từ log. Ngăn hoàn tác mất khi tải lại trang (**Quyết định**: đơn giản nhất; ghi README).

### 7.6 Thẻ hay quên, cảnh báo dồn thẻ

- "Hay quên" = `fsrs.lapses ≥ 6` (tính, không lưu tag). Hiện nhãn trên thẻ và trong Kho từ, kèm gợi ý "Viết mẹo nhớ cho từ này" mở form sửa ở trường mẹo nhớ.
- Dồn thẻ: dự báo số thẻ Review đến hạn mỗi ngày trong 7 ngày tới (theo `fsrs.due`); nếu ngày lớn nhất > 1,5 × trung bình 7 ngày và ngày lớn nhất ≥ 20 thẻ, hiện dải khuyên giảm từ mới. (**Quyết định**: ngưỡng 20 để tránh báo với kho nhỏ.)

## 8. Nhập (`lib/import`)

### 8.1 Nhận dạng định dạng

`detectFormat(text, fileName?)`: bỏ BOM; `.json` hoặc nội dung bắt đầu bằng `[`/`{` → JSON; `.csv` → CSV; còn lại → văn bản tự do. JSON có `"app": "kotoba"` và `"kind": "backup"` → luồng **khôi phục sao lưu** (mục 10), không đi qua 4 bước.

### 8.2 JSON (`normalizeJson`)

Theo §4: mảng hoặc `{words}`, `{deck, words}`; tên trường thay thế; `jlpt` số → `N5`; `tags` chuỗi có phẩy → mảng; `example`+`example_vi` → một ví dụ; `reading` romaji (chỉ chữ Latin, dấu cách, `'`, `-`) → hiragana bằng wanakana; từ chỉ có kana → `reading = word`; cách đọc có dấu chấm → `readingDotted` giữ, `reading` bỏ dấu. Mục thiếu `word` hoặc `meaning` → lỗi kèm số thứ tự (bắt đầu từ 1). JSON hỏng → một lỗi có thông điệp tiếng Việt kèm vị trí nếu trình duyệt cho biết, **không ghi gì**.

### 8.3 CSV (`parseCsv`)

Dòng đầu là tiêu đề, tên cột như tên trường JSON (kể cả tên thay thế), phân tách `,` hoặc `;` hoặc tab (đoán theo dòng đầu), có ngoặc kép kiểu RFC 4180. Mỗi dòng thành một object rồi đi qua `normalizeJson`. **Quyết định:** CSV không có dòng tiêu đề nhận ra được → báo lỗi gợi ý dùng văn bản tự do.

### 8.4 Văn bản tự do (`parseFreeText`)

Hàm thuần `parseFreeText(text) → { items: FreeTextItem[] }`, mỗi item có `line` (số dòng nguồn, hoặc khoảng dòng với khối), `source`, `kind: 'word' | 'kanjiReadings'`, các trường, `status: 'ok' | 'warning' | 'error'`, `warnings: {code, message, suggestion?}[]`.

Luật theo §4 bước 1–9, chi tiết hóa:
- Ký tự kana: hiragana, katakana, `ー`, `・`; cách đọc được phép có `.`. Chữ Hán: khối CJK Unified Ideographs (cả Extension A) và `々`.
- **Từ**: phần trước dấu ngăn đầu tiên trong `, 、 ， \t`. Không có dấu ngăn đó thì lấy token đầu (tách theo khoảng trắng) nếu chứa chữ Nhật (**Quyết định**).
- **Cách đọc**: phần còn lại (đã bỏ khoảng trắng đầu) bắt đầu bằng chuỗi kana → cắt chuỗi đó và các dấu ngăn liền sau (`, _ - ` khoảng trắng, `、`, `，`). Từ chỉ có kana → cách đọc là chính từ, không tìm thêm.
- **Hán Việt**: chỉ tìm khi từ có chữ Hán. Là chuỗi dài nhất các token liên tiếp (tách theo khoảng trắng, đã bỏ dấu ngăn bám hai đầu token) mà mỗi token là **một âm tiết tiếng Việt viết hoa**: chỉ gồm chữ cái tiếng Việt (không chữ số, không ký tự khác), có ít nhất một nguyên âm (A Ă Â E Ê I O Ô Ơ U Ư Y, kể cả có dấu), và mọi chữ cái là chữ hoa (`token === token.toLocaleUpperCase('vi') && token !== token.toLocaleLowerCase('vi')`). Nhờ vậy "N3", "TV" (không nguyên âm) không bị nhận nhầm. Lấy ra khỏi phần nghĩa. Số âm tiết ≠ số chữ Hán trong từ → cảnh báo `hanviet-count`. Hiện chỉ có 8 dòng mẫu thật; khi chủ dự án gửi thêm dữ liệu thật, bổ sung vào bộ test parser.
- **Nghĩa**: phần còn lại; bỏ dấu ngăn thừa đầu/cuối (`, _ -` khoảng trắng); quanh mỗi dấu phẩy chuẩn hóa thành `", "`; gộp khoảng trắng; trong ngoặc bỏ khoảng trắng sát ngoặc (`( đồ ăn )` → `(đồ ăn)`, đúng bảng kết quả mong đợi); giữ `;`. Nghĩa rỗng → lỗi `missing-meaning`.
- **Khối cách đọc**: dãy dòng liền nhau, mỗi dòng chỉ gồm kana (có thể có `.`), không có dấu phẩy, cộng các dòng ghi chú trong ngoặc. Ghi chú dạng `( N cách đọc )` → `expectedCount = N`. Dòng ngay trước khối là một chữ Hán đứng riêng (một ký tự Hán, không gì khác) → gắn vào chữ đó (dòng chữ Hán đó không thành mục riêng). Không có → `status 'error'`, cảnh báo `block-no-kanji` ("Khối cách đọc chưa có chữ Hán"), người dùng phải gõ chữ ở ô Từ thì mới ghi được. Số cách đọc < `expectedCount` → cảnh báo `block-missing-readings` ("ghi chú nói 3 cách đọc nhưng chỉ có 2").
- Dòng `#…` và dòng trống: bỏ. Dòng không ra được từ → lỗi `unparseable`.
- GĐ2 sẽ thêm bước 8 (kiểm tra chéo) như một hàm riêng `crossCheck(items, dict)` gắn thêm gợi ý; GĐ1 không gọi.

Bảng kết quả mong đợi §4 thành unit test, với các cột/ cảnh báo phụ thuộc từ điển (gợi ý 抱, 参列, しゅえい, "Thiếu Hán Việt") đánh dấu `it.todo('GĐ2: …')`. Cảnh báo "ghi chú nói 3 cách đọc nhưng chỉ có 2" và "chưa có chữ Hán" test ngay ở GĐ1.

### 8.5 Kế hoạch ghi (`plan.ts`) và xử lý trùng

`planImport(items, target, existing, options)` thuần, trả `{ toCreate, toUpdate, toMove, skipped, errors, newDecks }` để hiện xem trước và để ghi.
- Đích: tập có sẵn, hoặc tập mới (tên, tập cha). Mục JSON có `deck` → về tập tên đó (tìm theo tên đầy đủ "Cha › Con" rồi theo tên, không có thì tạo tập gốc mới). File `{deck, words}` → bước 2 chọn sẵn "Tạo tập mới" với tên đó (hoặc tập có sẵn trùng tên).
- Khóa trùng `word + reading` (reading đã bỏ dấu chấm). **Ngoại lệ — khối cách đọc**: note `kanjiReadings` trùng theo **chữ Hán** (mỗi chữ chỉ có một note khối cách đọc), vì `reading` của nó là cả danh sách cách đọc và sẽ đổi khi người dùng bổ sung cách đọc thiếu. Cập nhật thì thay danh sách cách đọc, giữ thẻ và tiến độ, và cập nhật `KanjiNote.readings`. (**Quyết định**.)
  - Trùng trong tập đích: "Cập nhật nội dung, giữ tiến độ" (mặc định) hoặc "Bỏ qua". Cập nhật chỉ ghi đè các trường có trong mục nhập; đếm là "cập nhật" kể cả khi nội dung giống hệt (tiêu chí §11 đòi "2 từ cập nhật").
  - Trùng ở tập khác: hỏi một lần cho cả đợt: "Giữ ở tập cũ" (bỏ qua), "Chuyển sang tập này" (đổi `deckId`, cập nhật nội dung, giữ thẻ), "Tạo bản riêng" (note mới trong tập đích).
- Ghi trong **một transaction**; lỗi giữa chừng thì không ghi gì.

### 8.6 Giao diện 4 bước (`features/import`)

1. Nguồn: ô dán, chọn file (.txt/.csv/.json), nút tải file mẫu (JSON 2 từ, văn bản tự do mẫu) và "Dùng bộ mẫu N5" (15 từ N5, nhập thẳng vào tập "Mẫu N5").
2. Đích: "Tạo tập mới" (tên, tập cha) / "Thêm vào tập có sẵn" (danh sách thả xuống có ô tìm).
3. Xem trước: tóm tắt (số mới, cập nhật, chuyển, bỏ qua, lỗi kèm số thứ tự + lý do); bảng có cột trạng thái, sửa trực tiếp từng ô (từ, cách đọc, nghĩa, Hán Việt, từ loại, JLPT, tag), lọc "chỉ dòng có cảnh báo/lỗi", nút "Dùng gợi ý" mỗi gợi ý và "Áp dụng mọi gợi ý" (GĐ1 hiếm khi có gợi ý, nhưng cơ chế có sẵn). Sửa ô thì chạy lại kiểm tra dòng đó. Bảng dài dùng cuộn ảo.
4. Xác nhận: ghi, hiện kết quả, nút "Học ngay" và "Xem trong Kho từ".

## 9. Màn hình

Thanh điều hướng sáu mục: **Học hôm nay** (mặc định, huy hiệu số thẻ còn lại), **Luyện tập** (trống), **Tra từ** (trống), **Kho từ**, **Thống kê**, **Cài đặt** (gồm Nhập, Sao lưu, Nhắc học, Giới thiệu). Đáy màn hình trên điện thoại (`< 768px`, có `env(safe-area-inset-bottom)`), trên cùng trên máy tính. Tiêu đề tab "(12) Kotoba" khi còn thẻ, "Kotoba" khi hết. Route (hash): `#/`, `#/practice`, `#/lookup`, `#/decks`, `#/decks/:id`, `#/notes/new`, `#/notes/:id`, `#/import`, `#/stats`, `#/settings`, `#/about`.

- **Học hôm nay** (§6.1): ba số Mới/Đang học/Cần ôn, chuỗi ngày, tiến độ so với `minDailyGoal`; chọn tập (nhiều), kiểu ôn (lật/gõ), chiều thẻ; thẻ với ô genkō yōshi (`CharGrid`, ô có chữ thập mờ, chữ Klee One); nhãn JLPT, tag, "Từ mới", "Hay quên"; mặt sau đủ trường, câu ví dụ tô đậm từ đang học, mẹo nhớ (chỉ hiện sau khi lật; tự mở khi bấm Quên), phát âm, "Sửa"; chip chữ Hán hiện nhưng **chưa bấm được** (trang Hán tự ở GĐ2). Bốn nút chấm có nhãn khoảng; phím tắt Space/Enter, 1–4, P, U, E; chạm thẻ để lật. Màn hình hoàn thành có con dấu 済 (hiệu ứng đóng dấu, tắt khi reduced-motion), số ngày chuỗi, số lượt, giờ quay lại; nút "Học thêm 5 từ" và "Luyện tập tự do" (GĐ1: nút này dẫn tới tab Luyện tập đang trống). Kho trống: nút Nhập và "Dùng bộ mẫu N5". Dải cảnh báo dồn thẻ, dải nhắc học, dải nhắc sao lưu.
- **Chế độ gõ**: thẻ `recall` → gõ cách đọc hoặc chữ (chuẩn hóa §5: romaji→kana bằng wanakana, katakana→hiragana, bỏ dấu cách/dấu câu; nhận mọi cách đọc tách bởi `、` hoặc `/`; khớp nếu bằng `reading` hoặc `word`). Thẻ `recognize` → gõ nghĩa tiếng Việt, khớp nếu sau khi viết thường, bỏ dấu tiếng Việt, gộp khoảng trắng mà bằng một trong các phần của nghĩa tách bởi `,` hoặc `;` (**Quyết định**: §5 chỉ định chuẩn hóa kana; với nghĩa tiếng Việt chọn cách đơn giản này). Thẻ `kanjiReadings` → gõ một trong các cách đọc. Ô gõ hiện kana chuyển từ romaji ngay bên dưới. Đúng → tô sẵn Nhớ, sai → tô sẵn Quên; đọc kết quả qua `aria-live`.
- **Kho từ** (§6.4): cột tập (cây, tên, số từ, số đến hạn, nút Học, menu: đổi tên/mô tả/màu, đặt từ mới mỗi ngày, gộp vào…, lưu trữ, xuất JSON, xuất văn bản tự do, xóa); bảng từ cuộn ảo (`@tanstack/react-virtual`) có tìm, lọc trạng thái/tag/JLPT, sắp xếp; trạng thái từ = trạng thái "yếu nhất" của các thẻ: Mới, Đang học, Đang nhớ, Đã thuộc (`scheduled_days ≥ 21`), Tạm ẩn; thao tác hàng loạt (gắn/bỏ tag, tạm ẩn/bỏ tạm ẩn, học lại từ đầu = đặt lại FSRS, chuyển tập, xóa có toast Hoàn tác giữ 8 giây). Form thêm/sửa: mọi trường của Note (ví dụ nhiều dòng, ảnh dán/chọn thu nhỏ ≤ 400 px thành data URL, `soundAlike`), xem trước thẻ, danh sách thẻ kèm lịch (đến hạn, độ ổn định, lần quên) và lịch sử chấm.
- **Xóa tập**: hộp thoại chọn "Xóa luôn các từ" hoặc "Chuyển các từ sang tập…"; tập con đi theo cùng lựa chọn. Chuyển giữ nguyên thẻ và log.
- **Thống kê cơ bản** (§6.5, phần GĐ1): ô số (chuỗi hiện tại và dài nhất, tổng từ, số từ đã thuộc, tỉ lệ nhớ thực tế 30 ngày = tỉ lệ log Review có rating > 1, so với mục tiêu; thời gian học hôm nay = tổng `durationMs`), biểu đồ SVG tự vẽ: dự báo 30 ngày, lịch nhiệt 1 năm, phân bố trạng thái, số từ mới theo tuần (12 tuần); danh sách 20 từ hay quên nhất (nút luyện riêng ở GĐ3). Chuỗi ngày: ngày có số log `srs` ≥ `minDailyGoal`; hôm nay chưa đạt thì chưa làm đứt chuỗi.
- **Cài đặt**: mọi tham số §5 (thanh trượt tỉ lệ nhớ 0,80–0,97 có câu "cao hơn = ôn nhiều hơn"), bước học dạng chuỗi `1m 10m`, kiểu thẻ bật, tự tạm ẩn thẻ hay quên, giao diện, tự phát âm, hiện Hán Việt, furigana (lưu, dùng ở GĐ3), tốc độ giọng, mục tiêu tối thiểu, trạng thái lưu trữ bền (`persist()`), Nhập, Sao lưu/Khôi phục, Nhắc học, Giới thiệu, Vùng nguy hiểm (gõ "XÓA").
- **Trống**: Luyện tập, Tra từ.

UI theo §9: màu, phông (Google Fonts kèm font dự phòng), cỡ chữ ≥ 13 px, vùng chạm ≥ 44 px, `lang="ja"` cho mọi chữ Nhật, viền focus rõ, không `alert/confirm/prompt`, chỉ hai hiệu ứng (lật, đóng dấu), không tràn ngang ở 360 px, lỗi tiếng Việt dễ hiểu (Error Boundary bắt lỗi, không hiện stack).

Phát âm: Web Speech API, chọn giọng `ja-JP` (và `vi-VN` khi cần); không có giọng thì ẩn nút; tốc độ theo cài đặt; tự phát khi lật nếu bật.

## 10. Sao lưu, khôi phục, nhắc học

- **Sao lưu**: file `kotoba-backup-YYYY-MM-DD.json` = `{ app: 'kotoba', kind: 'backup', schemaVersion, exportedAt, decks, notes, cards, reviewLogs, kanjiNotes, confusionPairs, meta }` (meta gồm settings). Ghi `lastBackupAt`. Nhắc sao lưu khi có dữ liệu và quá 14 ngày.
- **Khôi phục**: kiểm tra cấu trúc và `schemaVersion` (cũ hơn thì chạy migrate dữ liệu trong bộ nhớ), hộp thoại xác nhận "thay toàn bộ dữ liệu hiện tại", rồi xóa sạch và ghi lại trong một transaction. **Quyết định**: khôi phục là thay thế toàn bộ, không trộn. Test vòng: sao lưu → xóa → khôi phục → so sánh sâu từng bảng giống hệt.
- **Xuất tập**: JSON (định dạng nhập §4, có `deck`) và văn bản tự do (`word,reading meaning HÁNVIỆT`, khối cách đọc xuất lại thành dòng chữ Hán + các dòng cách đọc); xuất rồi nhập lại phải ra cùng nội dung (test).
- **.ics**: `VCALENDAR` + `VEVENT` giờ địa phương thả nổi (`DTSTART:YYYYMMDDTHHMMSS`, không `Z`), `RRULE:FREQ=DAILY`, `VALARM` `TRIGGER:PT0M`, `SUMMARY:Học Kotoba mỗi ngày`, `UID` cố định theo máy, CRLF, gấp dòng 75 octet. Test đối chiếu chuỗi.
- **Dải nhắc**: app đang mở, đã qua `reminderTime` hôm nay và còn thẻ → dải trên đầu trang (đóng được trong ngày).
- **Thông báo cục bộ**: Cài đặt có nút "Cho phép thông báo"; khi mở app ở chế độ đã cài (`display-mode: standalone`), đã qua giờ nhắc, còn thẻ, chưa báo hôm nay → `registration.showNotification`. Không push server.

## 11. PWA, hiệu năng, triển khai

- `vite-plugin-pwa`, `registerType: 'prompt'`: toast "Có bản mới, tải lại?" (nút Tải lại), không tự tải lại. Precache app shell; runtime cache `CacheFirst` cho Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`). Manifest: tên "Kotoba mỗi ngày", tên ngắn "Kotoba", màu `#1d2f57`, icon 192/512/maskable (tạo một lần bằng `@vite-pwa/assets-generator` từ SVG, commit PNG).
- Ngân sách: JS lần đầu < 1 MB gzip (dự kiến ~250 KB). Script `npm run size` đo gzip các chunk được `index.html` tải và fail nếu vượt; chạy trong CI. Tách route nặng (Thống kê, Nhập, Kho từ) bằng `React.lazy`.
- `public/_headers`: `/assets/*` và `/dict/*` cache 1 năm immutable; `/index.html`, `/sw.js`, `/` `no-cache`; CSP: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; worker-src 'self'; manifest-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`.
- `.github/workflows/ci.yml`: trên push/PR: `npm ci`, lint, typecheck, `vitest run`, build, `npm run size`, rồi `cloudflare/wrangler-action` `pages deploy dist --project-name=kotoba --branch=<nhánh>` (main = production, PR = bản xem trước). Bí mật `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; bước deploy bỏ qua nếu thiếu bí mật. README hướng dẫn từng bước (§12). Không push hay deploy gì từ máy.

## 12. Kiểm thử

- **Vitest** (logic, `jsdom` cho component cần thiết, `fake-indexeddb` cho lớp `db`): `lib/srs` (mốc ngày, hàng đợi, giới hạn, xen 3:1, học trước 20 phút, hoãn thẻ cùng từ, nhãn khoảng), `lib/kana`, `lib/import/*` (JSON, CSV, văn bản tự do theo bảng §4), `plan`, `export`, `backup`, `ics`, `stats`; lớp `db` cho các tiêu chí cần IndexedDB (nhập lại giữ tiến độ, xóa tập chuyển từ, hoàn tác 3 lần, học tập cha/con, vòng sao lưu).
- **Playwright** (`bin/e2e`): dùng bộ mẫu N5 → học → chấm → hoàn tác; nhập văn bản tự do mẫu vào tập mới rồi nhập thêm 3 dòng vào chính tập đó; không tràn ngang ở 360 px trên mọi route; đi hết luồng học bằng bàn phím; offline: tải trang, `context.setOffline(true)`, tải lại, vẫn học được.
- **Kiểm tra tay** (ghi trong README): Lighthouse (chạy `npx lighthouse` trong image Playwright nếu được, không thì hướng dẫn tay), cài PWA trên điện thoại.
- README có bảng **tiêu chí §11 → test tương ứng / trạng thái** (tiêu chí của GĐ2–4 ghi "giai đoạn sau").

## 13. Để lại cho người làm

Chi tiết thành phần UI, tên biến, cách chia commit, cấu hình ESLint (dùng `typescript-eslint` cấu hình khuyến nghị + `react-hooks`), cách vẽ biểu đồ SVG, nội dung 15 từ N5 mẫu (phải là từ N5 thật, có cách đọc, nghĩa tiếng Việt, Hán Việt nếu có kanji, ít nhất 5 từ có câu ví dụ). Mọi quyết định thêm ghi vào `README.md` mục "Quyết định".

## 14. Báo cáo cuối giai đoạn

Chạy toàn bộ test (Vitest + Playwright), cập nhật README (cách chạy, cách deploy, bảng tiêu chí, quyết định), báo cáo đã làm/còn lại/đã quyết định, rồi **dừng chờ chủ dự án xác nhận** trước khi sang giai đoạn 2 (§11).
