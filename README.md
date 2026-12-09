# Kotoba mỗi ngày

Ứng dụng web học từ vựng tiếng Nhật theo lặp lại ngắt quãng, chạy hoàn toàn trong trình duyệt.

## Chạy dự án

Máy không cài Node; mọi lệnh chạy qua Docker (`node:22`) bằng `bin/n`.

```
bin/n npm install      # cài phụ thuộc
bin/n npm run dev      # chạy thử tại http://localhost:5173
bin/n npm test         # kiểm thử đơn vị
bin/n npm run lint
bin/n npm run typecheck
bin/n npm run build
bin/e2e                # build + Playwright (Docker)
```

## Quyết định

- tsconfig tách thành `tsconfig.json` (gốc tham chiếu), `tsconfig.app.json`, `tsconfig.node.json` theo mẫu Vite.
- Giữ vite 8 vì vite-plugin-pwa 2.0 cài sạch với nó (không cần ghim vite 7).
- Không cần `@types/wanakana`: wanakana v5 có sẵn kiểu TypeScript. `normalizeKanaAnswer` hạ chữ thường phần Latin trước khi đổi romaji sang kana; dấu `'` được giữ lại vì romaji dùng `n'` cho ん.
- `bin/n` chỉ mở cổng (`-p ${PORT:-5173}:5173`) khi lệnh có `dev` hoặc `preview`, để các lệnh `bin/n npm test` chạy song song không tranh cổng.
- `@playwright/test` ghim đúng `1.65.2` (không dấu mũ) để khớp thẻ ảnh của `bin/e2e`; `@types/node` ở `^22` khớp runtime node:22.
- Hàng đợi học: note "mới" xét trên mọi thẻ của note (kể cả thẻ tạm ẩn hay kiểu đang tắt); mỗi note mới chỉ ra một thẻ, ưu tiên `recognize` > `recall` > `kanjiReadings` trong các thẻ hợp lệ. Thẻ Learning/Relearning không tính vào giới hạn lượt ôn. Thẻ New của note đã bắt đầu vào nhóm ôn không xét `due`. Chọn "Tất cả" = mọi tập gốc chưa lưu trữ (tập có `parentId` trỏ tới tập không tồn tại coi như gốc). Log `newNote` đếm một lần mỗi note (qua `cardId` → thẻ → note; không thấy thẻ thì đếm theo log).
- Chấm điểm: log ghi `newNote = true` khi mọi thẻ của note còn New ngay trước lượt chấm, không xét log (cùng luật với nhóm thẻ mới của `buildQueue`; log luyện tập không ảnh hưởng lịch). "Học lại từ đầu" (`resetProgress`) giữ log nhưng từ đó lại tính là từ mới; `resetProgress` xóa `buriedUntil`, giữ cờ tạm ẩn. Bộ đếm trong ngày lấy log `srs` có `reviewedAt` trong `[dayStart, nextDayStart)`.
- Tự tạm ẩn thẻ hay quên (`leechAutoSuspend`): chỉ khi lượt chấm làm tăng `lapses` và `lapses` mới ≥ 8 (theo §5 "khi đến 8 lần"), nên thẻ người học đã bỏ tạm ẩn không bị ẩn lại ở các lượt sau.
- Ngăn hoàn tác chỉ nằm trong bộ nhớ và thuộc một DB: chấm trên DB khác thì xóa ngăn cũ; `undo(d)` trả `false` nếu bản ghi trên cùng không thuộc `d`. Hoàn tác lượt chấm của thẻ đã bị xóa (cùng note) không tạo lại thẻ. Khôi phục sao lưu cần gọi `clearUndo()`.
- Note khối cách đọc: `updateNote` cập nhật lại `KanjiNote.readings`; xóa note không xóa `KanjiNote` (vì còn từ khóa/câu chuyện của chữ). `ensureCardsForEnabledKinds` bỏ qua note khối cách đọc.
- Nhập JSON/CSV: chuẩn hóa NFKC chỉ cho phần không phải kana/kanji (katakana nửa độ rộng đổi sang toàn độ rộng, kana/kanji giữ nguyên); Hán Việt nhập vào không hợp lệ (không viết hoa, thiếu nguyên âm, có số, hoặc từ không có chữ Hán) vẫn giữ và gắn cảnh báo; từ có chữ Hán mà thiếu cách đọc gắn cảnh báo `missing-reading`; `jlpt` không hợp lệ bị bỏ kèm cảnh báo; CSV cần cột `word`/`kanji` trong dòng tiêu đề; file JSON rỗng báo lỗi; mỗi bản ghi là một mục riêng (gộp trùng thuộc `plan`).
- Nhập văn bản tự do: dòng chỉ gồm kana (có thể có `.`) luôn được coi là dòng khối cách đọc, kể cả khi không có ghi chú `( N cách đọc )`; khối và "chữ Hán đứng ngay trước" xét theo dòng liền nhau thật trong văn bản (dòng trống hoặc dòng `#` làm đứt khối). Theo §4 ("dấu phẩy, dấu cách hoặc `_`", thắng câu "trước dấu ngăn đầu tiên , 、 ， tab" của TK §8.4): từ kết thúc ở dấu ngăn đầu tiên trong `,` `、` tab `_` khoảng trắng; cách đọc là token kế tiếp (cùng bộ dấu ngăn) nếu toàn bộ token là kana (cho phép `.`); phần còn lại là nghĩa và Hán Việt. Từ không có chữ Nhật hoặc có chữ Latin → lỗi `unparseable` (lỗi này mất khi người dùng nhập từ hoặc nghĩa). `source` là dòng gốc sau khi đã đổi `\r\n`, dấu cách toàn góc, NBSP và `，`.
- Khối cách đọc sau khi sửa ô: `block-no-kanji` (lỗi) mất khi ô Từ là đúng một chữ Hán (gõ nhiều chữ vẫn lỗi, vì mỗi chữ chỉ có một note khối cách đọc); `block-missing-readings` là **cảnh báo** (không chặn ghi, theo TK §8.4) và được tính lại từ số cách đọc sẽ ghi, cùng luật với `addNote`: `readingDotted ?? reading` tách theo `、`, so với `expectedCount`. Màn hình sửa ô cách đọc của khối phải cập nhật cả `readingDotted` (hoặc xóa nó) để cảnh báo khớp với thứ được ghi. Bộ kiểm tra `missing-word` bỏ qua mục `kanjiReadings` vì `block-no-kanji` đã báo trường hợp đó.

## Tiêu chí hoàn thành
