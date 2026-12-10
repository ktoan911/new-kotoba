# Kotoba — Giai đoạn 1.5: thẻ lật kiểu Quizlet, giao diện mới, tra Hán tự

Ngày: 2026-12-10 · Nhánh: `redesign` (từ `main` 22b9ead) · Thay thế các phần tương ứng của
`docs/superpowers/specs/2026-12-09-kotoba-phase1-design.md` và `docs/requirements.md` khi mâu thuẫn.

## 1. Ý định (lời chủ dự án, 2026-12-10)

> "Giao diện quá xấu… import vào chỉ cần lật thẻ và nếu bôi đen từ kanji ấn tra sẽ tra Hán tự nghĩa (na ná
> Mazii)… bỏ tính năng luyện tập và tra từ đi nếu chưa phát triển xong cho đỡ rườm rà… cái quan trọng nhất
> là tôi cần giao diện lật thẻ như Quizlet và gợi nhớ là bạn tự cho tôi từ hàng ngày để học… giao diện bắt
> mắt hơn." — "A (tra Hán tự dùng dữ liệu mở: âm Hán Việt + On/Kun + nghĩa tiếng Anh), làm luôn đi, lật đi lật
> lại thẻ được nhé, khi import chỉ thuần tách ra mặt trái mặt phải thẻ thôi, không cần tách kanji ra lằng
> nhằng vì không phải thẻ nào format cũng như nhau."

Tức là: app là **bộ thẻ hai mặt** (mặt trước / mặt sau, nội dung tự do), học bằng **lật thẻ** đẹp như
Quizlet, app **tự chọn từ mỗi ngày** bằng lặp lại ngắt quãng (FSRS, đã có), và **bôi đen kanji → Tra** để
xem Hán tự. Ít tính năng, nhìn bắt mắt.

## 2. Mục tiêu / không làm / phản mục tiêu

**Mục tiêu**
1. Mỗi từ = một thẻ hai mặt `front` / `back` (văn bản tự do, có thể nhiều dòng). Một thẻ học duy nhất mỗi từ.
2. Nhập kiểu Quizlet: dán văn bản hoặc chọn tệp `.txt/.csv/.tsv`, chọn dấu ngăn giữa hai mặt và giữa các
   thẻ, xem trước, chọn tập, nhập. Không phân tích kanji / cách đọc / Hán Việt.
3. Màn **Học hôm nay**: thẻ to, chạm/Space để lật, **lật đi lật lại không giới hạn** (có hiệu ứng lật 3D),
   chấm bằng 2 nút **Chưa thuộc** / **Đã thuộc** hoặc **vuốt trái / phải**, hoàn tác. Lịch ôn tự động như cũ
   (từ đến hạn + N từ mới/ngày), "Học thêm" khi hết.
4. **Lật thẻ tự do** cho từng tập (như bộ thẻ Quizlet): duyệt mọi thẻ, trước/sau, trộn, lật — không ảnh
   hưởng lịch ôn.
5. **Tra Hán tự**: bôi đen chữ có kanji trên thẻ → nút "Tra" → bảng hiện mỗi kanji: chữ lớn, ÂM HÁN VIỆT,
   On, Kun, nghĩa (tiếng Anh), số nét. Ngoài ra nút 漢 trên thẻ tra mọi kanji ở mặt đang hiện. Chạy
   offline.
6. Giao diện mới bắt mắt (màu tươi, thẻ bo tròn có bóng, chữ đẹp, sáng/tối), menu gọn 4 mục.
7. Bỏ khỏi app: Luyện tập, Tra từ, chế độ gõ đáp án, nhiều hướng thẻ/loại thẻ, khối "cách đọc kanji",
   kiểm tra Hán Việt khi nhập, nhập JSON/văn bản tự do kiểu cũ.

**Không làm (lúc này)**: nghĩa tiếng Việt cho từng kanji (không có nguồn mở), ảnh trên thẻ, đồng bộ đám mây,
tài khoản, chế độ gõ, trò chơi ghép thẻ.

