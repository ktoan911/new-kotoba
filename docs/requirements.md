> **Lưu ý (2026-12-10):** app đã được thiết kế lại ở giai đoạn 1.5 (thẻ hai mặt kiểu Quizlet, tra Hán tự, bỏ Luyện tập và Tra từ). Chỗ nào mâu thuẫn với tài liệu này thì theo `docs/superpowers/specs/2026-12-10-kotoba-redesign-design.md`.

# Prompt xây dựng web app Kotoba mỗi ngày (không dùng AI)

> Nguồn: prompt do chủ dự án viết, ngày 9/12/2026. Lưu nguyên văn tại đây làm tài liệu yêu cầu gốc.
> Các bảng trong bản gốc được chuyển sang bảng Markdown; nội dung không đổi.

## Cách dùng prompt này

Dán toàn bộ từ mục 1 đến hết vào công cụ lập trình AI (Claude Code, Cursor, Copilot…). Bản này không dùng AI bên trong app: mọi tính năng chạy offline trong trình duyệt, không cần API key. Nên yêu cầu công cụ làm lần lượt từng giai đoạn ở mục 11 và kiểm tra xong giai đoạn trước rồi mới sang giai đoạn sau. Có thể xuất doc này ra Markdown để dán cho tiện.

## 1. Vai trò và mục tiêu

Bạn là kỹ sư frontend cấp cao kiêm nhà thiết kế sản phẩm học ngôn ngữ. Hãy xây dựng Kotoba mỗi ngày: web app học từ vựng tiếng Nhật hằng ngày cho người Việt, toàn bộ giao diện bằng tiếng Việt.

Sản phẩm phải làm được bốn việc:

- Người học tự nạp từ bằng file JSON. App lên lịch ôn theo phương pháp lặp lại ngắt quãng: từ hay quên xuất hiện dày, từ đã nhớ giãn ra dần.
- Tra từ offline như Mazii: chữ Hán, âm Hán Việt, âm On/Kun, số nét, hoạt hình thứ tự nét, bộ thủ thành phần, câu ví dụ, vẽ chữ để tra.
- Áp dụng các phương pháp học đã được kiểm chứng: tự kiểm tra, học giãn cách, học xen kẽ, mẹo nhớ, học trong ngữ cảnh (chi tiết ở mục 7).
- Mở app là biết ngay hôm nay phải học gì. Một phiên học kéo dài 5–15 phút.

Người dùng là một cá nhân, không cần đăng nhập, dùng cả điện thoại lẫn máy tính.

## 2. Ràng buộc bắt buộc

- Không dùng AI. Không gọi LLM, không dùng API trả phí, không cần API key. Mọi tính năng chạy hoàn toàn trong trình duyệt bằng dữ liệu và thuật toán cục bộ.
- Không có backend. Build ra web tĩnh, deploy được lên GitHub Pages, Netlify hoặc Vercel.
- Ưu tiên offline. Làm dạng PWA cài được lên màn hình chính. Sau lần tải đầu, việc học và tra các phần từ điển đã tải vẫn chạy khi mất mạng.
- Dữ liệu nằm trên máy người dùng. Lưu trong IndexedDB, gọi navigator.storage.persist() để trình duyệt không tự xóa, có xuất và nhập file sao lưu.
- Nhẹ. JavaScript tải lần đầu dưới 1 MB (đã nén). Dữ liệu từ điển tải theo phần khi cần, không đưa vào bundle chính.
- Giấy phép mở. Chỉ dùng thư viện và dữ liệu có giấy phép cho phép dùng lại, ghi công đầy đủ ở trang Giới thiệu (mục 8).
- Đúng phạm vi. Không tự thêm tính năng ngoài prompt này. Chỗ nào chưa rõ, chọn phương án đơn giản nhất và ghi lại trong README.

## 3. Công nghệ

Dùng bộ dưới đây, trừ khi có lý do kỹ thuật rõ ràng để đổi (nếu đổi, ghi lý do vào README).

| Hạng mục | Lựa chọn | Ghi chú |
|---|---|---|
| Khung | Vite + React + TypeScript (strict) | Thành phần nhỏ, không dùng thư viện UI nặng |
| Định tuyến | React Router, hash router | Chạy được trên host tĩnh |
| Lưu trữ | Dexie.js (IndexedDB) | Có phiên bản schema và hàm migrate |
| Lịch ôn | ts-fsrs | Thuật toán FSRS, mã nguồn mở |
| PWA | vite-plugin-pwa (Workbox) | Cache app shell, cache từ điển theo yêu cầu |
| Phát âm | Web Speech API, giọng ja-JP và vi-VN | Ẩn nút nếu thiết bị không có giọng |
| Romaji ↔ kana | wanakana | Gõ romaji tự chuyển thành kana |
| Thứ tự nét | Hanzi Writer + hanzi-writer-data-ja | Hoạt hình và bài tập tô theo nét |
| Vẽ chữ để tra | KanjiCanvas | Nhận dạng chạy hoàn toàn phía client |
| Tìm kiếm | Chỉ mục tự build, chạy trong Web Worker | Không chặn giao diện |
| Kiểm thử | Vitest (logic), Playwright (luồng chính) | |
| Phông chữ | Be Vietnam Pro, Klee One, Zen Kaku Gothic New | Google Fonts, có font dự phòng |

Cấu trúc thư mục gợi ý: `src/features/{study,practice,lookup,deck,stats,import,settings}`, `src/lib/{srs,kana,hanviet,conjugate,search}`, `src/db`, `scripts/` (dựng dữ liệu từ điển), `public/dict/` (dữ liệu đã chia nhỏ).

## 4. Tập thẻ, định dạng nhập và mô hình dữ liệu

### File JSON người dùng nhập

Chỉ `word` và `meaning` là bắt buộc. File có thể là một mảng, hoặc một object có khóa `words`.

```json
[
  {
    "word": "勉強",
    "reading": "べんきょう",
    "meaning": "học tập, sự học",
    "hanviet": "MIỄN CƯỜNG",
    "pos": "danh từ, động từ する",
    "jlpt": "N5",
    "tags": ["bài 1"],
    "examples": [
      { "jp": "毎日日本語を勉強します。", "reading": "まいにちにほんごをべんきょうします。", "vi": "Mỗi ngày tôi học tiếng Nhật." }
    ],
    "mnemonic": "Gắng (miễn) sức (cường) thì mới học được"
  },
  { "word": "ありがとう", "meaning": "cảm ơn" }
]
```

Quy tắc nhập:

