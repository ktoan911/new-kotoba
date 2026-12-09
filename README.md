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
- Kế hoạch nhập (`planImport`): trùng trong cùng file thì giữ mục sau, mục trước bỏ qua với lý do "Trùng với dòng N trong file" (N là số thứ tự của mục được giữ, dùng chữ "dòng" cho cả JSON/CSV). Note không lưu kiểu, nên note khối cách đọc có sẵn là note có thẻ `kanjiReadings` (cùng cách nhận với `updateNote`): `loadPlanContext(d)` đọc tập, note và tập id đó (`readingsBlockNoteIds`) để truyền vào `planImport`; không truyền thì mọi note được so như từ thường. Nghĩa của note không ảnh hưởng việc khớp. Từ có cả trong tập đích và tập khác → cập nhật bản trong tập đích; có ở nhiều tập khác → dùng bản đầu tiên. Mục lỗi chỉ vào `errors`, không tham gia gộp trùng.
- Tập khi nhập: "Tạo tập mới" trùng tên với một tập có sẵn cùng tập cha thì dùng luôn tập đó (không tạo tập trùng tên); tập mới người dùng chọn được tạo cả khi mọi mục bị bỏ qua. Mục có `deck` dạng đường dẫn chưa có ("N3 › Bài 5") tạo các tập còn thiếu dưới tổ tiên sâu nhất đã có (so khớp đường dẫn đầy đủ), mỗi (tập cha, tên) chỉ tạo một lần; `deck` một tên không thấy thì tạo tập gốc. Vì `›` là dấu ngăn đường dẫn, tên tập không chứa `›`.
- Ghi nhập (`applyImportPlan`): cập nhật chỉ ghi đè trường mục nhập có giá trị (`tags`/`examples` không rỗng thì thay cả danh sách), không đụng thẻ và `fsrs`. Khối cách đọc khi cập nhật **thay** danh sách cách đọc bằng danh sách trong mục nhập (TK §8.5; nhờ vậy nhập lại bỏ được cách đọc sai), giữ thẻ và tiến độ, cập nhật `KanjiNote.readings`; danh sách mới không có dấu chấm thì xóa `readingDotted` cũ; nghĩa luôn là "Cách đọc: " + danh sách (bản có dấu chấm nếu có). "Chuyển sang tập này" = cập nhật nội dung rồi đổi `deckId`.
- Quản lý tập (`db/decks.ts`): tên tập được cắt khoảng trắng, không được rỗng hay chứa `›`; tập cha phải tồn tại. Đặt cha là chính nó hoặc tập con cháu bị chặn. Gộp tập vào chính nó hoặc vào tập con của nó bị chặn; gộp chuyển note và tập con trực tiếp sang đích, giữ thẻ và log. Xóa tập áp cho cả cây con, **kể cả tập con đã lưu trữ**; "Chuyển các từ sang tập…" không nhận đích nằm trong cây đang xóa. Log ôn giữ nguyên `deckId` cũ (log là lịch sử), nên giới hạn từ mới riêng của tập đích trong hôm nay không tính các từ đã học hôm nay ở tập bị xóa/gộp; giới hạn chung vẫn tính. Xóa hoặc gộp tập thì bỏ id tập đó khỏi `selectedDeckIds` trong cùng giao dịch (danh sách thành rỗng nghĩa là "Tất cả").
- Lưu trữ tập: tập nằm dưới một tập đã lưu trữ cũng coi như lưu trữ (chọn học riêng tập đó không ra thẻ).
- Số liệu ở Kho từ (`listDecksWithCounts`): trả mọi tập (cả tập lưu trữ); "số từ" và "số đến hạn" của một tập tính **cả cây con** (kể cả tập con lưu trữ), vì học tập cha là học luôn tập con. "Đến hạn" đếm **thẻ** (không phải từ) đang ôn hoặc đang học (không tính thẻ Mới), không tạm ẩn, không bị hoãn (`buriedUntil` còn hiệu lực) và có `due` trước mốc đầu ngày học kế tiếp; không xét kiểu thẻ đang tắt hay giới hạn lượt ôn mỗi ngày.
- Xuất tập: JSON đúng định dạng §4 `{deck, words}` (`deck` là đường dẫn "N3 › Bài 5"), mỗi từ chỉ có trường có giá trị trong word, reading (bản có dấu chấm nếu có), meaning, hanviet, pos, jlpt, tags, examples, mnemonic; không xuất `soundAlike`, ảnh, `pitch` (để file chia sẻ gọn; bản sao lưu giữ đủ). Note khối cách đọc xuất thành `{"kind": "kanjiReadings", "word": "抱", "readings": ["かか.える", "だ.く"]}` (không có `meaning`, vì nghĩa luôn là "Cách đọc: …"); nhập JSON nhận lại dạng này thành khối cách đọc. Văn bản tự do: mỗi từ một dòng `từ,cách đọc nghĩa HÁN VIỆT` (từ chỉ có kana thì bỏ phần cách đọc, vì parser lấy chính từ làm cách đọc), khối cách đọc là dòng chữ Hán rồi mỗi cách đọc một dòng. Note nào là khối cách đọc do bên gọi truyền vào (`blockNoteIds`, note có thẻ `kanjiReadings`).
- "Dùng bộ mẫu N5": file `public/samples/sample-n5.json` được đóng gói vào mã (import `?raw`) nên dùng được khi offline; nhập vào tập "Mẫu N5" (dùng lại nếu đã có), từ đã có trong tập đó thì cập nhật, đã có ở tập khác thì giữ ở tập cũ.

## Tiêu chí hoàn thành