**Phản mục tiêu** (làm xong mà dính những điều này là hỏng): mất dữ liệu hoặc tiến độ học của người đã dùng
bản 1; tra Hán tự làm chậm lần tải đầu (dữ liệu phải tải lười); vuốt/bôi đen làm chấm nhầm hoặc lật nhầm;
giao diện mới hỏng trên màn 360 px hoặc mất tương phản AA.

## 3. Ràng buộc (giữ nguyên từ giai đoạn 1)

Offline-first PWA; CSP `script-src 'self'` (không script inline); HashRouter; Dexie 4 + quy tắc liveQuery
(trong callback liveQuery không `await` promise ngoài Dexie trước khi đọc Dexie); Node chỉ chạy qua `bin/n`
(Docker), e2e qua `bin/e2e`; ngân sách kích thước `scripts/size.mjs`; WCAG AA, dùng được bằng bàn phím, màn
360 px; chữ giao diện tiếng Việt; deploy do chủ dự án tự làm trên Vercel từ GitHub (không deploy từ máy).

## 4. Các cách đã cân nhắc

| Cách | Đánh đổi | Chọn? |
|---|---|---|
| **A. Mô hình mới `front/back` + nâng cấp DB v3** chuyển dữ liệu cũ | Sạch, mọi màn dùng một mô hình; phải viết bước chuyển dữ liệu và bỏ nhiều mã cũ | **Chọn** — chủ dự án muốn đơn giản, thẻ tự do |
| B. Giữ `Note` cũ, ánh xạ `word→front`, `meaning→back` | Ít sửa; nhưng mọi kiểm tra cách đọc/Hán Việt/loại thẻ vẫn chạy ngầm, dễ lỗi, khó đọc | Loại |
| C. Bảng mới song song, giữ bảng cũ | Hai mô hình cùng sống, gấp đôi mã | Loại |

Tra Hán tự: một nguồn mở duy nhất **KANJIDIC2** (EDRDG, CC BY-SA 4.0) — có sẵn trường `reading r_type="vietnam"`
(âm Hán Việt; phủ 2.134/2.136 chữ jōyō, fable đo 2026-12-10) cùng On/Kun/nghĩa tiếng Anh/số nét. Unihan
`kVietnamese` bị loại (chỉ phủ 77% jōyō, thiếu 食 北 何 春…).
Không có API miễn phí offline, không có nguồn mở nghĩa tiếng Việt → chủ dự án chọn A (có tra, nghĩa tiếng Anh).

## 5. Thiết kế

### 5.1 Dữ liệu (IndexedDB `DB_VERSION = 3`, định dạng sao lưu `SCHEMA_VERSION = 2`)

```ts
interface Note { id; deckId; front: string; back: string; tags: string[]; image?: string /* chỉ dữ liệu cũ */; createdAt; updatedAt }
interface Card { id; noteId; fsrs: StoredFsrsCard; suspended: boolean; buriedUntil?: number }   // 1 thẻ / note, bỏ `kind`
// ReviewLog: kiểu giữ NGUYÊN như giai đoạn 1 (mode 'srs' | 'practice', typedAnswer? tùy chọn) — không viết lại log.
```
- Giữ khai báo `version(1)` và `version(2)`; `version(3)`: notes `id, deckId, [deckId+front], updatedAt, *tags,
  [deckId+createdAt]`; cards `id, noteId, fsrs.due, fsrs.state, suspended`; reviewLogs như cũ;
  `kanjiNotes: null, confusionPairs: null` (xóa bảng). Upgrade **không bao giờ ném lỗi** vì một dòng hỏng (thiếu
  trường → chuỗi rỗng). Có test với một DB v2 có dữ liệu. Tab cũ: lắng nghe `versionchange` → đóng DB và tải lại.