- Nhận cả tên trường thay thế: `kanji`, `kana`/`hiragana`/`furigana`, `vi`/`nghia`, `han_viet`/`hv`, `type`, `example` + `example_vi` (một ví dụ dạng phẳng), `tags` dạng chuỗi có dấu phẩy, `jlpt` dạng số (5 thành N5). Bỏ ký tự BOM ở đầu file.
- `reading` viết bằng romaji thì tự chuyển sang hiragana. Từ chỉ có kana thì `reading` bằng chính `word`.
- Khóa chống trùng là `word` + `reading`. Từ đã có: tùy chọn "cập nhật nội dung, giữ tiến độ" (mặc định bật) hoặc "bỏ qua".
- Luôn hiện bản xem trước trước khi ghi: số từ mới, số từ cập nhật, danh sách mục lỗi kèm số thứ tự và lý do. JSON hỏng thì không ghi gì cả.
- Nhận lại được file sao lưu của chính app, giữ nguyên tiến độ và lịch sử ôn.
- Có nút tải file mẫu và bộ 15 từ N5 có sẵn để thử.

### Tập thẻ (deck)

Mỗi từ thuộc đúng một tập. Muốn phân loại chéo giữa các tập thì dùng tag.

- Tạo và quản lý tập: tạo tập mới (tên, mô tả, màu), đổi tên, gộp hai tập, chuyển từ giữa các tập, lưu trữ, xóa. Khi xóa tập, cho chọn xóa luôn các từ hoặc chuyển chúng sang tập khác.
- Tập con: hiển thị dạng "N3 › Bài 5". Học tập cha là học luôn mọi tập con.
- Học theo tập: chọn "Tất cả", một tập hoặc nhiều tập. Mỗi tập đặt được số từ mới mỗi ngày riêng (mặc định lấy theo cài đặt chung); giới hạn chung vẫn luôn áp dụng.
- Xuất một tập ra JSON hoặc ra đúng định dạng văn bản tự do bên dưới, để chia sẻ cho người khác.
- Nhập theo 4 bước:
  1. Chọn nguồn: dán văn bản, hoặc file .txt, .csv, .json.
  2. Chọn đích: Tạo tập mới (nhập tên, chọn tập cha nếu có) hoặc Thêm vào tập có sẵn (danh sách thả xuống có ô tìm kiếm).
  3. Xem trước và sửa trực tiếp trong bảng (mục bên dưới).
  4. Xác nhận ghi.
- Xử lý trùng: từ đã có trong chính tập đích thì chọn cập nhật nội dung (giữ tiến độ) hoặc bỏ qua. Từ đã có ở tập khác thì hỏi một lần cho cả đợt nhập: giữ ở tập cũ, chuyển sang tập này, hoặc tạo bản riêng.
- JSON nhận thêm trường `deck` cho từng mục, hoặc dạng `{"deck": "Tên tập", "words": [...]}` cho cả file.

### Nhập văn bản tự do

Đây là định dạng chính người dùng đang dùng: mỗi dòng một từ, các phần ngăn bằng dấu phẩy, dấu cách hoặc `_`, không theo thứ tự cố định. Viết module thuần `lib/parseFreeText` với hàm trả về danh sách mục kèm cảnh báo, không ghi gì vào cơ sở dữ liệu.

Ví dụ đầu vào thật:

```
かか.える
だ.く
( 3 cách đọc )
さんれつ,tham dự, tham gia
予防,よぼう Phòng ngừa,đề phòng DƯ PHÒNG
守衛,しゅせい THỦ VỆ bảo vệ
縮小,しゅくしょう thu hẹp, thu nhỏ SÚC TIỂU
一致,いっち nhất trí, thống nhất, giống nhau NHẤT TRÍ
潰す,つぶす, giết, làm mất, nghiền nát, đập bẹp
粗末,そまつ _ Sự hèn mọn; thô sơ, sơ sài ( đồ ăn ) _ THÔ MẠT
```

Quy tắc phân tích, áp dụng theo thứ tự:

1. Bỏ dòng trống. Dòng bắt đầu bằng `#` là ghi chú, bỏ qua.
2. Từ: là phần trước dấu phẩy đầu tiên (nhận cả `,` `、` `，` và tab).
3. Cách đọc: nếu phần còn lại bắt đầu bằng một chuỗi kana (có thể có `.` hoặc `ー`) thì đó là cách đọc; cắt ra cùng dấu ngăn theo sau. Nếu từ chỉ gồm kana thì cách đọc chính là từ, không tìm thêm.
4. Hán Việt: là chuỗi liên tiếp các âm tiết viết hoa toàn bộ (chữ in hoa tiếng Việt, kể cả có dấu), nằm ở bất kỳ vị trí nào. Chữ viết hoa đầu câu như "Phòng ngừa" không bị nhầm, vì Hán Việt đòi cả âm tiết viết hoa. Nếu số âm tiết khác số chữ Hán trong từ thì vẫn nhận nhưng gắn cảnh báo.
5. Nghĩa: là phần còn lại. Xóa dấu ngăn thừa ở đầu và cuối (`,` `_` `-` dấu cách), chuẩn hóa thành `", "` sau mỗi dấu phẩy, giữ nguyên dấu `;` và phần trong ngoặc như "(đồ ăn)".
6. Dấu chấm trong cách đọc (かか.える) đánh dấu chỗ bắt đầu okurigana. Lưu cách đọc không có dấu chấm để chấm điểm, giữ bản có dấu chấm để hiển thị.
7. Khối cách đọc của chữ Hán: các dòng liền nhau chỉ có kana (có hoặc không có dấu chấm), không có dấu phẩy, kèm dòng ghi chú trong ngoặc như "( 3 cách đọc )", được gom thành một khối.
   - Nếu dòng ngay trước khối là một chữ Hán đứng riêng thì gắn khối vào chữ đó.
   - Nếu không, tra KANJIDIC tìm chữ có đủ các âm Kun này rồi gợi ý (かか.える + だ.く → 抱). Người dùng bấm xác nhận hoặc tự gõ chữ.
   - Khối tạo ra thẻ kiểu `kanjiReadings`: mặt trước là chữ Hán, mặt sau là toàn bộ âm On/Kun.
   - Nếu ghi chú nói "3 cách đọc" mà chỉ liệt kê 2, cảnh báo thiếu và đề xuất thêm cách đọc còn lại từ KANJIDIC.
8. Kiểm tra chéo với từ điển offline (chỉ cảnh báo, không tự sửa):
   - Cách đọc khác JMdict → gợi ý cách đọc của JMdict.
   - Từ chỉ có kana mà JMdict có dạng kanji phổ biến → gợi ý dạng kanji.
   - Thiếu Hán Việt → điền sẵn từ dữ liệu Hán Việt, đánh dấu "cần duyệt".
9. Dòng không phân tích được thì đánh dấu lỗi trong bảng xem trước để người dùng sửa tay.

Kết quả mong đợi với ví dụ trên (dùng làm unit test cho parser):

| Dòng nguồn | Từ | Cách đọc | Nghĩa | Hán Việt | Cảnh báo hoặc gợi ý |
|---|---|---|---|---|---|
| かか.える / だ.く / ( 3 cách đọc ) | gợi ý 抱 | かか.える, だ.く | | | Khối cách đọc chưa có chữ Hán; ghi chú nói 3 cách đọc nhưng chỉ có 2 |
| さんれつ,tham dự, tham gia | さんれつ | さんれつ | tham dự, tham gia | | Gợi ý dạng kanji 参列 |
| 予防,よぼう … DƯ PHÒNG | 予防 | よぼう | Phòng ngừa, đề phòng | DƯ PHÒNG | |
| 守衛,しゅせい THỦ VỆ bảo vệ | 守衛 | しゅせい | bảo vệ | THỦ VỆ | JMdict đọc là しゅえい |
| 縮小,しゅくしょう … SÚC TIỂU | 縮小 | しゅくしょう | thu hẹp, thu nhỏ | SÚC TIỂU | |
| 一致,いっち … NHẤT TRÍ | 一致 | いっち | nhất trí, thống nhất, giống nhau | NHẤT TRÍ | |
| 潰す,つぶす, giết, … | 潰す | つぶす | giết, làm mất, nghiền nát, đập bẹp | | Thiếu Hán Việt, điền sẵn để duyệt |
| 粗末,そまつ _ … _ THÔ MẠT | 粗末 | そまつ | Sự hèn mọn; thô sơ, sơ sài (đồ ăn) | THÔ MẠT | |

Bảng xem trước có một cột trạng thái (OK, cảnh báo, lỗi) và cho sửa trực tiếp từng ô. Mỗi gợi ý có nút "Dùng gợi ý", thêm nút "Áp dụng mọi gợi ý" cho cả đợt. Lọc nhanh được để chỉ xem các dòng có cảnh báo.

### Mô hình dữ liệu

Một từ (Note) sinh ra nhiều thẻ (Card), mỗi kiểu hỏi là một thẻ có lịch riêng, giống cách Anki tách note và card.

```ts
type CardKind = 'recognize' | 'recall' | 'reading' | 'cloze' | 'listen' | 'kanjiReadings';
// recognize: thấy tiếng Nhật, nhớ nghĩa · recall: thấy nghĩa, nhớ ra từ
// reading: thấy kanji, gõ cách đọc · cloze: điền từ vào câu · listen: nghe, nhớ nghĩa

interface Note {
  id: string; deckId: string; word: string; reading: string; readingDotted?: string; meaning: string;
  hanviet?: string; pos?: string; jlpt?: 'N5'|'N4'|'N3'|'N2'|'N1';
  tags: string[]; examples: { jp: string; reading?: string; vi?: string }[];
  mnemonic?: string; soundAlike?: string; image?: string /* data URL */;
  pitch?: number[]; createdAt: number; updatedAt: number;
}
interface Card {
  id: string; noteId: string; kind: CardKind;
  fsrs: FsrsCardState; // đúng kiểu Card của ts-fsrs
  suspended: boolean; buriedUntil?: number; unlockedAt?: number;
}
interface ReviewLog {
  id: string; cardId: string; rating: 1|2|3|4; reviewedAt: number;
  durationMs: number; mode: 'srs' | 'practice'; typedAnswer?: string;
  fsrsLog: FsrsReviewLog; // để hoàn tác và tối ưu tham số sau này
}
interface Deck {
  id: string; name: string; parentId?: string; description?: string; color?: string;
  newPerDay?: number; archived: boolean; createdAt: number;
}
interface KanjiNote { char: string; keyword?: string; story?: string; readings?: string[] } // readings: từ khối cách đọc người dùng nhập // câu chuyện riêng cho từng chữ
interface ConfusionPair { a: string; b: string; count: number; lastAt: number }
interface Settings {
  newPerDay: number; maxReviewsPerDay: number; desiredRetention: number;
  learningSteps: string[]; relearningSteps: string[]; dayStartsAt: number;
  enabledKinds: CardKind[]; reminderTime: string; autoPlayAudio: boolean;
  showHanviet: boolean; furiganaMode: 'auto'|'always'|'never';
  minDailyGoal: number; streakFreezesPerWeek: number; theme: 'auto'|'light'|'dark';
}
```

Thống kê hằng ngày tính lại từ ReviewLog, không lưu trùng lặp. Mọi thay đổi schema đi qua hàm migrate của Dexie, không làm mất dữ liệu cũ.

## 5. Lịch ôn FSRS và hàng đợi hằng ngày

Dùng thuật toán FSRS qua thư viện ts-fsrs, không tự viết lại thuật toán.

Chấm điểm. Mỗi thẻ có bốn nút: Quên (1), Khó (2), Nhớ (3), Dễ (4). Dưới mỗi nút ghi khoảng thời gian đến lần gặp lại (ví dụ "10 ph", "3 ngày", "1,2 tháng").

Tham số mặc định (chỉnh được trong Cài đặt):

| Tham số | Mặc định | Giới hạn |
|---|---|---|
| Tỉ lệ nhớ mong muốn | 0,90 | 0,80–0,97, thanh trượt có giải thích "cao hơn = ôn nhiều hơn" |
| Bước học thẻ mới | 1 phút, 10 phút | |
| Bước học lại khi quên | 10 phút | |
| Từ mới mỗi ngày | 10 | 0–200 |
| Lượt ôn tối đa mỗi ngày | 200 | |
| Khoảng ôn tối đa | 3.650 ngày | |
| Giờ sang ngày mới | 4:00 sáng giờ địa phương | |
| Độ lệch ngẫu nhiên (fuzz) | Bật | |

Thứ tự ra thẻ trong một phiên:

1. Thẻ đang học hoặc học lại đã đến hạn.
2. Thẻ ôn đến hạn hôm nay (trong giới hạn mỗi ngày) xen với thẻ mới, cứ 3 thẻ ôn thì chèn 1 thẻ mới.
3. Hết thẻ thì cho học trước các thẻ đang học sẽ đến hạn trong 20 phút tới.
4. Các thẻ cùng một từ không ra trong cùng một ngày: thẻ này vừa chấm thì tạm hoãn các thẻ còn lại sang ngày mai.

Hành vi khác:

- Hoàn tác lượt chấm gần nhất (nhiều cấp): khôi phục trạng thái thẻ và xóa bản ghi ôn tương ứng.
- Chế độ gõ đáp án tự gợi ý điểm: gõ đúng thì tô sẵn nút Nhớ, sai thì tô nút Quên; người học vẫn đổi được. So sánh sau khi chuẩn hóa: romaji đổi sang kana, katakana đổi sang hiragana, bỏ dấu cách và dấu câu. Nhận mọi cách đọc phân tách bằng 、 hoặc /.
- Thẻ hay quên: quên từ 6 lần trở lên thì gắn nhãn "hay quên" và gợi ý viết mẹo nhớ. Có tùy chọn tự tạm ẩn khi đến 8 lần.
- Cảnh báo dồn thẻ: nếu dự báo có ngày nào trong 7 ngày tới vượt 1,5 lần mức trung bình, khuyên giảm số từ mới.
- Học thêm: nút "+5 từ mới hôm nay" chỉ nâng giới hạn của riêng ngày hôm đó.
- Luyện tập tự do (mục 6.2) không bao giờ làm thay đổi lịch ôn, chỉ ghi log với `mode: 'practice'`.
- Tối ưu tham số: lưu đầy đủ log để sau này tối ưu tham số FSRS từ lịch sử. Chỉ làm tính năng này nếu có bộ tối ưu chạy được trong trình duyệt; nếu không thì giữ tham số mặc định và ghi vào README.

## 6. Màn hình và tính năng

Thanh điều hướng có sáu mục, là thanh tab ở đáy màn hình trên điện thoại và thanh trên cùng trên máy tính. Mục Học hôm nay có huy hiệu số thẻ còn lại. Tiêu đề tab trình duyệt hiện số thẻ, ví dụ "(12) Kotoba".

### 6.1 Học hôm nay (màn hình mặc định)

- Trên cùng là ba con số Mới, Đang học, Cần ôn (ba màu khác nhau), chuỗi ngày học và tiến độ so với mục tiêu tối thiểu.
- Mặt trước của thẻ tùy theo kiểu thẻ (mục 4). Chữ Nhật hiện lớn, mỗi ký tự nằm trong một ô luyện chữ có đường chữ thập mờ. Bên trên có nhãn JLPT, tag và dấu "Từ mới".
- Mặt sau: cách đọc (kèm ký hiệu cao độ nếu có), âm Hán Việt, nghĩa, từ loại, câu ví dụ (tô đậm từ đang học, có bản dịch). Thêm mẹo nhớ, nút phát âm, nút "Sửa" và các chữ Hán dạng chip; bấm chip mở trang Hán tự.
- Chọn tập để học (tất cả, một hoặc nhiều tập), kiểu ôn (lật thẻ hoặc gõ đáp án) và chiều thẻ (Nhật→Việt, Việt→Nhật, trộn).
- Phím tắt: Space/Enter lật thẻ, 1–4 chấm điểm, P phát âm, U hoàn tác, E sửa. Trên điện thoại: chạm vào thẻ để lật.
- Màn hình hoàn thành: con dấu hanko đỏ chữ 済 có số ngày trong chuỗi, số lượt đã ôn, giờ quay lại nếu còn thẻ đang học. Có hai nút "Học thêm 5 từ" và "Luyện tập tự do".
- Kho trống: hiện nút Nhập JSON và nút Dùng bộ mẫu N5.

### 6.2 Luyện tập

- Các kiểu bài: chọn nghĩa, chọn từ, chọn cách đọc kanji, nghe rồi chọn nghĩa, gõ cách đọc, điền chỗ trống, ghép cặp (5 cặp trong một lưới), phân biệt (mục 7.7), chia động từ (mục 7.9).
- Nguồn từ: toàn bộ, hay quên, đang học, theo tag, theo JLPT, học hôm nay. Số câu chọn 10, 20 hoặc 30.
- Đáp án nhiễu lấy từ những từ gần giống nhất: cùng từ loại, cùng số ký tự, cùng có chung một chữ Hán.
- Cuối bài: điểm số, danh sách các câu sai và nút "Đưa các từ này vào hàng ôn ngay" (đặt hạn ôn về hiện tại, không đổi tham số FSRS).

### 6.3 Tra từ

- Một ô tìm kiếm duy nhất nhận kanji, kana, romaji, tiếng Việt có hoặc không dấu, âm Hán Việt và tiếng Anh. Gõ romaji thì ô hiện kana tương ứng ngay bên dưới.
- Kết quả chia thành các thẻ: Từ của tôi (nghĩa tiếng Việt của người dùng, ưu tiên hàng đầu), Từ điển (JMdict), Hán tự, Câu ví dụ.
- JMdict không có nghĩa tiếng Việt. Vì vậy hiện nghĩa tiếng Anh kèm nhãn "tham khảo" và âm Hán Việt ghép từ từng chữ. Nút "Thêm vào kho" mở form điền sẵn mọi trường, người dùng chỉ cần gõ nghĩa tiếng Việt.
- Trang chi tiết từ: mọi dạng viết và cách đọc, từ loại, cao độ, các từ ghép cùng chữ, bảng chia động từ hoặc tính từ.
- Trang Hán tự: chữ lớn có hoạt hình thứ tự nét và chế độ "tô theo" của Hanzi Writer. Kèm âm Hán Việt, nghĩa, On/Kun, số nét, JLPT, độ phổ biến, bộ thủ thành phần (bấm được), từ trong kho có chứa chữ này, họ chữ (mục 7.3), chữ dễ nhầm (mục 7.7) và ô "câu chuyện của tôi" (mục 7.4).
- Vẽ chữ để tra bằng KanjiCanvas: khung vẽ có nút xóa nét và xóa hết, hiện tối đa 10 chữ ứng viên, bấm chữ để nối vào ô tìm.
- Tra theo bộ thủ (dữ liệu RADKFILE): lưới bộ thủ xếp theo số nét, chọn nhiều bộ để lọc chữ.
- Lịch sử 20 lượt tra gần nhất. Từ điển chưa tải về thì hiện tiến độ tải phần cần dùng.

### 6.4 Kho từ

- Danh sách tập thẻ nằm ở cột trái (trên điện thoại là màn hình đầu), mỗi tập có tên, số từ, số thẻ đến hạn, nút Học và menu quản lý tập. Có nút "Tạo tập mới" và "Nhập vào tập này". Chọn một tập thì hiện bảng các từ: từ, cách đọc, nghĩa, trạng thái (Mới, Đang học, Đang nhớ, Đã thuộc khi khoảng ôn từ 21 ngày, Tạm ẩn), lần ôn tới, số lần quên.
- Tìm kiếm, lọc theo trạng thái, tag và JLPT, sắp xếp. Cuộn ảo (virtual list) để mượt với 10.000 từ.
- Thao tác hàng loạt: gắn hoặc bỏ tag, tạm ẩn, học lại từ đầu, xóa. Xóa xong hiện thông báo nhỏ có nút "Hoàn tác", không dùng hộp thoại xác nhận của trình duyệt.
- Form thêm hoặc sửa từ có đủ mọi trường, xem trước thẻ, dán ảnh minh họa. Trong form có danh sách các thẻ của từ kèm lịch của từng thẻ và lịch sử chấm điểm.