- **Nâng cấp v2→v3** (trong `upgrade` của Dexie, một hàm thuần `legacyToFlash` dùng chung với khôi phục
  sao lưu v1): `front = word`; `back` = các dòng không rỗng theo thứ tự: `reading` (khi khác `word`),
  `hanviet` (giữ nguyên), `meaning`, mỗi ví dụ thành một dòng `jp (reading) — vi` (bỏ phần rỗng),
  `Mẹo: <mnemonic>` nếu có, `Âm giống: <soundAlike>` nếu có. `jlpt` → thêm thành nhãn (vd `N5`). `image` giữ
  nguyên (hiện dưới mặt sau, không có chỗ tải ảnh mới). Bỏ `pos`, `pitch`, `readingDotted`. Mỗi note giữ **một**
  thẻ: `recognize` nếu `reps > 0`; không thì thẻ có `reps` lớn nhất (hòa → `recognize`); giữ `suspended`,
  `buriedUntil` của thẻ đó; xóa các thẻ còn lại và **chuyển `cardId` của log thuộc thẻ bị xóa sang thẻ được
  giữ** (để xóa note vẫn xóa đủ lịch sử).
- Sao lưu: xuất v2 (gồm `image` nếu có); khôi phục nhận v1 (kiểm tra bằng bộ kiểm tra v1 hiện có rồi chuyển
  bằng `legacyToFlash`; bỏ qua `kanjiNotes`, `confusionPairs`) và v2 (kiểm tra sâu tương đương).
- README: sau khi người dùng lên DB v3, quay Vercel về bản giai đoạn 1 sẽ không mở được dữ liệu — ghi rõ.
- Settings: bỏ `enabledKinds, autoPlayAudio, showHanviet, furiganaMode, studyMode, cardDirection,
  streakFreezesPerWeek`; thêm `showBackFirst: boolean` (mặc định `false`). Giá trị lạ → mặc định (như cũ).

### 5.2 Học hôm nay
- Hàng đợi giữ thuật toán hiện tại (đến hạn trước, rồi từ mới theo giới hạn/ngày, theo tập đã chọn), bỏ
  phần loại thẻ/anh em. Chấm: **Chưa thuộc = Again (1)**, **Đã thuộc = Good (3)**. Giữ cơ chế hiện thẻ kế
  ngay và ghi nền, hoàn tác, chống chấm đôi đã có.
- Thẻ: mặt đang hiện + nút lật; chạm thẻ / Space / Enter = lật (qua lại bao nhiêu lần cũng được). Chấm được
  bất kỳ lúc nào: nút, phím ← / 1 (Chưa thuộc), → / 2 (Đã thuộc), U hoặc Z = hoàn tác, E = sửa thẻ.
- Vuốt: kéo ngang thẻ (pointer events), thẻ nghiêng và hiện nhãn màu; thả quá ~35% bề rộng (hoặc vuốt nhanh)
  = chấm; thả sớm = bật về. Kéo dọc/cuộn và bôi đen chữ không phải vuốt. Chạm để lật không bắn khi vừa kéo
  hoặc đang có vùng chữ được bôi đen.
- `prefers-reduced-motion`: không xoay 3D, chỉ đổi mờ.
- Đầu trang: thanh tiến độ "còn N thẻ" (ôn / mới). Hết thẻ: màn chúc mừng + "Học thêm 10 từ mới" (khi còn từ
  chưa học) + "Lật thẻ tự do".
- `showBackFirst`: hiện mặt sau trước (chỉ đổi hiển thị, lịch ôn không đổi).
- Nút loa đọc mặt đang hiện bằng giọng `ja-JP` khi mặt đó có chữ Nhật và máy có giọng.

### 5.3 Lật thẻ tự do
Đường dẫn `#/flashcards` (mọi tập đang chọn) và `#/flashcards/:deckId`. Thẻ lớn như màn học; ← / → hoặc
nút để đi trước/sau, Space lật, nút trộn, "5 / 120". Không ghi review log, không đổi lịch.

### 5.4 Nhập thẻ (`#/import`)
1. Nguồn: ô dán văn bản, hoặc chọn tệp `.txt/.csv/.tsv` (UTF-8), hoặc "Dùng bộ mẫu N5"
   (`public/samples/n5.txt`, dạng `từ<TAB>cách đọc · nghĩa`).