### 6.5 Thống kê

- Các ô số: chuỗi ngày hiện tại và dài nhất, tổng số từ, số từ đã thuộc, tỉ lệ nhớ thực tế 30 ngày so với mục tiêu, thời gian học hôm nay.
- Biểu đồ: dự báo số thẻ cần ôn 30 ngày tới, lịch nhiệt 1 năm (mỗi ô một ngày), phân bố trạng thái, số từ mới theo tuần.
- Danh sách 20 từ hay quên nhất, có nút luyện riêng.
- Độ sẵn sàng JLPT: phần trăm kanji mỗi cấp N5–N1 đã thuộc, phần trăm từ vựng theo danh sách cấp nếu có dữ liệu.

### 6.6 Nhập và cài đặt

- Nhập theo 4 bước ở mục 4: chọn nguồn (dán văn bản tự do, file .txt, .csv hoặc .json), chọn tạo tập mới hoặc thêm vào tập có sẵn, xem trước và sửa, xác nhận. App tự nhận ra định dạng. Có file mẫu cho cả JSON và văn bản tự do.
- Sao lưu toàn bộ ra JSON (từ, thẻ, log, cài đặt, câu chuyện kanji). Khôi phục từ file sao lưu. Nhắc sao lưu nếu đã quá 14 ngày chưa sao lưu.
- Cài đặt: mọi tham số ở mục 5, các kiểu thẻ được bật, giao diện sáng/tối/theo hệ thống, tự phát âm, hiện Hán Việt, chế độ furigana, tốc độ giọng đọc.
- Nhắc học: chọn giờ và tải file .ics tạo sự kiện lặp lại hằng ngày có báo thức, để thêm vào Lịch Google, iPhone hoặc Outlook. Khi app đang mở và đã qua giờ nhắc mà còn thẻ, hiện dải nhắc trên đầu trang. Nếu người dùng cho phép thông báo và app đã cài dạng PWA, gửi thông báo cục bộ lúc mở app. Không dùng push từ server.
- Trang Giới thiệu ghi công đầy đủ các nguồn dữ liệu và giấy phép.
- Vùng nguy hiểm: xóa toàn bộ dữ liệu, phải gõ chữ "XÓA" để xác nhận.

## 7. Tính năng theo phương pháp học

Các tính năng dưới đây đều chạy bằng quy tắc và dữ liệu cục bộ, không cần AI. Mỗi tính năng có công tắc riêng trong Cài đặt.

### 7.1 Ba cấp: nhận ra → nhớ ra → dùng được

Tự nhớ ra câu trả lời có hiệu quả hơn chỉ nhận diện đáp án, nên các kiểu thẻ mở khóa dần theo thứ tự:

1. Từ mới chỉ có thẻ recognize.
2. Khi khoảng ôn của thẻ recognize đạt 3 ngày, mở thêm recall và reading (reading chỉ áp dụng cho từ có kanji).
3. Khi khoảng ôn của thẻ recall đạt 7 ngày và từ có câu ví dụ, mở thêm cloze.

Trong Kho từ, mỗi từ hiện ba chấm thể hiện cấp đã đạt. Người dùng có thể mở khóa ngay bằng tay.

### 7.2 Đoán âm On từ âm Hán Việt

Đây là tính năng chủ lực dành cho người Việt. Viết một module thuần `lib/hanviet` gồm bảng quy tắc tương ứng giữa âm Hán Việt và âm On, kiểm thử bằng ít nhất 100 chữ thường dùng.

| Âm Hán Việt | Âm On thường gặp | Ví dụ |
|---|---|---|
| Vần cuối -ng, -nh | …う / …い | 東 ĐÔNG とう, 生 SINH せい |
| Vần cuối -n, -m | …ん | 安 AN あん, 心 TÂM しん |
| Vần cuối -c, -ch | …く / …き | 学 HỌC がく, 石 THẠCH せき |
| Vần cuối -t | …つ / …ち | 発 PHÁT はつ, 日 NHẬT にち |
| Vần cuối -p | …う (trước đây là …ふ) | 合 HỢP ごう, 十 THẬP じゅう |
| Phụ âm đầu H- | hàng か / が | 海 HẢI かい, 会 HỘI かい |
| Phụ âm đầu Nh- | に / じ | 人 NHÂN にん・じん |
| Phụ âm đầu Tr- | ち | 中 TRUNG ちゅう |

Cách dùng trong app:

- Đoán trước khi học (pretesting): lần đầu gặp một từ Kanji, app hỏi "Đoán cách đọc từ âm Hán Việt" rồi mới hiện đáp án, kèm giải thích quy tắc nào đúng. Câu đoán này không tính điểm.
- Tô màu quy tắc trên mặt sau thẻ: phần âm On khớp quy tắc tô cùng màu với phần Hán Việt tương ứng.
- Ngoại lệ: chữ không theo quy tắc nào được gắn nhãn "ngoại lệ" và có bài luyện riêng.
- Bài luyện "Hán Việt → On": cho chữ và âm Hán Việt, chọn âm On đúng trong 4 đáp án.

### 7.3 Họ chữ theo thành phần chỉ âm

Nhiều chữ cùng một thành phần chỉ âm sẽ đọc giống nhau, ví dụ 青 → 晴, 清, 精, 静 (đều là せい). Hay 反 → 坂, 板, 飯, 販 (đều có âm はん).

- Khi build dữ liệu, tự nhóm họ chữ: các kanji có chung một thành phần (theo KRADFILE) và chung ít nhất một âm On.
- Trang Hán tự có mục "Họ chữ": chữ đã có trong kho được đánh dấu, chữ chưa có bấm để tra.
- Thông báo khi mở khóa: "Bạn đã thuộc 3/5 chữ họ 青".

### 7.4 Mẹo nhớ

- Câu chuyện cho từng kanji (theo cách Heisig): mỗi chữ có từ khóa và câu chuyện tự viết ghép từ các bộ phận. App gợi ý sẵn khung "[bộ A] + [bộ B] → …" bằng tên Hán Việt của các bộ thủ. Câu chuyện hiện ở mọi từ có chứa chữ đó.
- Từ nghe giống (keyword mnemonic): trường `soundAlike` nối âm tiếng Nhật với một từ tiếng Việt nghe gần giống.
- Hình ảnh (mã hóa kép): dán ảnh hoặc chọn emoji cho từ. Ảnh được thu nhỏ còn tối đa 400 px và lưu trong IndexedDB.
- Mẹo nhớ tự hiện khi người dùng bấm Quên, hoặc khi họ chủ động mở ra. Không hiện trước khi lật thẻ, để không làm hỏng việc tự nhớ.

### 7.5 Học trong ngữ cảnh

- Xoay vòng ví dụ: mỗi lần ôn hiện một câu ví dụ khác (của người dùng trước, rồi đến Tatoeba).
- Thẻ điền chỗ trống: tự tạo từ câu ví dụ bằng cách thay từ đang học bằng ＿＿. Với động từ và tính từ đã chia, khớp theo gốc từ bằng bảng chia ở mục 7.9. Không khớp được thì bỏ qua câu đó.
- Hộp "Dán câu bạn gặp" (sentence mining): dán một câu từ manga, anime hay bài báo, bôi chọn từ chưa biết. App tra JMdict, điền sẵn form và giữ câu gốc làm ví dụ. Không cần bộ tách từ, người dùng tự bôi chọn.

### 7.6 Furigana mờ dần

Câu ví dụ có furigana (cách đọc nhỏ phía trên kanji) theo mức độ thuộc của từng chữ:

- Kanji chỉ nằm trong từ mới hoặc đang học: luôn hiện furigana.
- Kanji trong từ đang nhớ: furigana ẩn, chạm vào mới hiện.
- Kanji trong từ đã thuộc: không hiện furigana.

Nếu câu không có sẵn cách đọc từng chữ thì chỉ đặt furigana cho đúng từ đang học.

### 7.7 Luyện phân biệt (học xen kẽ)

- Kanji na ná nhau (待/持/特, 未/末, 土/士): tính độ giống lúc build dữ liệu, dựa trên số thành phần chung (KRADFILE) và độ chênh số nét, rồi lưu 5 chữ giống nhất cho mỗi kanji.
- Từ đồng âm: các từ trong kho (kèm từ JMdict phổ biến) cùng cách đọc, ví dụ こうえん là 公園 (công viên), 講演 (bài giảng) hoặc 公演 (buổi diễn). Bài luyện: nghe hoặc xem kana, chọn đúng kanji theo nghĩa.
- Sổ hay nhầm: ở chế độ gõ, nếu câu trả lời sai trùng với cách đọc hoặc dạng viết của một từ khác trong kho, ghi vào ConfusionPair. Các cặp này được ôn chung trong bài phân biệt.

### 7.8 Nghe và nói

- Chế độ rảnh tay (kiểu Pimsleur): app đọc nghĩa tiếng Việt, dừng 3 giây (chỉnh được), đọc tiếng Nhật, đọc câu ví dụ, rồi sang từ tiếp theo. Có nút tạm dừng lớn và hẹn giờ tắt. Chế độ này không làm đổi lịch ôn.
- Shadowing: ghi âm giọng người dùng bằng MediaRecorder, phát xen kẽ với giọng mẫu. Bản ghi không lưu lại sau phiên.
- Cao độ (pitch accent): lấy từ dữ liệu Kanjium, vẽ đường cao/thấp trên kana. Bài luyện cặp tối thiểu, ví dụ 箸 (đũa) và 橋 (cầu), đều đọc はし nhưng khác cao độ. Giọng đọc máy có thể sai cao độ, nên bài này chỉ dựa trên hình vẽ, không dựa trên âm thanh.

### 7.9 Chia động từ và tính từ

- Module thuần `lib/conjugate` chia theo quy tắc từ nhãn từ loại của JMdict (v5*, v1, vs, vk, adj-i, adj-na). Các dạng: ます, ない, た, て, khả năng, bị động, sai khiến, ý chí, ば, mệnh lệnh. Xử lý đúng ngoại lệ 行く→行って, する, 来る, いい.
- Bài luyện: cho từ và dạng cần chia, người dùng gõ đáp án. Chỉ dùng động từ và tính từ có trong kho.
- Kiểm thử: mỗi nhóm từ loại có ít nhất 5 từ mẫu cho mọi dạng.

### 7.10 Thói quen và động lực

- Mục tiêu tối thiểu: học đủ 5 thẻ (chỉnh được) đã tính là giữ chuỗi ngày.
- Đóng băng chuỗi: mỗi tuần có 1 ngày được nghỉ mà không mất chuỗi, tự dùng khi cần và hiện trên lịch nhiệt.
- Gắn với thói quen có sẵn: khi cài nhắc học, hỏi "Khi nào bạn sẽ học? Ví dụ: khi ngồi lên tàu". Câu trả lời được đưa vào nội dung sự kiện lịch và dải nhắc.
- Phiên ngắn: nút "Chỉ có 2 phút" lấy 10 thẻ gấp nhất.
- Không có bảng xếp hạng hay điểm ảo. Chỉ có chuỗi ngày, con dấu hoàn thành và độ sẵn sàng JLPT.

## 8. Dữ liệu và cơ sở dữ liệu miễn phí

Toàn bộ dữ liệu từ điển là bộ mở miễn phí, được xử lý sẵn thành file tĩnh. Tiến độ học mặc định lưu trên máy người dùng, nên không cần máy chủ trả phí.

### 8.1 Dữ liệu từ điển

| Nguồn | Dùng cho | Giấy phép |
|---|---|---|
| jmdict-simplified (JMdict, KANJIDIC2, RADKFILE/KRADFILE dạng JSON, cập nhật hằng tuần) | Từ vựng, âm On/Kun, số nét, bộ thành phần, tra theo bộ thủ | EDRDG (CC BY-SA), phải ghi công |
| Unihan dạng JSON, trường kVietnamese | Âm Hán Việt của từng chữ | Giấy phép Unicode |
| hanzi-writer-data-ja (từ AnimCJK) | Hoạt hình thứ tự nét | Kiểm tra giấy phép AnimCJK trước khi phát hành |
| KanjiCanvas | Nhận dạng chữ viết tay, chạy phía client | MIT |
| Kanjium | Cao độ (pitch accent) | CC BY-SA 4.0 |
| kanji-data | Cấp JLPT của kanji | Xem README của repo |
| kanji-frequency | Độ phổ biến, thứ tự gợi ý học | CC BY 4.0 |
| Tatoeba (cặp câu Nhật–Việt và Nhật–Anh) | Câu ví dụ | CC BY 2.0 FR, một phần CC0 |
| TALPCo | Câu tiếng Nhật có bản dịch tiếng Việt | CC BY 4.0 |