2. Dấu ngăn mặt trước/sau: **Tab**, **Dấu phẩy**, **Gạch ngang ( - )**, **Tùy chỉnh**; dấu ngăn giữa thẻ:
   **Xuống dòng**, **Chấm phẩy**, **Tùy chỉnh**. Tự đoán mặc định: dấu ngăn mặt có mặt trong ≥ 80% dòng không
   rỗng, theo thứ tự Tab, " - ", ",", ";" — không đoán được thì Tab.
3. Quy tắc tách: **Tab** dùng bộ đọc CSV (RFC 4180, ngoặc kép, ô nhiều dòng): cột 1 = mặt trước, các cột còn
   lại nối bằng xuống dòng = mặt sau. **Phẩy**: hiểu ngoặc kép như CSV, nhưng cắt ở dấu phẩy **đầu tiên không
   nằm trong ngoặc**, phần còn lại giữ nguyên (nghĩa thường có dấu phẩy). Dấu ngăn khác: cắt ở lần xuất hiện
   **đầu tiên**. Cắt khoảng trắng hai đầu; dòng trống bỏ qua. Tùy chọn **Đổi mặt trước/sau**. Tự đoán dấu ngăn
   mặt chỉ xét Tab, " - ", "," (không xét ";").
4. Xem trước: danh sách thẻ, trạng thái. So sánh sau khi trim, NFC, CRLF→LF. **Trùng** = cùng tập, cùng mặt
   trước và mặt sau (bỏ qua). **Cập nhật** = mặt sau khác, chỉ khi đúng **một** note có sẵn và đúng **một** dòng
   trong lô có cùng mặt trước; còn lại là **Mới** (từ đồng tự khác nghĩa như 辛い cùng tồn tại). **Thiếu mặt** =
   một mặt rỗng (bỏ qua, hiện dòng gốc). Chọn tập có sẵn hoặc
   tạo tập mới. Nút "Nhập N thẻ". Cập nhật giữ tiến độ học.
5. Xuất tập: tệp `.tsv` (Tab, ngoặc kép RFC 4180 khi cần) — nhập lại được y nguyên.

### 5.5 Tra Hán tự
- Dữ liệu: `scripts/build-kanji.mjs` (chạy tay, cần mạng) tải KANJIDIC2 (XML của EDRDG, hoặc JSON của
  jmdict-simplified nếu bản JSON có giữ âm `vietnam`), sinh `public/data/kanji.json` (được commit; bản thân tệp
  là CC BY-SA 4.0): khóa = chữ, giá trị = `[hanViet[], on[], kun[], meaningsEn[], strokes]`. Lấy **mọi chữ
  KANJIDIC2 thuộc JIS X 0208** (~6.355 chữ, ~190 KB gzip, tải lười). Âm Hán Việt: tối đa 3 âm đầu, chữ thường;
  `scripts/hanviet-overrides.json` (≤ 50 mục) bổ sung 𠮟 剝 và đưa âm chuẩn lên đầu khi KANJIDIC2 xếp khác
  (生 sinh, 本 bản, 読 độc, 込 …). Script **thất bại** nếu < 2.100 chữ jōyō có âm Hán Việt. Có test kiểm tra âm
  đầu của ~30 chữ thông dụng. Bỏ JLPT (KANJIDIC2 dùng thang cũ 1–4). Hiển thị âm Hán Việt viết HOA. Ghi nguồn
  (EDRDG, CC BY-SA 4.0) ở trang Giới thiệu và README.
- Tải lười: `loadKanjiDict()` fetch một lần, giữ trong bộ nhớ; service worker precache tệp này (offline).
  Không nằm trong bundle JS đầu.