Lưu ý khi xử lý dữ liệu:

- Trường kVietnamese của Unihan có thể lẫn cả âm Nôm. Script build chọn âm Hán Việt chính, đồng thời sinh file `hanviet-overrides.json` cho 2.136 chữ thường dùng (jōyō) để sửa tay. Trong app, người dùng sửa được âm Hán Việt của từng chữ.
- JMdict không có nghĩa tiếng Việt. Nghĩa tiếng Việt lấy từ kho của người dùng; nghĩa tiếng Anh chỉ để tham khảo.
- Dữ liệu CC BY-SA khi đã biến đổi vẫn phải giữ giấy phép CC BY-SA. Mã nguồn app dùng giấy phép riêng được. Trang Giới thiệu liệt kê đủ nguồn, tác giả và giấy phép.

Quy trình build (`scripts/`, chạy bằng Node):

1. Tải bản phát hành mới nhất của từng nguồn.
2. Lọc và gộp: bản mặc định giữ từ phổ biến và kanji jōyō; bản đầy đủ là gói tải thêm.
3. Tính sẵn họ chữ, chữ giống nhau và âm Hán Việt ghép.
4. Chia thành các mảnh JSON dưới 200 KB theo ký tự đầu, kèm file chỉ mục tìm kiếm, đặt trong `public/dict/`.
5. Service worker cache mảnh nào được dùng. Nút "Tải từ điển offline đầy đủ" hiện thanh tiến độ theo dung lượng.

### 8.2 Nơi lưu tiến độ học

Mặc định: IndexedDB trên máy, qua Dexie.js. Miễn phí, không giới hạn số lần ghi, chạy offline. Điểm yếu là mỗi máy giữ dữ liệu riêng, chưa đồng bộ sang máy khác. Giai đoạn 1–4 chỉ dùng cách này, kèm xuất và nhập file sao lưu.

Tùy chọn sau này: đồng bộ điện thoại và máy tính bằng dịch vụ có gói miễn phí (kiểm tra lại hạn mức trước khi làm, vì các gói này có thể đổi):

| Dịch vụ | Gói miễn phí (kiểm tra tháng 12/2026) | Điểm cần biết |
|---|---|---|
| Firebase Firestore | 1 GiB dữ liệu, 50.000 lượt đọc và 20.000 lượt ghi mỗi ngày | Có sẵn chế độ offline và đăng nhập Google; không bị tạm dừng khi ít dùng. Hợp nhất cho người dùng cá nhân. |
| Supabase | Postgres 500 MB mỗi dự án | Dự án miễn phí bị tạm dừng nếu một tuần không có hoạt động, phải vào bảng điều khiển để bật lại. |

Nếu làm đồng bộ: IndexedDB vẫn là nơi lưu chính, dịch vụ trên mây chỉ là bản sao. Mỗi từ, thẻ và bản ghi ôn là một bản ghi riêng có `updatedAt`. Khi xung đột, bản mới hơn thắng. Log ôn chỉ thêm, không sửa. Gom các lần ghi lại để không vượt hạn mức mỗi ngày.

## 9. Giao diện và trải nghiệm

- Ý tưởng thiết kế: giấy luyện chữ genkō yōshi. Chữ Nhật nằm trong ô vuông có đường chữ thập mờ, bài hoàn thành đóng con dấu hanko đỏ. Giao diện tĩnh lặng, tập trung vào tấm thẻ.
- Màu: nền trắng, chữ mực đen #17181c, dải điều hướng màu chàm #1d2f57, điểm nhấn đỏ son #cf3b26. Bốn nút chấm điểm màu đỏ, hổ phách, xanh chàm, xanh lá. Chế độ tối cùng bảng màu, nền #0f131c.
- Chữ: Be Vietnam Pro cho tiếng Việt, Klee One cho chữ Nhật lớn (nét giống chữ viết tay trong sách, giúp nhìn rõ cấu trúc nét), Zen Kaku Gothic New cho kana nhỏ. Chữ thường 16–17 px, không chữ nào dưới 13 px.
- Ưu tiên điện thoại: không tràn ngang ở màn hình 360 px. Vùng chạm tối thiểu 44 px, bốn nút chấm điểm nằm trong tầm ngón cái. Thanh tab đáy có chừa vùng an toàn trên iPhone.
- Tiếp cận: gắn `lang="ja"` cho mọi đoạn tiếng Nhật. Kết quả đúng/sai đọc qua aria-live. Viền focus rõ ràng, độ tương phản đạt WCAG AA. Phải dùng được hoàn toàn bằng bàn phím.
- Chuyển động: chỉ có hiệu ứng lật thẻ và hiệu ứng đóng dấu, tắt khi hệ thống bật prefers-reduced-motion.
- Không dùng alert, confirm hay prompt. Dùng hộp thoại tự dựng và thông báo nhỏ có nút hoàn tác.
- Trạng thái trống và lỗi: mọi màn hình có trạng thái trống hướng dẫn bước tiếp theo. Lỗi hiện bằng tiếng Việt dễ hiểu, không hiện stack trace.
- Hiệu năng: lật thẻ và chấm điểm phản hồi dưới 50 ms. Kho 10.000 từ vẫn mượt. Lighthouse đạt từ 90 điểm ở các mục Performance, Accessibility và Best Practices.

## 10. Chừa chỗ để gắn AI sau này

Bản này chưa có AI, nhưng kiến trúc phải cho phép thêm AI sau mà không phải viết lại. Định nghĩa các interface dưới đây và viết sẵn bản cài đặt cục bộ cho từng cái:

```ts
interface DictionaryProvider { lookup(q: string): Promise<LookupResult> }       // hiện tại: JMdict offline
interface HandwritingProvider { recognize(strokes: Stroke[]): Promise<string[]> } // hiện tại: KanjiCanvas
interface MnemonicProvider { suggest(kanji: string): Promise<string | null> }     // hiện tại: khung gợi ý từ tên bộ thủ
interface SentenceChecker { check(sentence: string, targetWords: string[]): Promise<CheckResult | null> } // hiện tại: trả về null
```

- Mọi giao diện chỉ gọi qua các interface này. Provider trả về null thì giao diện ẩn tính năng tương ứng.
- Chưa làm màn hình nhập API key. Chỉ để một ghi chú trong README về cách thêm provider AI. Khi có key, key sẽ chỉ lưu trên máy người dùng và chỉ gửi đi khi họ bấm nút.
- Những tính năng sẽ nối vào đây sau này: tra nghĩa tiếng Việt cho từ chưa có trong kho, gợi ý mẹo nhớ, sửa câu tự đặt, nhận dạng chữ viết tay khó.

## 11. Thứ tự triển khai và tiêu chí hoàn thành

Làm từng giai đoạn. Cuối mỗi giai đoạn: chạy toàn bộ test, cập nhật README, báo cáo đã làm gì, còn gì và đã quyết định gì. Sau đó dừng lại chờ xác nhận.

1. Giai đoạn 1, bản dùng được hằng ngày: khung dự án, IndexedDB, tập thẻ, nhập JSON và văn bản tự do có xem trước (phần kiểm tra chéo với từ điển bật lên ở giai đoạn 2), Kho từ, Học hôm nay với FSRS (thẻ recognize và recall, lật thẻ và gõ đáp án), hoàn tác, cài đặt, sao lưu và khôi phục, file nhắc .ics, PWA, thống kê cơ bản.
2. Giai đoạn 2, từ điển offline: script build dữ liệu, trang Tra từ, trang chi tiết từ, trang Hán tự có thứ tự nét, vẽ chữ để tra, tra theo bộ thủ, thêm từ từ kết quả tra.
3. Giai đoạn 3, phương pháp học: đoán âm On từ Hán Việt, họ chữ, mẹo nhớ và câu chuyện kanji, ba cấp thẻ (thêm reading và cloze), furigana mờ dần, hộp dán câu, tab Luyện tập.
4. Giai đoạn 4, nâng cao: luyện phân biệt và sổ hay nhầm, chế độ rảnh tay, shadowing, cao độ, chia động từ, thói quen (mục tiêu tối thiểu, đóng băng chuỗi, phiên 2 phút), độ sẵn sàng JLPT.
5. Giai đoạn 5, tùy chọn: đồng bộ qua Firebase theo mục 8.2.

Tiêu chí hoàn thành (mỗi dòng là một bài test tự động hoặc một bước kiểm tra tay ghi trong README):

- [ ] Nhập file mẫu 2 từ thì tạo 2 từ. Nhập lại đúng file đó thì 0 từ mới, 2 từ cập nhật, tiến độ giữ nguyên.
- [ ] JSON hỏng thì báo rõ lỗi và không ghi gì. Mục thiếu word hoặc meaning bị bỏ qua và có báo số thứ tự.
- [ ] Thẻ mới chấm Quên quay lại sau khoảng 1 phút. Chấm Dễ thì không ra lại trong ngày.
- [ ] Giới hạn từ mới mỗi ngày được tôn trọng, và đặt lại đúng lúc 4:00 sáng.
- [ ] Hoàn tác 3 lần liên tiếp khôi phục đúng trạng thái thẻ, log và bộ đếm.
- [ ] Gõ benkyou, べんきょう hay ベンキョウ đều khớp với べんきょう. Gõ gakkou ra がっこう, gõ shinbun ra しんぶん.
- [ ] Module Hán Việt↔On dự đoán đúng phần vần cuối cho ít nhất 80% trong 100 chữ kiểm thử.
- [ ] Chia động từ đúng mọi dạng cho 行く, する, 来る, 食べる, 書く, 泳ぐ, 話す, 待つ, 死ぬ, 遊ぶ, 読む, 帰る, 買う, いい, 高い, きれい.
- [ ] Sau lần tải đầu, tắt mạng vẫn học được và tra được các phần từ điển đã cache.
- [ ] Xuất sao lưu, xóa toàn bộ, nhập lại: mọi từ, thẻ, log, cài đặt và câu chuyện kanji giống hệt ban đầu.
- [ ] Màn hình 360 px không tràn ngang. Lighthouse từ 90 điểm. Dùng được toàn bộ bằng bàn phím.
- [ ] Trang Giới thiệu liệt kê đủ nguồn và giấy phép ở mục 8.
- [ ] Parser văn bản tự do cho ra đúng bảng "Kết quả mong đợi" ở mục 4 với đoạn ví dụ mẫu, từng trường và từng cảnh báo.
- [ ] Tạo tập mới từ đoạn văn bản mẫu, rồi nhập thêm 3 dòng vào chính tập đó: không tạo trùng, từ cũ giữ nguyên tiến độ.
- [ ] Học một tập con chỉ ra thẻ của tập đó; học tập cha ra cả thẻ của các tập con.
- [ ] Xóa tập với tùy chọn "chuyển từ sang tập khác" không làm mất từ nào và không mất tiến độ.

## 12. Triển khai online

App là web tĩnh nên đưa lên mạng miễn phí được. Hosting mặc định là Cloudflare Pages, dự phòng là GitHub Pages.

| Hosting | Gói miễn phí (kiểm tra tháng 12/2026) | Ghi chú |
|---|---|---|
| Cloudflare Pages | Băng thông không giới hạn, 500 lần build mỗi tháng, tối đa 20.000 file mỗi site, mỗi file tối đa 25 MiB | Chọn mặc định. Có tên miền miễn phí *.pages.dev. |
| GitHub Pages | Site tối đa 1 GB, băng thông giới hạn mềm 100 GB mỗi tháng | Không được dùng cho dịch vụ thương mại. |

Yêu cầu cho công cụ lập trình:

- Thêm workflow GitHub Actions: chạy lint và test, build (`npm run build` ra thư mục `dist`), rồi deploy lên Cloudflare Pages mỗi khi push lên nhánh main. Mỗi pull request có bản xem trước riêng.
- Giữ tổng số file dưới 5.000 để còn xa giới hạn 20.000 file. Gộp các mảnh từ điển theo nhóm ký tự, không tạo mỗi kanji một file.
- Thêm file `_headers`:
  - Cache lâu dài cho file có hash trong tên và cho `public/dict/`.
  - no-cache cho `index.html` và `sw.js`.
  - Content-Security-Policy chỉ cho phép chính site và Google Fonts.
- Service worker báo "Có bản mới, tải lại?" khi phát hành phiên bản mới, không tự tải lại giữa phiên học.
- Mỗi người dùng có dữ liệu riêng trong trình duyệt của họ. Site công khai không lưu dữ liệu ai trên máy chủ, nên chưa cần đăng nhập.
- Nếu bật đồng bộ Firebase (giai đoạn 5): đăng nhập bằng Google. Security Rules chỉ cho mỗi người đọc và ghi dữ liệu của chính mình. Lưu ý hạn mức miễn phí tính chung cho cả dự án, không tính riêng từng người dùng, nên phải gom lần ghi và theo dõi mức dùng.
- README có hướng dẫn từng bước: tạo dự án Cloudflare Pages, gắn repo GitHub, đặt biến môi trường, gắn tên miền riêng (không bắt buộc).