- UI: chỉ trên thẻ ở màn học và lật tự do: khi vùng bôi đen nằm trong thẻ và có kanji → nút "Tra" (máy tính:
  nổi gần vùng chọn; màn cảm ứng: neo ở mép dưới thẻ, theo `selectionchange`, để không đè menu chọn chữ của hệ
  điều hành); bấm → bảng (bottom sheet trên điện thoại, hộp thoại trên máy tính) liệt kê từng kanji
  khác nhau (tối đa 12). Nút 漢 trên thẻ: tra mọi kanji ở mặt đang hiện (ẩn khi mặt đó không có kanji).
  Chữ không có dữ liệu: "Chưa có dữ liệu cho chữ này". Mở bảng không lật / không chấm thẻ; Esc đóng.

### 5.6 Giao diện
- Màn Học khi chưa có thẻ nào: một chạm "Dùng bộ mẫu N5" và "Nhập thẻ".
- Menu 4 mục: **Học** (`/`), **Kho từ** (`/decks`), **Thống kê**, **Cài đặt**. Thanh dưới trên điện thoại (icon
  SVG + nhãn), thanh trên/bên trên máy tính. Nút "Nhập thẻ" ở Kho từ và ở màn Học khi chưa có thẻ. Giới thiệu
  vào từ Cài đặt. Bỏ route `/practice`, `/lookup` (đường cũ → về `/`).
- Màu (sáng): nền `#f4f5fb`, bề mặt `#ffffff`, chữ `#1b1d3a`, chữ phụ `#5d6078`, chính `#4f46e5`
  (hover `#4338ca`), nhấn vàng `#ffb020`, "Đã thuộc" xanh `#0f7b3a`, "Chưa thuộc" đỏ `#c8323a` (chữ trắng trên
  hai màu này đạt AA).
  Tối: nền `#0f1024`, bề mặt `#1b1d3a`, thẻ `#23264a`, chữ `#eef0ff`, chính `#8b8cff`. Mọi cặp chữ/nền ≥ 4.5:1
  (có test). Bo góc thẻ 20 px, bóng mềm, nút dạng viên thuốc, khoảng trắng rộng.
- Chữ: Be Vietnam Pro (giao diện) + Noto Sans JP (chữ Nhật), vẫn tải không chặn như hiện nay.
- Kho từ: cột Mặt trước, Mặt sau (một dòng, cắt bớt), Tập, Trạng thái, Lần ôn tới; nhãn "Hay quên" khi
  `lapses ≥ 6`; thao tác hàng loạt giữ nguyên. Sửa thẻ: hai ô Mặt trước/Mặt sau nhiều dòng, Tập, Nhãn.
- Thống kê, Cài đặt: giữ chức năng, áp giao diện mới; Cài đặt bỏ các mục đã bỏ ở 5.1.

## 6. Để người làm tự quyết
Tên tệp/thành phần cụ thể, cách chia CSS, icon SVG, độ cong bóng đổ, chữ mô tả nhỏ, ngưỡng vận tốc vuốt,
cách gom mã cũ cần xóa — miễn đúng các điểm trên và mọi kiểm tra (lint, typecheck, unit, build, size, e2e) xanh.

## 7. Quyết định của Claude (chủ dự án chưa duyệt từng điểm, ghi để xem lại)
- Chấm 2 mức Again/Good (bỏ Khó/Dễ) cho giống Quizlet; FSRS vẫn tính lịch.
- Thêm "Lật thẻ tự do" — đúng nghĩa "giống Quizlet" (duyệt bộ thẻ) mà không đụng lịch ôn.
- Giữ nhãn (tags), thống kê, nhắc giờ học, sao lưu; khi chuyển dữ liệu cũ, ví dụ và mẹo nhớ được đưa vào mặt
  sau (không mất chữ), chỉ ảnh bị bỏ.
- Thiết kế được fable review và duyệt kèm 12 thay đổi (2026-12-10), đã áp dụng ở trên: nguồn Hán Việt
  KANJIDIC2, bỏ JLPT, phủ JIS X 0208, quy tắc giữ thẻ/log khi chuyển dữ liệu, giữ ảnh cũ, quy tắc trùng/cập nhật
  khi nhập, tách theo phẩy, phạm vi tra.
- Kiểm thử e2e chỉ chạy Chromium; vuốt và bôi đen trên iOS cần thử tay (nút 漢 là đường dự phòng).
