# Kotoba mỗi ngày

Ứng dụng web học từ vựng tiếng Nhật bằng **thẻ lật kiểu Quizlet**, tự chọn từ cần học mỗi ngày theo lặp lại ngắt quãng (FSRS), cho người Việt. Chạy hoàn toàn trong trình duyệt, dùng được khi không có mạng.

- **Thẻ hai mặt** (mặt trước / mặt sau, chữ tự do, nhiều dòng). Nhập như Quizlet: dán văn bản hoặc chọn tệp `.txt/.csv/.tsv`, chọn dấu ngăn giữa hai mặt và giữa các thẻ, xem trước rồi nhập. Có bộ mẫu N5 (15 thẻ) một chạm.
- **Học hôm nay**: thẻ to, chạm hoặc Space để lật (lật qua lại bao nhiêu lần cũng được, có hiệu ứng xoay 3D), chấm **Chưa thuộc** / **Đã thuộc** bằng nút, phím hoặc **vuốt trái/phải**. Nút **Quay lại thẻ trước** (‹, phím U hoặc Z) huỷ lượt chấm vừa rồi và đưa đúng thẻ đó về mặt trước để chấm lại; bấm tiếp để lùi thêm thẻ. App tự chọn thẻ đến hạn ôn cộng một số từ mới mỗi ngày; hết thì "Học thêm 10 từ mới".
- **Thông báo**. Bấm chuông cạnh “Học hôm nay” để xem lời nhắc sao lưu và gợi ý giảm số từ mới khi sắp dồn thẻ ôn. Số trên chuông cho biết có bao nhiêu lời nhắc. Bấm từng lời nhắc để mở đúng mục trong Cài đặt. Chuông hoạt động cả khi chưa cấp quyền thông báo cho trình duyệt.
- **Lật thẻ tự do** (`#/flashcards`): duyệt cả tập như bộ thẻ Quizlet, trước/sau, trộn; không ghi lịch ôn.
- **Tra Hán tự ngoại tuyến**. Bôi đen chữ trên thẻ rồi bấm “Tra Hán tự”, hoặc bấm 漢 để tra cả mặt thẻ. Bảng tra có 6.359 chữ với số nét, nghĩa và các âm đọc có sẵn. Chữ từ Mazii có thêm cấp JLPT và các mục **Cấu tạo**, **Ví dụ**, **Bình luận** khi có dữ liệu.
- **Kho từ** nhiều tập (tập con "N3 › Bài 5"), mỗi tập ghi số từ, số từ đã học (đã trả lời ít nhất một lần trong Học) và số từ đến hạn, tính cả tập con, bảng thẻ lọc/sắp xếp/thao tác hàng loạt, form sửa thẻ, nhãn, xuất tập ra `.tsv`.
- **Thống kê** (mở từ dòng "Hôm nay … · chuỗi … ngày" ở Học, hoặc ở đầu Cài đặt): chuỗi ngày (kèm hôm nay còn thiếu mấy lượt để giữ chuỗi), **Từ cần ôn** (từ bị chấm Chưa thuộc trong 30 ngày học gần đây, kèm lý do, gắn sao để ôn riêng), dự báo, lịch học. Sao lưu/khôi phục, file nhắc học `.ics`, thông báo cục bộ, giao diện sáng/tối.
- PWA: cài lên màn hình chính điện thoại, học được khi không có mạng.

Không máy chủ, không tài khoản: mọi dữ liệu nằm trong trình duyệt của bạn. Trợ lý AI chạy qua máy chủ của chủ app, dùng model Qwen4-35B-A3B trên DeepInfra (xem "Trợ lý AI (DeepInfra)"). Đây là **giai đoạn 1.5** (thiết kế lại sau giai đoạn 1); thiết kế ở `docs/superpowers/specs/2026-12-10-kotoba-redesign-design.md`, yêu cầu gốc ở `docs/requirements.md` (chỗ nào mâu thuẫn thì bản thiết kế lại thắng). Đã bỏ khỏi app: Luyện tập, Tra từ, chế độ gõ đáp án, nhiều loại thẻ, khối "cách đọc kanji", kiểm tra Hán Việt khi nhập, nhập JSON/văn bản tự do kiểu cũ.


## Phím tắt

**Học hôm nay** (`#/`)

| Phím | Việc |
|---|---|
| Space hoặc Enter | Lật thẻ (qua lại bao nhiêu lần cũng được) |
| ← hoặc 1 | Chưa thuộc |
| → hoặc 2 | Đã thuộc |
| U hoặc Z | Hoàn tác lượt chấm vừa rồi |
| E | Sửa thẻ |
| P | Đọc mặt đang hiện (khi máy có giọng tiếng Nhật) |
| Esc | Đóng bảng Tra Hán tự |

Trên điện thoại: chạm thẻ để lật, kéo ngang thẻ để chấm (quá khoảng 35% bề rộng hoặc vuốt nhanh là chấm, thả sớm thì thẻ bật về). Bôi đen chữ không lật và không chấm thẻ.

**Lật thẻ tự do** (`#/flashcards`): ← / → thẻ trước / sau, Space lật. Không ghi lịch ôn.

Phím tắt bị bỏ qua khi đang gõ trong ô nhập hoặc khi có hộp thoại mở.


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
bin/e2e --repeat-each=3   # chạy mỗi bài 3 lần để bắt bài không ổn định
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
  db/                Dexie: schema (db.ts, DB_VERSION 3), kiểu (types.ts), notes, study (chấm, hoàn tác, hàng đợi),
                     decks, importService, backup, settings, statsService, legacy.ts (chuyển dữ liệu v1/v2 sang thẻ hai mặt)
  lib/               logic thuần, không import Dexie/React/db (có Vitest cạnh từng file)
    srs/             fsrs.ts (bọc ts-fsrs), day.ts (mốc 4:00), queue.ts (hàng đợi, giới hạn), format.ts
    flashImport/     split (tách thẻ, đoán dấu ngăn), plan (Mới/Cập nhật/Trùng/Thiếu mặt), tsv (xuất tập)
    kanji/           dict.ts (gộp hai nguồn khi cần, tách kanji, tra tối đa 12 chữ)
    ics.ts, stats.ts, providers.ts (§10), speech.ts, shuffle.ts, shortcuts.ts, decks.ts, format.ts, ids.ts …
  data/              n5.tsv (bộ mẫu 15 thẻ, đóng gói vào mã bằng `?raw`)
  features/          màn hình: study (Học, vuốt, thẻ lật), browse (Lật thẻ tự do), kanji (nút Tra, bảng tra), deck,
                     import, stats, settings, backup, about, layout
  hooks/             useLiveQuery (truy vấn sống Dexie, huy hiệu số thẻ), useHasVoice
  ui/                Dialog, Toast, Button, Banner, Chart (SVG), Icon, ErrorBoundary
  pwa/               đăng ký service worker, thông báo cục bộ, nhận dạng iOS, kiểm tra header hosting
  styles/            tokens.css (màu, theme sáng/tối), base.css, buttons.css, nav.css, dialog.css, toast.css, forms.css, fonts.ts
scripts/             size.mjs (ngân sách JS), sizeLib.mjs, build-icons.mjs (icon, ảnh khởi động)
public/              icons/, splash/, kanji_dict/ (Mazii, phần bổ sung KANJIDIC2 và giấy phép), _headers, robots.txt
e2e/                 Playwright: journey (cả hành trình), study, import, browse, kanji, layout (360 px), offline
perf/                đo độ trễ chấm điểm (không chạy trong CI)
.github/workflows/   ci.yml
vercel.json          cấu hình build và header cho Vercel
docs/                yêu cầu gốc, thiết kế giai đoạn 1 và 1.5 (docs/superpowers/specs/)
```

## Định dạng nhập

Vào **Kho từ → Nhập thẻ** (hoặc `#/import`): dán văn bản, hoặc chọn/kéo thả tệp `.txt`, `.csv`, `.tsv` (UTF-8, UTF-16, hoặc Shift_JIS do Excel tiếng Nhật lưu), hoặc bấm **Dùng bộ mẫu N5** (15 thẻ, vào tập "Mẫu N5"). Mỗi thẻ có hai mặt, app **không** tách kanji, cách đọc hay Hán Việt: mặt trước và mặt sau là chữ tự do.

- **Giữa mặt trước và mặt sau**: Tab, dấu phẩy, gạch ngang ` - ` (có dấu cách hai bên) hoặc dấu tùy chỉnh. App tự đoán (Tab khi có trong ít nhất một nửa số dòng; rồi ` - ` khi có trong ít nhất 80% dòng; rồi `,` khi có trong ít nhất một nửa số dòng) cho tới khi bạn chọn; không đoán được thì dùng Tab.
- **Giữa các thẻ**: xuống dòng, chấm phẩy hoặc dấu tùy chỉnh.
- **Xuất từ Quizlet cho chính xác**: trong Quizlet chọn Xuất, "Giữa thuật ngữ và định nghĩa" là **Tab**, "Giữa các thẻ" là **Tùy chỉnh** `###`; trong Kotoba chọn Tab và dấu tùy chỉnh `###` giữa các thẻ. Khi đó thẻ có nhiều dòng ở cả hai mặt cũng được tách đúng, không phải đoán.
- **Dòng nối tiếp** (chỉ khi giữa các thẻ là xuống dòng; với chấm phẩy hay dấu tùy chỉnh thì mỗi đoạn là đúng một thẻ): dòng không có dấu ngăn mặt (hoặc mặt trước trống) là phần tiếp của mặt sau thẻ ngay trên, nối bằng xuống dòng. Ví dụ `用意<Tab>ようい「DỤNG Ý」` rồi dòng `Sẵn sàng` cho một thẻ có mặt sau hai dòng. Dòng có dấu ngăn mà mặt sau trống (`見つめる,`) là một thẻ riêng, hiện "Thiếu mặt".
- **Tập tiếng Nhật (Quizlet xuất bằng dấu phẩy)**: khi đa số thẻ có kana/kanji ở mặt trước, dòng nào mà phần trước dấu ngăn không phải từ tiếng Nhật (`Xin lỗi, tôi lạc đường.`) hoặc là một nhãn giải thích (`こと: …`, `量る → …`) cũng là phần tiếp của thẻ trên. Mặt trước được chứa dấu phẩy sau một mã ngắn (`Vnai, Vru + ように言う,…`). Tập không có chữ Nhật ở mặt trước thì tách như thường.
- **Đổi mặt trước/sau** khi văn bản ghi nghĩa trước, chữ Nhật sau.
- Ô trong ngoặc kép kiểu RFC 4180 (`"…"`, `""` là một dấu ngoặc) giữ được Tab, xuống dòng và dấu ngăn bên trong, như tệp Quizlet, Anki hay bảng tính xuất ra.

Ví dụ cho từng dấu ngăn giữa hai mặt (mỗi thẻ một dòng):

```
# Tab (Tab là ký tự Tab thật; cột thứ ba trở đi nối vào mặt sau bằng xuống dòng)
学生	がくせい · học sinh, sinh viên
猫	con mèo

# Dấu phẩy: tách ở dấu phẩy ĐẦU TIÊN không nằm trong ngoặc kép, phần sau giữ nguyên (nghĩa hay có dấu phẩy)
学生,がくせい · học sinh, sinh viên
"勉強, べんきょう",học tập

# Gạch ngang ( - ): tách ở " - " đầu tiên
先生 - せんせい · giáo viên

# Dấu tùy chỉnh, ví dụ "=": cắt ở lần xuất hiện đầu tiên
犬=con chó
```

Giữa các thẻ có thể là chấm phẩy thay cho xuống dòng, ví dụ với Tab giữa hai mặt: `猫<Tab>con mèo;犬<Tab>con chó` (hai dấu ngăn phải khác nhau). Thẻ nhiều dòng cần ngoặc kép:

```
"毎日
まいにち"	"mỗi ngày
(xuống dòng trong một mặt)"
```

Xem trước ghi rõ từng thẻ: **Mới**, **Cập nhật** (cùng mặt trước, mặt sau khác, và trong tập chỉ có đúng một thẻ như vậy: thay mặt sau, giữ tiến độ học), **Trùng** (giống hệt, bỏ qua) và **Thiếu mặt** (bỏ qua, có số dòng). So sánh sau khi chuẩn hóa (NFC, bỏ khoảng trắng hai đầu, CRLF thành LF). Từ đồng tự khác nghĩa (như 辛い) cùng mặt trước mà khác mặt sau, khi tập đã có nhiều thẻ như thế, được tính là **Mới**. Nhập vào tập có sẵn (`?deck=<id>` chọn sẵn tập đó) hoặc tập mới; mọi thẻ ghi trong một giao dịch, lỗi giữa chừng thì không ghi gì.

**Từ đã có**: khi thêm từ ở Thêm thẻ, Sửa thẻ, Tra từ, Nhập thẻ, cụm hội thoại hoặc qua Trợ lý, app báo nếu từ đó (dòng đầu mặt trước) đã có trong Kho từ, ghi rõ tập và nghĩa. Đó chỉ là cảnh báo: vẫn thêm được. Nhập thẻ có công tắc **Bỏ qua N từ này**.

Xuất tập: Kho từ → menu của tập → **Xuất (.tsv)**: mặt trước, Tab, mặt sau, ngoặc kép khi cần, có BOM để Excel mở đúng tiếng Nhật/Việt; nhập lại được y nguyên. **Xuất từ đã học (.txt)** (cùng menu) tải danh sách các từ của tập (cả tập con) đã gặp trong Học hoặc Thẻ ghi nhớ, kèm nghĩa, mỗi từ một dòng theo thứ tự học lần đầu. Tệp sao lưu (`.json`) khôi phục ở Cài đặt → Khôi phục, không ở trang nhập.


## Dữ liệu và sao lưu

- **Mọi dữ liệu nằm trong trình duyệt này** (IndexedDB). Trình duyệt khác, máy khác, chế độ ẩn danh hay app đã cài trên iPhone đều có kho riêng. Chỉ khi bạn bật **Đồng bộ** (bên dưới), dữ liệu mới được gửi tới cơ sở dữ liệu Turso của chính bạn.
- Xóa dữ liệu trang web của trình duyệt (hoặc iOS dọn bộ nhớ của trang lâu không mở) là **mất hết**. App xin `navigator.storage.persist()` sau lần nhập đầu tiên, nhưng đó không phải bảo đảm.
- **Hãy sao lưu thường xuyên**: Cài đặt → Sao lưu tải về file JSON (định dạng 2) chứa mọi tập, thẻ, lịch ôn, lịch sử ôn và cài đặt. App nhắc khi đã hơn 14 ngày chưa sao lưu. File sao lưu giai đoạn 1 (định dạng 1) vẫn khôi phục được: app chuyển sang thẻ hai mặt giống như khi nâng cấp kho dữ liệu.
- **Khôi phục thay toàn bộ dữ liệu hiện tại** bằng nội dung file (không trộn). App kiểm tra file trước; file sai cấu trúc thì không đổi gì. Muốn chuyển dữ liệu sang máy/trình duyệt khác: sao lưu ở máy cũ, khôi phục ở máy mới.
- Muốn chia sẻ một tập cho người khác (không kèm tiến độ): Kho từ → menu của tập → Xuất (.tsv).
- **Nâng cấp lên thẻ hai mặt (kho dữ liệu phiên bản 3).** Lần đầu mở bản giai đoạn 1.5, app tự chuyển dữ liệu cũ, không mất tiến độ: mặt trước là từ; mặt sau là các dòng cách đọc (bỏ nếu giống từ), Hán Việt, nghĩa, câu ví dụ `câu (cách đọc) — nghĩa`, `Mẹo: …`, `Âm giống: …`; `jlpt` thành nhãn (vd `N5`); ảnh cũ giữ và hiện dưới mặt sau. Mỗi từ giữ **một** thẻ: thẻ Nhận ra nếu đã ôn, không thì thẻ đã ôn nhiều nhất; lịch sử ôn của các thẻ bỏ đi chuyển sang thẻ được giữ. Câu chuyện chữ Hán và cặp từ dễ nhầm bị bỏ.
- **Cảnh báo khi quay lại bản cũ (quan trọng, đọc trước khi bấm Rollback trên Vercel):** sau khi đã mở bản giai đoạn 1.5 (kho dữ liệu phiên bản 3), quay Vercel về bản giai đoạn 1 sẽ **không mở được dữ liệu** (trình duyệt không cho mở kho mới hơn bằng mã cũ). Muốn quay lại thì triển khai lại bản 1.5 (dữ liệu vẫn còn nguyên), đừng xóa dữ liệu trang. Nên sao lưu trước khi cập nhật.

- **Kho dữ liệu phiên bản 4 (gắn sao).** Bản có tính năng gắn sao thêm một chỉ mục `starredAt` cho thẻ (không đổi dữ liệu cũ). Sau khi mở bản này, quay Vercel về bản trước đó sẽ không mở được kho, giống cảnh báo trên; muốn quay lại thì triển khai lại bản mới.

- **Cảnh báo tab cũ khi nâng cấp:** nếu một tab (hoặc app đã cài) vẫn đang chạy bản giai đoạn 1 lúc bản 1.5 nâng cấp kho dữ liệu, tab đó sẽ ngừng hoạt động (kho đã sang phiên bản 3, mã cũ không đọc được). **Đóng hết tab cũ rồi mở lại app**; dữ liệu không mất. Bản 1.5 khi bị tab mới hơn nâng cấp thì tự đóng kho và tải lại.

## Gắn sao và "Chỉ học từ gắn sao"

- Khi học (Học hôm nay), lật thẻ hoặc sửa thẻ, bấm **☆** ở góc thẻ để gắn sao từ chưa thuộc lắm; bấm lại để bỏ. Gắn sao không lật, không chấm và không đổi lịch ôn của thẻ.
- Sao thuộc về từng thẻ, nên mỗi tập có bộ từ gắn sao riêng; tập này không ảnh hưởng tập kia. Chuyển thẻ sang tập khác thì sao đi theo thẻ.
- Kho từ → mở một tập → **Gắn sao (N)**: chọn **Chỉ học từ gắn sao trong** 1, 2, 3, 5, 7, 14 hoặc 30 ngày (tính cả hôm nay; hết lúc sang ngày mới theo "Giờ sang ngày mới"). Trong thời gian đó, Học hôm nay đưa ra **mọi** từ gắn sao của tập này và các tập con của nó, mỗi ngày một lượt: kể cả từ chưa đến hạn ôn, không tính giới hạn từ mới và giới hạn ôn mỗi ngày (từ đã ôn trong ngày thì hôm sau mới hiện lại; bấm "Lại" thì ôn lại trong ngày như thường); các từ khác của tập tạm dừng, các tập khác học như thường. Lật thẻ của tập cũng chỉ hiện từ gắn sao. Học hôm nay có dòng nhắc kèm nút **Học lại mọi từ** để tắt sớm.
- Cũng trong hộp đó: **Lật thẻ gắn sao** (lật tự do các từ gắn sao, không đổi lịch), **Bỏ sao tất cả**. Ở Lật thẻ, nút ☆ cạnh nút Trộn chỉ hiện thẻ gắn sao. Bảng từ có bộ lọc Trạng thái → **Gắn sao**.
- Sao và chế độ này nằm trong file sao lưu và được đồng bộ (Turso) như mọi thay đổi khác.

## Lộ trình học

Mỗi tập có lộ trình riêng, bật sẵn. Khi Học đang học một tập, lộ trình hôm nay **tự hiện ở trang chủ**, ngay dưới phần đầu trang Học: một dòng "Lộ trình hôm nay: …" khi đang có thẻ (bấm để mở các bước), mở sẵn khi đã học hết thẻ. Xem cả lộ trình, chỉnh số từ mỗi buổi hoặc tắt nó ở **Kho từ → ⋯ → Lộ trình học**. Mỗi ngày gồm:

- **Ôn thẻ đến hạn** (luôn là bước đầu).
- **Học từ mới**: ngày nào cũng đủ số từ mới của buổi cho đến khi hết từ trong tập (số từ mỗi buổi chỉnh ở trang Lộ trình; mặc định bằng số từ mới mỗi ngày Học vẫn cho). Học xong vẫn bấm "Học thêm" được.
- **Luyện dùng từ (tùy chọn)**: **Đặt câu** với từ học hôm trước và **Nhập vai** để tự nhớ ra từ khi nói (từ đã đặt câu và học từ hai ngày trước). Bỏ qua thì buổi học vẫn tính là xong, và không làm giảm số từ mới.

Lộ trình đi theo tiến độ, không theo lịch: ngày không học thì không có buổi nào bị tính; từ mới buổi trước chưa học thì hôm sau học trước, rồi thêm từ khác cho đủ số; buổi làm xong muộn vẫn được tính. Đặt câu và Nhập vai cần AI (đã đăng nhập); khi không có AI, lộ trình chỉ còn ôn và học thẻ.

Lộ trình chỉ chạy khi Học học **một tập** (chọn đúng một tập, hoặc "Tất cả các tập" khi chỉ có một tập gốc; tập con tính chung). Chọn từ hai tập trở lên thì dùng giới hạn từ mới như thường, và trang chủ hiện nút chọn một tập để học theo lộ trình. Muốn học nhiều tập theo một lộ trình: **Kho từ → Gom nhiều tập**, chọn các tập và đặt tên tập mới, rồi chọn giữ chúng làm tập con của tập mới, hoặc gộp hẳn vào tập mới. "Chỉ học từ gắn sao" tạm dừng lộ trình trong thời gian đó.

Cách làm dựa trên các nghiên cứu về học từ vựng: nhớ lại cách quãng thay vì học dồn, và tự viết, tự nói ra từ (Webb 2005, giả thuyết involvement load) giúp nhớ hơn nhìn lại thẻ.

## Tra từ

Tab **Tra từ** ở thanh dưới (`#/tra-tu?q=…`) là một trang từ điển: một ô tìm kiếm, gõ từ tiếng Nhật (kanji, hiragana, katakana) hoặc nghĩa tiếng Việt (có dấu hay không dấu đều được).

- **Từ vựng**: từ khớp nhất hiện đầy đủ (cách đọc, Hán Việt, các nghĩa đánh số, "Đã có trong tập …" nếu bạn đã có thẻ đó), các từ khác ở mục **Từ liên quan** (bấm để mở). Dữ liệu là khoảng 18.600 từ trong phần ví dụ của dữ liệu Hán tự Mazii đã có trong app (`public/kanji_dict/mazii_kanji.json`), dùng được không cần mạng. Chỉ có từ ghép nằm trong ví dụ của từng chữ Hán, nên có thể thiếu từ.
- **Tra bằng AI**: khi từ điển ngoại tuyến không có từ, app tự hỏi AI (nếu đã đăng nhập và có mạng); khi có, nút "Nghĩa chi tiết và ví dụ (AI)" cho loại từ, nghĩa, câu ví dụ và cấp JLPT. Mỗi lần tra là một lần gọi AI.
- **Hán tự**: tab thứ hai, từng chữ Hán của từ cần tra (âm On/Kun, nghĩa, cấu tạo, ví dụ).
- **Mở trên Mazii**: mở trang tra từ đó trên mazii.net ở tab mới. App không lấy dữ liệu từ trang của Mazii.
- **Tìm gần đây**: 20 từ tra gần nhất (lưu trên máy này), xoá được.

Nút **+** ở mỗi từ thêm từ đó thành thẻ (sửa được hai mặt trước khi thêm). App nhớ tập dùng lần trước.

## Báo cáo tuần

**Báo cáo tuần** (`#/bao-cao-tuan`, mở từ Cài đặt hoặc Thống kê) tóm tắt một tuần học, từ thứ Hai đến Chủ nhật (theo ngày học, bắt đầu lúc "Ngày mới bắt đầu lúc"): số ngày học, từ mới, lượt ôn, tỉ lệ nhớ đúng, thời gian học, số từ đã dùng khi Đặt câu hoặc Nhập vai, lượt ôn mỗi ngày, các ngày làm xong lộ trình, những từ quên từ hai lần trở lên và danh sách từ mới. Mỗi số đều kèm so sánh với tuần trước. Hai nút mũi tên chuyển sang tuần khác, và nút Chia sẻ chép báo cáo ra một dòng.

Báo cáo của một tuần có đủ từ **18:00 Chủ nhật**. Từ lúc đó, nếu tuần có học, chuông Thông báo ở Học báo trong ba ngày hoặc đến khi bạn mở báo cáo. Nếu đã bật thông báo đẩy, máy cũng nhận một thông báo.

## Thông báo đẩy

Nhắc học trên điện thoại cả khi app đang đóng: đến giờ nhắc (Cài đặt → Nhắc học), máy chủ gửi "Hôm nay: ôn N thẻ, học K từ mới" (không gửi nếu hôm nay đã học xong). Lúc 18:00 Chủ nhật, máy chủ gửi báo cáo tuần. Bật trong **Cài đặt → Nhắc học → Thông báo đẩy** trên từng máy. Cần đăng nhập. Trên iPhone, app phải được thêm vào Màn hình chính (iOS 16.4 trở lên).

Máy chủ chỉ giữ số liệu: số thẻ cần ôn, số từ mới mỗi ngày và dòng tóm tắt tuần, không giữ từ vựng. App gửi các số này khi mở và khi chuyển sang nền. Bản gửi đi được mã hóa theo chuẩn Web Push (RFC 8291) và ký VAPID (RFC 8292). App tự làm phần này bằng WebCrypto, không dùng thư viện ngoài (`api/_lib/webpush.ts`).

### Không cần cài gì thêm

- **Khóa VAPID**: lần đầu cần, máy chủ tự tạo một cặp khóa và cất trong Turso (bảng `kotoba_push_keys`). Đặt `VAPID_PUBLIC_KEY` và `VAPID_PRIVATE_KEY` trên Vercel thì máy chủ dùng cặp đó thay thế (tạo bằng `node scripts/vapid-keys.mjs`); đổi khóa thì mọi máy phải bật lại thông báo đẩy. `VAPID_SUBJECT` mặc định là địa chỉ https của app.
- **Lịch gửi**: workflow `.github/workflows/push-tick.yml` gọi `POST /api/push` (`op: tick`) vào phút 7, 22, 37, 52 mỗi giờ. Nó chứng minh với máy chủ bằng token OIDC GitHub cấp cho mỗi lần chạy (`audience: kotoba-push`); máy chủ kiểm tra chữ ký theo khóa công khai của GitHub và chỉ nhận đúng workflow này của repo (`VERCEL_GIT_REPO_OWNER`/`VERCEL_GIT_REPO_SLUG`, mặc định `ktoan911/new-kotoba`) trên nhánh `main`. `CRON_SECRET` trên Vercel (gửi dạng `Authorization: Bearer …`) vẫn dùng được nếu muốn gọi từ nơi khác. Biến repo `APP_URL` khi app không ở `new-kotoba.vercel.app`.
- GitHub có thể chạy lịch trễ (khi đông, có lúc trễ cả tiếng), nên thông báo có thể đến muộn hơn giờ nhắc; nhắc vẫn được gửi đến 23:00. GitHub tạm dừng lịch chạy khi repo không có hoạt động gì trong 60 ngày (bật lại ở tab Actions). Chạy tay: Actions → push-tick → Run workflow.

## Quiz

Nút **Quiz** ở đầu Học (hoặc "Quiz từ đã học" khi xong bài), `#/quiz`. Là phần **tùy chọn**: chỉ hỏi từ đã học, không bớt từ mới, không chặn Lộ trình, chạy cả khi không có mạng.

- **Ba nấc khó dần** cho từng từ: chọn nghĩa hoặc cách đọc → chọn từ tiếng Nhật hoặc nghe rồi chọn nghĩa → tự gõ (kana, kanji hoặc romaji). Mỗi ngày học một từ lên tối đa một nấc; sai thì về nấc đầu. Từ có lịch ôn từ 21 ngày bắt đầu cao hơn một nấc.
- **Ba lựa chọn**, đáp án nhiễu lấy từ chính các từ của bạn: cùng loại từ, chung kanji, độ dài gần nhau, không trùng nghĩa.
- **Báo đúng/sai ngay** kèm đáp án. Từ sai quay lại sau vài câu, tối đa 3 lần; điểm chỉ tính lần trả lời đầu.
- **Chọn từ**: tối đa nửa bài là từ hay quên hoặc sai lần trước, còn lại là từ chưa hỏi rồi từ lâu chưa hỏi nhất. Hoặc chỉ hỏi từ mới học 7 ngày, chỉ từ hay quên.
- **Lịch ôn không đổi**. Cuối bài có nút **Ôn lại từ sai trong Học**: chấm Chưa thuộc các từ sai để Học đưa chúng ra lại hôm nay.
- Kết quả từng từ (`notes.quiz`) và lựa chọn (`meta.quizOptions`) theo tài khoản.
- Cơ sở: [Dunlosky 2013](https://www.aft.org/ae/fall2013/dunlosky) (tự kiểm tra, học giãn cách), [successive relearning](https://www.retrievalpractice.org/archive/2018/successive-relearning), [Little & Bjork](https://bjorklab.psych.ucla.edu/wp-content/uploads/sites/13/2017/01/LittleBjorkMC2014.pdf) (đáp án nhiễu hợp lý), [Edutopia](https://www.edutopia.org/article/5-tips-designing-multiple-choice-quizzes) (3 lựa chọn, đúng khoảng 70–80%), [Nakata & Webb 2016](https://core.ac.uk/download/215386255.pdf) (chiều Việt → Nhật).

## Từ cần ôn (Thống kê)

- Tính ngay trên máy, không cần mạng hay AI. Lấy các lượt chấm ở **Học hôm nay** trong 30 ngày học gần đây (tính cả hôm nay, theo "Giờ sang ngày mới"); từ nào có ít nhất một lần **Chưa thuộc** thì vào danh sách.
- Thứ tự: bị Chưa thuộc ở **nhiều ngày khác nhau** trước (bấm sai ba lần trong một ngày nhẹ hơn quên ở hai ngày), rồi nhiều lượt Chưa thuộc hơn, rồi số lần quên (FSRS) cao hơn, rồi độ nhớ thấp hơn. Mỗi dòng ghi "Chưa thuộc 2/3 lượt · 2 ngày".
- Bỏ thẻ tạm ẩn, thẻ đã "Học lại từ đầu" về Mới, tập đã lưu trữ (và tập con của nó). Thẻ đang hoãn vẫn hiện. Hoàn tác một lượt chấm thì dòng tự cập nhật.
- Hiện 5 từ, **Xem thêm** tới 20. Bấm từ để mở thẻ; bấm ☆ để gắn sao, rồi dùng "Chỉ học từ gắn sao" của tập để ôn riêng các từ đó.
- Danh sách cũ "20 từ hay quên nhất" (theo tổng số lần quên từ trước tới nay) nằm trong mục thu gọn **Số lần quên tích lũy**.
- Đây là lát 1 của trợ lý học; thiết kế đầy đủ (tab Trợ lý chat, luyện giao tiếp bằng chữ) ở `docs/superpowers/specs/2026-12-14-kotoba-ai-assistant-design.md`.

## Trợ lý AI (DeepInfra)

AI dùng model **`Qwen/Qwen4-35B-A3B` trên DeepInfra** với **khóa DeepInfra của chủ app** đặt trên Vercel (`DEEPINFRA_API_KEY`, xem "Cài đặt máy chủ"); người dùng không dán khóa. Trình duyệt gửi yêu cầu tới `/api/ai` kèm mã tài khoản, máy chủ thêm model, khóa, tắt chế độ suy nghĩ (`reasoning_effort: "none"`) rồi chuyển tới DeepInfra. Chỉ tài khoản đã đăng nhập mới dùng được; mặc định không giới hạn số lượt AI (đặt `AI_DAILY_LIMIT` để giới hạn mỗi tài khoản). Học xong bài có **Đặt câu với từ vừa học**; Học có nút 💬 **Luyện giao tiếp**.

**Nhập vai** (thẻ đầu của Luyện giao tiếp) dạy theo nhiệm vụ: mỗi buổi là một việc thật cần làm xong bằng tiếng Nhật, xong việc là chính, sai nhỏ không sao. Cách làm dựa trên cách dạy hội thoại của Quỹ Giao lưu Quốc tế Nhật Bản (thẻ vai có vai, hoàn cảnh, mục đích, các bước, viết bằng tiếng mẹ đẻ; hội thoại cần 情報差・選択権・反応), các Can-do đời sống và công việc của いろどり, cách dạy theo nhiệm vụ (trước, trong, sau nhiệm vụ) và nghiên cứu về sửa lỗi (để người học tự sửa với gợi ý hiệu quả hơn đưa đáp án ngay; làm lại cùng nhiệm vụ giúp nói trôi chảy hơn).
- **Chọn**: cấp **N5–N1** (nhớ trên máy), lĩnh vực (Đời sống / Công việc / Giao lưu) và một trong 16 thẻ vai (`src/ai/kaiwaScenarios.ts`: báo điều hoà hỏng, nói chuyện tiếng ồn với hàng xóm, đặt lịch khám, xin sếp nghỉ phép, báo trễ hạn, nhận điện thoại ghi lời nhắn, phỏng vấn làm thêm, rủ bạn đi xem pháo hoa…), hoặc **Tự tạo tình huống** (gõ một dòng, AI dựng thẻ vai, 1 lượt).
- **Thẻ vai** (trước nhiệm vụ): bối cảnh, việc cần làm, các bước, nói với ai và mức lịch sự (thân mật / です・ます / kính ngữ). Bật **Phải dùng N từ đang học** (tối đa 5 từ: từ mới hôm nay, rồi từ cần ôn): từ **không hiện ra**, bạn phải tự nhớ. "Xem trước vài cách nói" đóng sẵn: nên tự thử trước. Phía nhân vật có phần bí mật (điều họ biết và **một trục trặc**) chỉ gửi cho AI, nên phải hỏi lại và thương lượng như đời thật.
- **Hội thoại** (tối đa 12 câu): nhân vật đáp đúng vai, đúng cấp, và nói lại câu sai của bạn một cách tự nhiên trong lời đáp thay vì chấm điểm. Góp ý từng câu nằm gập dưới câu đó. Các bước tự tích khi xong. **Gợi ý** cho 2 câu có thể nói tiếp. **Gõ tiếng Việt** khi bí: lượt đó chỉ hỏi cách nói (2 cách, bấm "Dùng câu này" để điền), nhân vật chờ, không tính lượt. Có Nghe, Cách đọc, Xem nghĩa.
- **Tổng kết** (1 lượt): đã xong việc chưa, điểm làm tốt, tối đa 3 câu **tự sửa** (gợi ý trước, bấm mới hiện câu hay hơn), 3–4 **cụm hay** của tình huống với nút **Lưu thành thẻ** (mặt trước là cụm, mặt sau là cách đọc và nghĩa; vào tập "Hội thoại" hoặc tập bạn chọn; cụm đã có thì bỏ qua), từng từ đang học: **tự nhớ ra** / **dùng nhờ gợi ý** / **chưa dùng**. **Làm lại tình huống này** (lần 2 mang theo những câu nên thử và chỉ giao lại các từ chưa tự nhớ ra) hoặc **Làm lại, đổi diễn biến** (trục trặc khác).
- Một buổi đầy đủ tốn khoảng 1 + số câu + 1 lượt AI; hỏi cách nói mỗi lần 1 lượt.

**Đặt câu**: viết một câu, AI sửa và giải thích. Có từ mục tiêu thì **Đặt vào tình huống** (1 lượt): mỗi từ một tình huống đời thật (ở đâu, với ai, muốn nói ý gì, có thể kèm câu người kia nói) và một mẹo dùng từ; câu của bạn được xét cả độ hợp tình huống, kèm tối đa 2 **cách nói khác** (thân mật / lịch sự).

**Trợ lý** (tab `#/tro-ly`, giữa Tra từ và Cài đặt): nhắn bằng tiếng Việt để hỏi về tiếng Nhật, hoặc **nhờ làm mọi việc trong app**: "thêm 猫, 犬 vào N5 rồi gắn sao", "tìm các từ hay quên và tạm ẩn từ 鳥", "tạo tập N4 › Bài 2 rồi nhập danh sách này…", "đổi giao diện tối, 15 từ mới mỗi ngày", "chỉ học từ gắn sao của N5 trong 3 ngày", "tải file sao lưu", "mở Thống kê", "hôm nay cần học gì", "gom Bài 1 và Bài 2 thành N4"…

**Hỏi AI về thẻ này** (nút ✦ ở góc thẻ trong Học và Thẻ ghi nhớ): mở Trợ lý kèm thẻ đang xem; câu hỏi tiếp theo (gõ, hoặc bấm "Giải thích từ này", "Cho thêm ví dụ", "Phân biệt với từ gần nghĩa", "Mẹo nhớ từ này") được gửi kèm id, tập, hai mặt của thẻ, nên "từ này" là thẻ đó và Trợ lý sửa được chính thẻ đó khi bạn nhờ. Chat chỉ hiện "Về thẻ: …"; bấm ✕ để bỏ thẻ trước khi gửi.

- Trợ lý dùng **công cụ** gọi đúng các hàm mà các màn hình dùng (`src/ai/agent/tools.ts`): tìm/thêm/sửa thẻ, gắn sao, tạm ẩn, chuyển tập, nhãn, chấm Đã thuộc/Chưa thuộc, học lại từ đầu, xóa; tạo/đổi tên/mô tả/tập cha/từ mới mỗi ngày/lưu trữ/chỉ học từ gắn sao/bỏ sao/xuất .tsv/gom/gộp/xóa tập; xem lộ trình hôm nay, bật/tắt lộ trình, đổi số từ mới mỗi buổi; xem báo cáo tuần; nhập văn bản dán vào chat (cùng bộ tách với trang Nhập); đổi cài đặt; học thêm từ mới hôm nay, hoàn tác lượt chấm, bộ mẫu N5; tải sao lưu, tải file nhắc học, đồng bộ ngay, đăng xuất, xóa toàn bộ dữ liệu; tra từ (từ điển ngoại tuyến) và Hán tự; xem số liệu; mở mọi màn.
- Mỗi việc đã làm hiện thành dòng ✓ ("Thêm 2 thẻ vào N5: 猫, 犬") ngay trên câu trả lời.
- **Việc không hoàn tác được phải bấm Xác nhận**: xóa thẻ/tập, gộp tập (cả gom kiểu gộp hẳn), học lại từ đầu, đăng xuất, xóa toàn bộ dữ liệu. Chat hiện thẻ "Xóa tập "Bài 3" và 42 thẻ…? [Xác nhận] [Hủy]"; gõ tin khác thay vì bấm là hủy.
- **Không dán mật khẩu hay token vào chat** (chat gửi lên DeepInfra). Khôi phục từ file, bật thông báo: Trợ lý mở Cài đặt để bạn tự làm.
- Mỗi tin nhắn tối đa 4 lượt gọi AI; một lệnh thường 2–3 lượt (khoảng 3.500 token mỗi lượt). Khi DeepInfra báo phải chờ vài giây, Trợ lý tự chờ ("Đang chờ hạn mức AI…") rồi làm tiếp; hết lượt trong ngày (của tài khoản hoặc của cả app) thì báo lỗi.
- **Gửi ảnh**: nút **Ảnh** cạnh nút Gửi (trên điện thoại chụp ảnh luôn được), hoặc dán ảnh vào ô nhắn bằng Ctrl+V. Tối đa 3 ảnh mỗi tin, gửi ảnh không kèm chữ cũng được. Trợ lý đọc chữ Nhật trong ảnh (trang sách, danh sách từ, biển hiệu, chữ viết tay…), giải thích, và thêm thành thẻ nếu bạn nhờ. Ảnh được thu nhỏ và nén JPEG ngay trong trình duyệt (cạnh dài tối đa 1.600 px, khoảng vài trăm KB, bỏ luôn thông tin vị trí/máy ảnh) rồi mới gửi. Ảnh chỉ đi cùng tin nhắn mới nhất; tin cũ hơn chỉ còn ghi chú "[n ảnh đã gửi trước đó]", và ảnh không được lưu, sao lưu hay đồng bộ.
- Gửi kèm mỗi lượt: tin nhắn, lịch sử chat gần đây, danh sách tập (tên, id, số thẻ) và kết quả công cụ (tối đa 20 thẻ, mặt thẻ cắt 80 ký tự). Cuộc chat chỉ nằm trong bộ nhớ: giữ khi chuyển màn, mất khi tải lại; **Cuộc mới** xóa.
- Thống kê có **Hỏi trợ lý** (kế hoạch ôn hôm nay) và **Ví dụ với các từ này** (ở Từ cần ôn); hai nút mở Trợ lý với câu hỏi điền sẵn, chưa gửi.

**Đặt câu** (`#/luyen`): gõ một câu tiếng Nhật (tối đa 300 ký tự), bấm **Nhận góp ý** (hoặc Ctrl/⌘+Enter; Enter chỉ xuống dòng, không gửi khi đang chọn chữ bằng bộ gõ). Trợ lý cho biết câu đúng/chưa tự nhiên/nên sửa/chưa rõ ý, câu đã sửa (có **Nghe** nếu máy có giọng tiếng Nhật), tối đa 2 ghi chú tiếng Việt, và từ mục tiêu nào đã dùng. Từ mục tiêu (tối đa 3, từ mới học hôm nay) bỏ được bằng ×.

- Model: `Qwen/Qwen4-35B-A3B` trên DeepInfra, ghi cố định trong mã (`AI_MODEL`, `src/account/protocol.ts`). Trình duyệt chỉ gọi `/api/ai` của app; máy chủ gọi `https://api.deepinfra.com/v1/openai/chat/completions`.
- **Chỉ gửi khi bạn bấm.** Mỗi lượt gửi câu của bạn và hai mặt của các thẻ mục tiêu (mỗi mặt cắt còn 120 ký tự). Không gửi ID, tên tập, lịch sử ôn hay khóa Turso.
- Khóa DeepInfra chỉ nằm trên máy chủ (Vercel), không bao giờ tới trình duyệt.
- DeepInfra tính tiền theo token (Qwen4-35B-A3B rất rẻ). Mặc định không giới hạn lượt AI; nếu hóa đơn lên cao (ai cũng tạo được tài khoản), đặt `AI_DAILY_LIMIT` và/hoặc `AI_GLOBAL_DAILY_LIMIT` trên Vercel. Khóa sai hoặc tài khoản DeepInfra hết tiền thì app báo "AI trên máy chủ chưa sẵn sàng…".
- Mỗi lượt chờ tối đa 30 giây, có nút **Dừng**; mất mạng thì vẫn sửa câu được, nút gửi tắt cho tới khi có mạng.
- Phiên luyện chỉ ở trong bộ nhớ: tải lại trang là mất, không ghi lịch ôn, không tính chuỗi.
- Kiểm thử không gọi DeepInfra thật: Vitest thay `fetch` (`setAiFetch`), Playwright giả lập `/api/ai` (`e2e/practice.spec.ts`, `e2e/assistant.spec.ts`).

## Tài khoản và đồng bộ

App mở ra màn **Đăng nhập** chỉ có ô mật khẩu. **Mật khẩu chính là tài khoản**: không email, không xác minh, tạo thoải mái. Gõ một mật khẩu chưa có thì app hỏi "Chưa có tài khoản với mật khẩu này. Tạo tài khoản mới?" (để gõ nhầm không thành kho trống). Ai biết mật khẩu là vào được tài khoản đó, và không có cách lấy lại mật khẩu: hãy chọn mật khẩu khó đoán.

- Mỗi tài khoản có kho từ riêng. Đăng nhập ở máy nào cũng thấy đúng tập, thẻ và tiến độ của tài khoản đó: app giữ một kho trong trình duyệt cho từng tài khoản (học được khi mất mạng) và tự đồng bộ với máy chủ khi mở app, khi quay lại app, khi có mạng, vài giây sau mỗi thay đổi và 5 phút một lần.
- **Dữ liệu đã có trên mọi máy trước khi có tài khoản thuộc tài khoản chủ app** (mật khẩu đặt ở biến `LEGACY_PASSWORD`). Đăng nhập bằng mật khẩu đó trên từng máy là kho cũ được dùng lại và đẩy lên tài khoản; mật khẩu khác không thấy kho cũ.
- Cài đặt › **Tài khoản**: trạng thái đồng bộ, **Đồng bộ ngay**, **Đăng xuất**. Đăng xuất giữ kho trên máy (đăng nhập lại không phải tải lại); máy dùng chung thì nên đăng xuất khi xong.
- **Mọi dữ liệu của bạn đều lên máy chủ**, bản trong trình duyệt chỉ để học khi mất mạng: tập, thẻ, tiến độ, lịch sử ôn, lộ trình, từ đã dùng khi luyện, và cả **Cài đặt**, lịch sử Tra từ, tập dùng lần trước khi thêm từ, cấp độ Luyện giao tiếp, báo cáo tuần đã xem (đồng bộ thành bảng `prefs`, mỗi giá trị một bản ghi). Chỉ những gì thuộc riêng một máy ở lại máy đó: thông báo đẩy bật trên máy nào, lần sao lưu cuối, các lời nhắc đã đóng, "Học thêm" của hôm nay. Trò chuyện với Trợ lý không được lưu ở đâu cả (tải lại trang là mất).
- Hai máy cùng sửa một thẻ: bản sửa sau cùng thắng. Xóa thẻ, xóa tập, khôi phục từ file, xóa toàn bộ dữ liệu cũng áp dụng cho mọi máy của tài khoản đó.
- Cài đặt học (từ mới mỗi ngày, giờ sang ngày…) không đồng bộ: mỗi máy, mỗi tài khoản giữ riêng.
- Đồng bộ kiểu tự dán URL/token Turso của bản trước đã bỏ.

### Cài đặt máy chủ (chủ app làm một lần)

**App quản lý**: Cài đặt → Kết nối app quản lý tạo khóa cho `/api/agent`, để trợ lý của app quản lý đọc tiến độ, thêm và sửa từ. Giao thức và giới hạn: `docs/agent-api.md`.

Đăng nhập, đồng bộ và AI chạy qua các hàm máy chủ của Vercel trong `api/` (`/api/account`, `/api/sync`, `/api/ai`). Mọi tài khoản dùng chung **một CSDL Turso của chủ app**, mỗi dòng gắn mã tài khoản. Mã tài khoản là HMAC của mật khẩu với một khóa bí mật: máy chủ không lưu mật khẩu.

1. Turso (miễn phí): `turso db create kotoba`, lấy URL bằng `turso db show kotoba --url` và token bằng `turso db tokens create kotoba`. Có thể dùng lại CSDL Turso đang đồng bộ (bảng mới tên khác bảng cũ).
2. Tạo khóa bí mật: `openssl rand -base64 32`.
3. DeepInfra: nạp tiền và tạo khóa ở deepinfra.com → Dashboard → API Keys.
4. Vercel → dự án → **Settings → Environment Variables**, thêm (chọn cả Production và Preview):

| Tên | Giá trị |
|---|---|
| `TURSO_URL` | `libsql://kotoba-….turso.io` |
| `TURSO_TOKEN` | token Turso |
| `ACCOUNT_SECRET` | chuỗi ở bước 2 (đừng đổi về sau: đổi là mọi tài khoản thành tài khoản mới) |
| `DEEPINFRA_API_KEY` | khóa DeepInfra |
| `LEGACY_PASSWORD` | mật khẩu của tài khoản chủ app (nhận dữ liệu cũ). **Chọn mật khẩu mới, dài, chưa từng ghi ở đâu**: repo này công khai |
| `AI_DAILY_LIMIT` | (tùy chọn) số lượt AI mỗi tài khoản mỗi ngày; không đặt thì không giới hạn |
| `AI_GLOBAL_DAILY_LIMIT` | (tùy chọn) tổng lượt AI mỗi ngày của cả app; không đặt thì không giới hạn |
| `ACCOUNT_CREATE_DAILY_LIMIT` | (tùy chọn) số tài khoản mới mỗi ngày từ một địa chỉ IP, mặc định 5 |
| `SYNC_ACCOUNT_MAX_ROWS` | (tùy chọn) số dòng tối đa một tài khoản lưu trên máy chủ, mặc định 200000 |

5. **Deployments → Redeploy** bản mới nhất (biến môi trường chỉ có hiệu lực sau khi deploy lại).
6. Trên từng máy đang có dữ liệu: mở app, đăng nhập bằng mật khẩu chủ app, đợi "Đồng bộ lần cuối" hiện ra.

**An toàn**: mật khẩu là tài khoản, nên ai biết mật khẩu là vào được; máy chủ chỉ lưu HMAC của mật khẩu và bản băm của mã đăng nhập, không lưu mật khẩu. Mã đăng nhập nằm trong trình duyệt cho tới khi đăng xuất, và không đổi được mật khẩu: muốn "đổi" thì làm theo **Đổi mật khẩu** dưới đây. Không bao giờ ghi mật khẩu thật vào repo (repo công khai): test dùng mật khẩu giả. Máy chủ giới hạn 10 lần đăng nhập mỗi phút và 5 tài khoản mới mỗi ngày từ một địa chỉ IP (`ACCOUNT_CREATE_DAILY_LIMIT`; đặt `0` để không ai tạo thêm tài khoản), lượt AI không giới hạn trừ khi đặt `AI_DAILY_LIMIT` / `AI_GLOBAL_DAILY_LIMIT`, và 1.000.000 bản ghi đồng bộ mỗi tài khoản, kể cả bản ghi đã xóa (`SYNC_ACCOUNT_MAX_ROWS`). Khi tài khoản đầy, máy vẫn nhận thay đổi từ các máy khác, chỉ không gửi được thay đổi mới. Thẻ quá lớn (ảnh cũ của giai đoạn 1) không đồng bộ được, vẫn nằm trên máy.

**Đổi mật khẩu** (mật khẩu là tài khoản, nên mật khẩu mới là tài khoản mới):

1. Cài đặt → **Sao lưu** để tải tệp `.json` (giữ kỹ).
2. Cài đặt → Tài khoản → **Đăng xuất**, rồi **Tạo tài khoản mới** với mật khẩu mạnh (dài, không dùng ở nơi khác).
3. Cài đặt → **Khôi phục từ file** với tệp vừa tải: dữ liệu lên tài khoản mới. Trên các máy khác, đăng xuất và đăng nhập bằng mật khẩu mới.
4. Nếu là tài khoản chủ: đổi `LEGACY_PASSWORD` trên Vercel sang mật khẩu mới.
5. Xóa tài khoản cũ trên Turso (Turso → database → SQL), thay `<KEY>` bằng `id` của tài khoản cũ trong `kotoba_accounts` (dòng có `created_at` cũ nhất là tài khoản chủ):
   `DELETE FROM kotoba_account_records WHERE account = '<KEY>'; DELETE FROM kotoba_account_rows WHERE account = '<KEY>'; DELETE FROM kotoba_accounts WHERE id = '<KEY>';`

Chạy thử trên máy: tạo `.env.local` (không commit) với 5 biến trên rồi `npm run dev`; Vite phục vụ `/api/*` bằng chính các hàm đó. `vite preview` và e2e không có máy chủ (e2e giả lập `/api/*`).

## Dữ liệu Hán tự

Kotoba tra được **6.359 chữ** từ hai tệp trong `public/kanji_dict/`. Khi một chữ có ở cả hai nguồn, ứng dụng giữ nguyên mục từ Mazii.

- [Mazii](https://mazii.net/) cung cấp **2.229 chữ** từ N5 đến N1, **20.638 ví dụ** và **10.802 bình luận**. Tệp `mazii_kanji.json` giữ nguyên các trường của nguồn và mọi cách đọc, chẳng hạn 一日 có cả いちにち, いちじつ và ついたち.
- `kanjidic2_extra.json` chứa **4.130 chữ** còn thiếu, trích từ bản từ điển cũ của Kotoba. Mỗi chữ giữ nguyên dữ liệu `[hánViệt[], on[], kun[], nghĩaTiếngAnh[], sốNét]`. Nguồn [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © EDRDG. Tệp bổ sung dùng giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) ([chi tiết](public/kanji_dict/LICENSE-kanjidic2.txt)).
- `loadKanjiDict` đọc song song hai tệp khi tra lần đầu. Service worker lưu sẵn cả hai (khoảng 4,76 MiB) để dùng ngoại tuyến. Từ điển nằm ngoài gói JavaScript và tách biệt với dữ liệu học, sao lưu và đồng bộ.
- Khi cập nhật Mazii, bỏ các chữ đã có trong Mazii khỏi tệp bổ sung và đối chiếu số lượng cùng các mục mẫu trong `src/lib/kanji/dataSpotCheck.test.ts`. Chạy `npm run build` và `npx playwright test e2e/kanji.spec.ts` để kiểm tra cả tra cứu ngoại tuyến.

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

**Lưu ý:** bốn interface `DictionaryProvider`, `HandwritingProvider`, `MnemonicProvider`, `SentenceChecker` vẫn nằm trong `src/lib/providers.ts` (cùng bản cục bộ rỗng), nhưng **giai đoạn 1.5 không có màn hình nào dùng chúng** (Tra từ, Luyện tập và mẹo nhớ đã bỏ khỏi giao diện). Chúng là điểm nối sẵn cho sau này; muốn dùng thì phải thêm màn hình tương ứng.

Để thêm một provider AI khi đó:

1. Viết một object cài interface, trả `null` khi lỗi hoặc không có key để giao diện tự ẩn tính năng.
2. API key chỉ lưu trên máy người dùng (bảng `meta` trong IndexedDB) và chỉ gửi đi khi họ bấm nút, không gọi tự động khi mở trang.
3. Chọn provider ở một chỗ: có key thì dùng bản AI, không thì bản cục bộ.
4. CSP đang chỉ cho phép `connect-src 'self'` và Google Fonts: thêm đúng tên miền của API vào `connect-src` trong cả `vercel.json` và `public/_headers` (và chuỗi CSP trong `src/pwa/hosting.test.ts`).

## Các giai đoạn sau

Chưa làm, theo `docs/requirements.md`: từ điển offline đầy đủ (JMdict, thứ tự nét, tra theo bộ thủ), phương pháp học sâu hơn (đoán âm On từ Hán Việt, mẹo nhớ), giai đoạn 5 đồng bộ Firebase (tùy chọn). Giai đoạn 1.5 đã làm trước phần tra Hán tự và bỏ các màn Luyện tập, Tra từ.


## Tiêu chí hoàn thành §11

Mỗi dòng là một tiêu chí của `docs/requirements.md` §11 (còn áp dụng sau thiết kế lại giai đoạn 1.5, trừ dòng ghi "Đã bỏ"), kèm bài test tự động (tên file › tên test) hoặc bước kiểm tra tay. "Đạt" = có test xanh trong bộ kiểm tra đầy đủ, hoặc một lần kiểm tra tay đã làm và ghi kết quả ở đây (chỉ Lighthouse trên `vite preview`). "Một phần" / "chờ kiểm tra tay" = chưa có bằng chứng cho phần đó; các bước kiểm tra tay ở mục ngay dưới bảng chưa được làm trên thiết bị thật. E2E nằm ở `e2e/*.spec.ts` (chạy bằng `bin/e2e`), còn lại là Vitest.

| # | Tiêu chí | Kiểm chứng | Trạng thái |
|---|---|---|---|
| 1 | Nhập file mẫu 2 từ thì tạo 2 từ; nhập lại đúng file đó thì 0 từ mới, 2 từ cập nhật, tiến độ giữ nguyên | (giai đoạn 1.5: nhập thẻ hai mặt) `src/db/importService.test.ts` › "adds new rows with one card each, updates the back of an update row and keeps its progress, skips the rest", "exports the deck tree oldest first, and the file imports back as all duplicates"; `src/features/import/ImportPage.test.tsx` › "shows each status in the preview, then imports the new and updated cards and keeps progress"; e2e `import.spec.ts` | Đạt |
| 2 | JSON hỏng thì báo rõ lỗi và không ghi gì; mục thiếu word hoặc meaning bị bỏ qua và có báo số thứ tự | (giai đoạn 1.5: không còn nhập JSON) thẻ thiếu một mặt hiện "Thiếu mặt" kèm số dòng và bị bỏ qua: `src/lib/flashImport/plan.test.ts`, `ImportPage.test.tsx` › "shows each status in the preview, …"; ghi lỗi giữa chừng thì không ghi gì: `importService.test.ts` › "writes nothing when a row to update no longer exists, or the deck is gone" | Đạt |
| 3 | Thẻ mới chấm Quên quay lại sau khoảng 1 phút; chấm Dễ thì không ra lại trong ngày | `src/lib/srs/fsrs.test.ts` › "new card graded Again returns in about 1 minute", "new card graded Easy does not return the same study day"; `src/db/study.test.ts` › "again returns in ~1 minute", "easy not again today" | Đạt |
| 4 | Giới hạn từ mới mỗi ngày được tôn trọng, và đặt lại đúng lúc 4:00 sáng | `src/lib/srs/queue.test.ts` › "respects new limit", "resets at 4:00"; `src/db/study.test.ts` › "daily new limit" (03:59 / 04:00); `src/features/study/StudyPage.test.tsx` › "phiên mở qua 4:00 sáng tính giới hạn từ mới theo ngày mới mà không cần tải lại" | Đạt |
| 5 | Hoàn tác 3 lần liên tiếp khôi phục đúng trạng thái thẻ, log và bộ đếm | `src/db/study.test.ts` › "undo three times"; e2e `study.spec.ts`, `journey.spec.ts` (phím U trả lại thẻ, số Mới và huy hiệu) | Đạt |
| 6 | (đã bỏ: chế độ gõ đáp án không còn trong app, xem "Quyết định" về bản thiết kế lại) | — | Đã bỏ |
| 7 | Module Hán Việt↔On dự đoán đúng phần vần cuối ≥ 80% trong 100 chữ | — | Giai đoạn 3 |
| 8 | Chia động từ đúng mọi dạng cho 16 từ mẫu | — | Giai đoạn 4 |
| 9a | Sau lần tải đầu, tắt mạng vẫn học được | e2e `offline.spec.ts` (service worker, `context.setOffline(true)`, tải lại, chấm); `kanji.spec.ts` (tra Hán tự khi ngoại tuyến) | Đạt |
| 9b | … và tra được các phần từ điển đã cache | — (chưa có từ điển) | Giai đoạn 2 |
| 10 | Xuất sao lưu, xóa toàn bộ, nhập lại: mọi từ, thẻ, log, cài đặt và câu chuyện kanji giống hệt | `src/db/backup.test.ts` › "export -> wipe -> restore gives identical tables" (so sánh sâu mọi bảng, gồm `meta` và ảnh cũ). Giai đoạn 1.5 bỏ câu chuyện kanji; file sao lưu cũ: "restoring a format-1 file gives the same data as upgrading a phase-1 database" | Đạt |
| 11a | Màn hình 360 px không tràn ngang | e2e `layout.spec.ts` › "360×740: không route nào tràn ngang khi có dữ liệu mẫu" (mọi route, đo sau khi dữ liệu đã hiện); `study.spec.ts` (thẻ và hai nút chấm gọn trong màn hình) | Đạt |
| 11b | Lighthouse từ 90 điểm | Kiểm tra tay, đã chạy trong container (xem "Lighthouse" bên dưới): di động 98 / 100 / 100 / 100 (Hiệu năng / Trợ năng / Thực hành tốt / SEO). Trên địa chỉ Vercel thật và điện thoại thật: chờ kiểm tra tay mục 7 | Đạt trên `vite preview` (đã đo, điểm ghi bên dưới); địa chỉ thật chờ kiểm tra tay (mục 7) |
| 11c | Dùng được toàn bộ bằng bàn phím | e2e `study.spec.ts` (Space/Enter/←/→/1/2/U/E); `browse.spec.ts`; `StudyPage.test.tsx`; `src/ui/Dialog.test.tsx` (Esc, giữ Tab trong hộp thoại). Các màn còn lại chờ kiểm tra tay mục 8 | Một phần: luồng học Đạt; các màn khác chờ kiểm tra tay (mục 8) |
| 12 | Trang Giới thiệu liệt kê đủ nguồn và giấy phép ở mục 8 | `src/features/about/AboutPage.test.tsx` › "liệt kê mọi nguồn dữ liệu ở §8.1 kèm giấy phép", "liệt kê thư viện dùng ở giai đoạn 1 kèm giấy phép", "liệt kê ba phông chữ theo giấy phép SIL OFL" | Đạt |
| 13 | Parser văn bản tự do cho ra đúng bảng "Kết quả mong đợi" ở §4 | (đã bỏ: giai đoạn 1.5 chỉ tách hai mặt thẻ, không còn phân tích văn bản tự do; xem `src/lib/flashImport/split.test.ts`) | Đã bỏ |
| 14 | Tạo tập mới từ đoạn văn bản mẫu, rồi nhập thêm dòng vào chính tập đó: không tạo trùng, thẻ cũ giữ nguyên tiến độ | e2e `import.spec.ts` (7 thẻ, học さんれつ, thêm 3 dòng → 2 mới + 1 cập nhật, Kho từ có 9 thẻ, さんれつ còn lịch ôn); `journey.spec.ts` (dán 猫/犬, dán lại thì cả hai "Trùng"); `src/db/importService.test.ts` | Đạt |
| 15 | Học một tập con chỉ ra thẻ của tập đó; học tập cha ra cả thẻ của các tập con | `src/db/study.test.ts` › "parent deck includes children"; `src/lib/srs/queue.test.ts` › "child deck only"; `src/features/deck/DecksPage.test.tsx` › "\"Học\" studies only that deck and opens Học hôm nay" | Đạt |
| 16 | Xóa tập với "chuyển từ sang tập khác" không mất từ nào và không mất tiến độ | `src/db/decks.test.ts` › "move: every note of Bài 5 and its subtree goes to N4 with cards and logs unchanged" | Đạt |


### Kiểm tra tay (cần thiết bị thật)

Không tự động hóa được trong CI (e2e chỉ chạy Chromium trên máy tính). **Chưa làm trên thiết bị thật**; làm sau mỗi lần deploy quan trọng, trên địa chỉ Vercel thật (HTTPS):

1. **iPhone: vuốt và bôi đen chữ.** Ở Học hôm nay: vuốt thẻ sang trái/phải chấm đúng, kéo dọc vẫn cuộn trang, chạm lật, bôi đen một từ có kanji thì hiện nút "Tra Hán tự" ở mép dưới thẻ (không đè menu chọn chữ của iOS), bấm ra bảng tra mà không lật/chấm thẻ. Nút 漢 là đường dự phòng nếu bôi đen khó dùng. Thử cả ở Lật thẻ tự do.
2. **Cài đặt, biểu tượng, màn hình khởi động.** iPhone (Safari, iOS 16.4+): làm theo mục "Cài lên iPhone / Android" bên dưới; kiểm biểu tượng 言 trên màn hình chính, màn hình khởi động nền `#f4f5fb` với biểu tượng ở giữa, thanh trạng thái đọc được ở cả sáng/tối, dải gợi ý cài biến mất trong app đã cài. Android (Chrome): menu ⋮ → Cài đặt ứng dụng; biểu tượng maskable không bị cắt chữ.
3. **Offline trên điện thoại**: mở app đã cài một lần khi có mạng, bật chế độ máy bay, mở lại: thẻ hiện ra, chấm được, tra Hán tự được.
4. **Thông báo**: Cài đặt → Nhắc học → đặt giờ nhắc sớm hơn giờ hiện tại → Cho phép thông báo → đóng app rồi mở lại: có thông báo "Bạn còn N thẻ cần học hôm nay" một lần trong ngày học. Trên iPhone chỉ chạy khi mở từ biểu tượng trên màn hình chính.
5. **Sao lưu và file .ics trong app đã cài trên iPhone** (mở từ biểu tượng, không phải tab Safari): Cài đặt → Sao lưu tải được file `kotoba-backup-….json` (lưu vào Tệp); Khôi phục từ file vừa tải thay đúng dữ liệu; Nhắc học → tải `kotoba-nhac-hoc.ics` mở được bằng Lịch. App đã cài trên iOS xử lý tải file (blob + `<a download>`) khác Safari thường.
6. **Có bản mới**: deploy một thay đổi, mở app đang chạy, chuyển ra rồi vào lại: hiện "Có bản mới, tải lại?", bấm Tải lại thì lên bản mới; đang học thì không tự tải lại. Với người đang dùng bản giai đoạn 1: mở bản 1.5 một lần, kiểm tra thẻ, tiến độ và lịch sử còn nguyên (sao lưu trước).
7. **Lighthouse trên địa chỉ Vercel thật**: Chrome DevTools → Lighthouse → Mobile → Analyze page load; ghi điểm (mục tiêu ≥ 90 mỗi nhóm). Điểm đo trong container bên dưới là của bản giai đoạn 1, trước thiết kế lại.
8. **Bàn phím các màn còn lại**: chỉ dùng Tab/Shift+Tab/Enter/Space/Esc/mũi tên: Nhập thẻ, Kho từ (mở tập, chọn hàng, thao tác hàng loạt, menu tập, hộp thoại xóa tập), form sửa thẻ, Cài đặt, Thống kê, bảng Tra Hán tự. Kiểm: luôn thấy viền focus, không bị kẹt focus, Esc đóng hộp thoại.


### Lighthouse

Chạy được trong image Playwright với Lighthouse 12.8.2 và Chromium của image (`--headless=new`), trên bản build phục vụ bằng `vite preview` (2026-12-10, **bản giai đoạn 1**, trước thiết kế lại; chưa đo lại bản 1.5; sau khi bỏ chặn hiển thị của CSS Google Fonts và thêm mô tả trang, `robots.txt`):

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

Trong app mở từ biểu tượng, trang không cuộn mà chỉ phần nội dung cuộn, và thanh tab nằm dưới phần đó thay vì `position: fixed` (`src/features/layout/shell.ts`, thuộc tính `data-shell` trên `<html>`). Lý do: iOS 26 làm thanh cố định ở đáy trôi khi cuộn và lệch sau khi đóng bàn phím. Mở trong tab Safari thì trang vẫn cuộn như thường.

Lưu ý: app cài trên màn hình chính có kho dữ liệu riêng, không dùng chung với tab Safari. Nếu đã học trong Safari trước khi cài, hãy **Sao lưu** trong Safari rồi **Khôi phục** trong app đã cài.

**Android (Chrome)**

1. Mở địa chỉ của Kotoba bằng Chrome.
2. Bấm menu **⋮** → **Cài đặt ứng dụng** (hoặc **Thêm vào màn hình chính**), rồi **Cài đặt**.
3. Mở Kotoba từ biểu tượng mới; thông báo nhắc học bật trong **Cài đặt → Nhắc học**.

Khi có bản mới, app hiện "Có bản mới, tải lại?"; bấm **Tải lại** để cập nhật (app không tự tải lại giữa phiên học).


## Quyết định

- Thanh điều hướng: Học, Kho từ, **Tra từ**, (Trợ lý), Cài đặt. Thống kê ra khỏi thanh: mở từ dòng chuỗi ngày ở Học và từ đầu Cài đặt (thuộc tab Học). `#/lookup` mở Tra từ.
- Thẻ ôn trong ngày ra theo thứ tự trộn (Cài đặt → Thẻ học → "Trộn thứ tự thẻ ôn", bật sẵn): thứ tự theo băm của ngày và mã thẻ, nên giữ nguyên suốt ngày; thẻ nào đến hạn vẫn như cũ, từ mới vẫn theo thứ tự thêm.

Mọi quyết định không có sẵn trong yêu cầu/thiết kế, gom theo chủ đề. Phần đầu là của **thiết kế lại giai đoạn 1.5** (mới nhất, thắng khi mâu thuẫn); các phần sau là của giai đoạn 1, chỉ giữ những mục còn áp dụng (mục đã bị thay đã bỏ hoặc ghi rõ).

### Trợ lý AI: chuyển sang DeepInfra (2026-12-15)

- Chủ dự án chọn **DeepInfra** với model `Qwen/Qwen4-35B-A3B` và bỏ hẳn Groq. Biến môi trường `GROQ_API_KEY` thay bằng `DEEPINFRA_API_KEY`.
- Máy chủ gửi `max_tokens` (DeepInfra) thay cho `max_completion_tokens`, và `reasoning_effort: "none"`: Qwen4 là model suy nghĩ, để bật thì phần suy nghĩ ăn hết 1.000 token ra và câu trả lời bị cắt.
- DeepInfra trả 402 khi tài khoản hết tiền: máy chủ đổi thành 503 `not_configured` như khi khóa sai, vì người dùng không làm gì được.
- Các mục dưới đây nhắc tới Groq là lịch sử của các lát trước.

### Trợ lý AI, lát 4: tab Trợ lý làm được mọi việc (2026-12-15)

- Chủ dự án: "AI cần làm được tất cả mọi thứ mà user làm được trong app". Chủ dự án chọn: việc không hoàn tác được phải bấm **Xác nhận**; bí mật (khóa AI, token Turso) **không đi qua chat**, Trợ lý mở Cài đặt.
- Dùng tool calling của Groq (dạng OpenAI), đã thử thật: model tách đúng mặt thẻ (猫 / ねこ · con mèo), gọi add_cards rồi card_action star theo id trả về. 13 công cụ gom theo nhóm (`card_action`, `deck_action`…) để bớt token.
- Mô tả công cụ và prompt hệ thống viết bằng **tiếng Anh** (người dùng không thấy) vì tiếng Việt có dấu tốn token gấp mấy lần; Trợ lý vẫn trả lời tiếng Việt. Một lượt ~2.500 token vào.
- Thử thật bị 429 ở lượt thứ 3 (8.000 token/phút), nên vòng gọi tự chờ khi Groq báo chờ ≤ 20 giây (tối đa 2 lần); giới hạn theo ngày thì báo luôn.
- Công cụ gọi hàm của app (không bấm giao diện): kết quả giống hệt khi người dùng tự làm, kiểm thử được với DB thật. Tham số được kiểm và id phải có thật; lỗi trả về model dạng `{error}` để nó tự sửa.
- "Chấm Đã thuộc/Chưa thuộc" được làm như khi học (ghi lịch ôn, tính vào chuỗi ngày), vì người dùng làm được việc đó trong app; app hỏi xác nhận trước, như xóa. Bật thông báo cần trình duyệt xin quyền bằng một cú chạm của người dùng nên Trợ lý mở Cài đặt.
- Khôi phục từ file cần chọn file nên Trợ lý mở Cài đặt; tải sao lưu, file nhắc học, .tsv thì Trợ lý tự tải.
- Tab Trợ lý đứng giữa Thống kê và Cài đặt; chỉ hiện khi có khóa (không có màn giữ chỗ). Bỏ bảng hỏi riêng trong Thống kê: các nút ở đó chỉ mở Trợ lý với câu điền sẵn.

### Trợ lý AI, lát 3: Nhập vai (2026-12-14)

- Thử thật với Groq: khi chỉ đóng vai, model bỏ qua lỗi (khen 「コーヒーがください」 là đúng, dù ở Đặt câu nó sửa được). Prompt nay bắt model làm **giáo viên chấm câu trước** (trường `checkVi` soát trợ từ, chia từ, mức lịch sự) rồi mới đóng vai; sau đó bắt đúng lỗi ở câu mẫu và cả câu khác (「どう行きますですか」).
- **Từ đã dùng tính trên máy** (so gốc từ: 温かい → 温か, 食べる → 食べ; hoặc cách đọc bằng kana model đưa ở lượt mở đầu, nên 準備 gõ じゅんび cũng tính), không lấy từ model, vì model tính cả từ chỉ có trong lời nhân vật. Từ của thẻ là đoạn tiếng Nhật đầu tiên ở mặt trước (hoặc mặt sau nếu thẻ đảo).
- **Từ đang học phải tự nhớ, không chép**: ở lượt mở đầu model soạn cho mỗi từ một **ý cần nói** bằng tiếng Việt trong đúng tình huống (không chữ Nhật; có chữ Nhật thì app tự viết "Dùng từ có nghĩa …" từ mặt sau thẻ). Nhân vật dẫn chuyện tới từng từ chưa dùng, không tự nói từ đó, và chỉ chào kết thúc khi đã dùng hết (trừ khi sắp hết lượt). "Gợi ý" câu tiếp theo bỏ các câu chứa từ chưa dùng. **Gợi ý từ** mở dần: nghĩa → chữ kana đầu → cả từ; dùng sau khi đã xem cả từ (hoặc sau khi "cách nói" lộ từ) thì tính **dùng nhờ gợi ý**. Nhân vật lỡ chào kết thúc khi còn từ chưa dùng thì có nút **Nói tiếp để dùng nốt**.
- Groq không giữ thứ tự trường JSON nên không dựa vào thứ tự; giới hạn token ra 600 (có `checkVi`).
- Màn mở thẳng thẻ Nhập vai từ nút ở Học; mở thẻ Đặt câu khi đến từ "Đặt câu với từ vừa học". Hai thẻ cùng sống, nên chuyển qua lại không mất chữ.
- Gửi mỗi lượt 4 cặp câu gần nhất (lời mở đầu khi chưa có cặp nào); bỏ cặp cũ nhất nếu vượt 8 KiB. Mặt thẻ cắt còn 80 ký tự (5 từ đi cùng mọi lượt).

### Trợ lý AI, lát 2: Groq, khóa và Đặt câu (2026-12-14)

- Chủ dự án chọn **Groq** với model `qwen/qwen3.8-27b`. Đã thử thật: gọi thẳng từ trình duyệt được, JSON Schema `strict` chạy, một lượt sửa câu ~170 token, dưới 1 giây.
- Bật chế độ suy nghĩ (`reasoning_format`) không làm câu trả lời tốt hơn khi đã ép JSON, nên không bật. Ghi chú ngữ pháp thỉnh thoảng sai nhẹ: giới hạn của model; câu đã sửa thường đúng.
- Prompt ép `correctedJa` khi trạng thái là "nên sửa"/"chưa tự nhiên"; nếu model vẫn bỏ trống thì app chỉ hiện ghi chú (không coi là lỗi).
- Màn Luyện giao tiếp lát này chỉ có **Đặt câu** (chưa có thẻ Nhập vai, để không có phần làm dở). Lối vào là nút ở đầu Học, không thêm mục vào thanh điều hướng; tab Học vẫn sáng khi ở `#/luyen`.
- Đọc thời gian chờ từ thân lỗi 429 của Groq (`Please try again in …`, "per day") vì header Retry-After bị CORS che.

### Trợ lý AI, lát 1: Từ cần ôn (2026-12-14)

- Chủ dự án duyệt hướng B của bản thiết kế 2026-12-14 kèm tab **Trợ lý** chat, và yêu cầu làm lát 1 ngay (chưa có khóa AI). Lát 1 không gọi mạng.
- Xếp theo **số ngày** bị Chưa thuộc trước số lượt, để một buổi bấm nhầm nhiều lần không đẩy từ lên đầu.
- Ô chuỗi hiện tại thay dòng "mỗi ngày từ N thẻ" bằng "Hôm nay x/N lượt · Còn y lượt" (hoặc "Đã đạt mục tiêu hôm nay"), vì đó là điều cần biết để giữ chuỗi.
- Nút ☆ trong danh sách dùng `starredAt` của dòng đang hiện (không mở thêm truy vấn sống cho mỗi dòng); danh sách cập nhật lại qua truy vấn sống của Thống kê.

### Thiết kế lại giai đoạn 1.5: quyết định ở §7 của bản thiết kế (chủ dự án chưa duyệt từng điểm)

- Chấm **hai mức** (Chưa thuộc = Again, Đã thuộc = Good), bỏ Khó/Dễ cho giống Quizlet; FSRS vẫn tính lịch. **Thay thế** bốn mức Quên/Khó/Được/Dễ của giai đoạn 1.
- Thêm **"Lật thẻ tự do"** (`#/flashcards`): đúng nghĩa "giống Quizlet" (duyệt bộ thẻ) mà không đụng lịch ôn.
- Giữ **nhãn (tags), thống kê, nhắc giờ học, sao lưu**. Khi chuyển dữ liệu cũ, ví dụ và mẹo nhớ được đưa vào mặt sau (không mất chữ), chỉ ảnh bị bỏ khỏi giao diện (dữ liệu ảnh vẫn giữ).
- Bản thiết kế được rà soát và duyệt ngày 2026-12-10. Các quyết định về chuyển dữ liệu, giữ ảnh cũ, xử lý thẻ trùng và tách theo dấu phẩy đầu tiên vẫn áp dụng. Dữ liệu tra Hán tự được cập nhật ngày 2026-12-16.
- Kiểm thử e2e **chỉ chạy Chromium**; vuốt và bôi đen trên iOS cần thử tay (nút 漢 là đường dự phòng). Xem "Kiểm tra tay".

### Thiết kế lại giai đoạn 1.5: các quyết định khi làm (theo task)

- Bỏ Luyện tập, Tra từ, chế độ gõ đáp án và các ô chọn "Kiểu ôn", "Chiều thẻ", "Kiểu thẻ", furigana, Hán Việt, tự phát âm. Thanh điều hướng còn 4 mục (Học, Kho từ, Thống kê, Cài đặt); `#/practice` và `#/lookup` chuyển về `#/`.
- Mô hình thẻ hai mặt: `Note {front, back, tags, image?}`, một thẻ mỗi note. IndexedDB phiên bản 3 bỏ bảng `kanjiNotes`, `confusionPairs`, thêm chỉ mục `[deckId+front]` (tra trùng khi nhập), giữ `[deckId+createdAt]` (hàng đợi). Hàm thuần `migrateLegacy`/`legacyToFlash` (`src/db/legacy.ts`) dùng chung cho nâng cấp DB và khôi phục sao lưu định dạng 1. Thẻ cũ được giữ nguyên trạng thái tạm hoãn/chôn; `unlockedAt` và `kind` bỏ. Note cũ không có thẻ nào được tạo một thẻ Mới. Lượt ôn trỏ tới thẻ không còn (đã mồ côi từ trước) giữ nguyên. Dòng cài đặt được lọc bỏ các trường đã gỡ ngay khi nâng cấp; thêm `showBackFirst` ("Hiện mặt sau trước", Cài đặt → Thẻ học).
- Kiểu `ReviewLog` giữ nguyên (`mode`, `typedAnswer?` để đọc log cũ); `grade` không còn nhận `typedAnswer`. Chấm còn hai nút: "Chưa thuộc" (1, ←) = Again, "Đã thuộc" (2, →) = Good; vẫn chỉ chấm sau khi lật. Phát âm đọc mặt trước.
- "Dùng bộ mẫu N5" (trang Học trống) chỉ **thêm** thẻ chưa có trong tập "Mẫu N5", không ghi đè mặt sau đã sửa (hay đã chuyển từ dữ liệu cũ). Ở trang Nhập, nút này chỉ điền văn bản mẫu để xem trước, rồi nhập như mọi văn bản (thẻ có mặt sau khác là "Cập nhật").
- Nhập vào "Tập mới" luôn tạo tập gốc. Form thẻ không có chỗ tải ảnh mới (đặc tả §5.1), ảnh cũ được giữ khi lưu. Bỏ bộ lọc JLPT (JLPT giờ là nhãn) và liên kết "mẹo nhớ" ở huy hiệu "Hay quên". Xuất tập chỉ còn `.tsv`, gồm cả các tập con như trước. Gỡ `wanakana`, `CharGrid`, `lib/image.ts` (không còn dùng).
- **Dữ liệu Hán tự (2026-12-16).** Bảng tra và công cụ `lookup_kanji` của trợ lý ưu tiên Mazii, bổ sung chữ còn thiếu từ KANJIDIC2 và giữ thứ tự âm Hán Việt của từng nguồn. Bình luận và danh sách ví dụ chỉ hiển thị trong bảng tra. Ứng dụng lấy đường dẫn tệp theo `document.baseURI` để chạy trong thư mục con và cho phép tải lại khi gặp lỗi.
- Trang Giới thiệu: thêm mục "Dữ liệu Hán tự", sửa bảng phông chữ thành Be Vietnam Pro và Noto Sans JP (Klee One, Zen Kaku Gothic New đã bỏ ở thiết kế mới).
- **Giao diện các màn còn lại (task 9).** Kho từ có ô "Tìm tập" lọc theo tên/đường dẫn tập (khớp không dấu, hiện danh sách phẳng theo đường dẫn); "Nhập thẻ" và "Thêm thẻ" ở đầu trang (khi đang mở một tập thì nhắm vào tập đó), "Tạo tập mới" là ô viền đứt cuối danh sách. Tập không có màu dùng nền chuyển sắc của logo cho ô chữ cái đầu. Trên điện thoại, bảng từ của tập không có tập con ẩn cột Tập. Thanh thao tác hàng loạt nổi trên thanh điều hướng. Nút "Xóa" và nút đóng luôn nằm cố định cạnh nhau; "Gắn tag", "Chuyển tập", "Tạm ẩn" hiện thẳng; "Bỏ tag", "Bỏ tạm ẩn", "Học lại từ đầu" nằm trong menu "⋯" (dùng được bằng phím mũi tên, Home/End, Esc; vẫn hỏi lại bằng hộp thoại như cũ). Trên điện thoại các nút xuống dòng vừa khung 360 px, không cuộn ngang. Trang Nhập nhận cả tệp kéo thả vào ô dán. Cảnh báo ngoặc kép: khi tách theo Tab/phẩy, một thẻ trải nhiều dòng mà có số dấu `"` lẻ thì báo dòng của thẻ đó (`unclosedQuoteLine`). Khi đổi tập nhận, kết quả đọc thẻ có sẵn được gắn mã tập; chưa khớp thì coi như đang tải (không hiện trạng thái, nút Nhập tắt). Ô "Chuỗi hiện tại" ở Thống kê dùng nền màu chính (cặp chữ/nền đã có test) thay vì nền chuyển sắc, vì chữ trắng trên đầu sáng của dải chuyển sắc chưa đạt 4.5:1. Cài đặt: các mục bật/tắt là công tắc (`role="switch"`), giao diện chọn bằng nút phân đoạn, Nhập thẻ và Giới thiệu là hai dòng liên kết, "Thẻ hay quên" gộp vào "Thẻ học". Màn Học kéo trang xuống sát thanh điều hướng để thẻ cao hơn khi có banner.
- **Task 10 (dọn cuối).** Tiêu đề form là "Thêm thẻ" / "Sửa thẻ" (khớp nút "Thêm thẻ"). Trên điện thoại, tiêu đề cột "Tập" của bảng thẻ cũng ẩn khi tập không có tập con (trước đó chỉ ẩn ô dữ liệu). PNG icon và ảnh khởi động nén bằng pngquant + oxipng một lần (xem `scripts/build-icons.mjs`), nên pwa-512 từ ~111 KB còn ~7 KB, maskable ~87 KB còn ~12 KB, ảnh khởi động ~45 KB còn ~5-14 KB; chạy lại `build-icons.mjs` thì phải nén lại. `e2e/journey.spec.ts` là bài e2e cả hành trình (app trống → bộ mẫu N5 → học → màn xong → Lật thẻ tự do → nhập 猫/犬 → nhập lại ra "Trùng"); các bài còn lại giữ nguyên chiều sâu từng phần.
- **Gắn sao kiểu Quizlet, "Chỉ học từ gắn sao" theo từng tập.** Sao là trường `starredAt` của thẻ (thời điểm gắn), có chỉ mục để hàng đợi tìm thẻ gắn sao mà không đọc mọi thẻ (kho phiên bản 4); chế độ là trường `starredOnlyUntil` của tập (đầu ngày học sau ngày cuối). Đọc "chỉ học từ gắn sao" theo đúng chữ: trong chế độ, hàng đợi bỏ qua thẻ không gắn sao của tập đó (cả tập con), và (theo yêu cầu sau đó) mọi thẻ gắn sao hiện mỗi ngày một lượt: thẻ ôn chưa đến hạn vẫn vào hàng đợi nếu hôm nay chưa ôn (`fsrs.last_review` trước đầu ngày học), thẻ mới không tính giới hạn từ mới, thẻ gắn sao không tính giới hạn ôn. Ôn sớm vẫn chấm qua FSRS như thường (FSRS tính theo số ngày thực đã qua), nên lịch ôn của từ gắn sao bị kéo theo. Từ mới gắn sao học trong chế độ vẫn tính vào số từ mới đã học hôm nay, nên có thể làm hết chỗ từ mới của các tập khác. Số "đến hạn" ở Kho từ (tính cả từ mới gắn sao) và số trên tab Học tính theo cùng quy tắc. Không bật được khi tập chưa có sao (tập sẽ trống). Gắn sao không đổi `updatedAt` của thẻ (không phải sửa nội dung).
- **Đồng bộ bằng Turso, không dùng SDK.** App gọi thẳng HTTP API của Turso (`POST /v2/pipeline`) bằng `fetch` (+3 KB gzip); SDK đồng bộ trình duyệt của Turso (`@tursodatabase/sync-browser`) còn là bản thử nghiệm. Dexie vẫn là nơi lưu chính; mỗi thay đổi ở `decks`/`notes`/`cards`/`reviewLogs` được ghi lại (qua hook của Dexie, sau khi giao dịch xong) trong một kho nhỏ riêng `kotoba-sync`, nên kho chính, phiên bản kho (vẫn 3) và file sao lưu không đổi. Mỗi lần đồng bộ: đẩy các thay đổi chưa gửi, rồi kéo những gì máy chủ nhận sau con trỏ của máy này (cột `seq` tăng dần), giữ bản mới hơn (last write wins, theo giờ thay đổi). Xóa để lại dấu "đã xóa" trên máy chủ. Bản kéo về được kiểm tra đúng cấu trúc như khi khôi phục sao lưu; dòng hỏng bị bỏ qua. Khi kết nối, mỗi bản ghi trên máy được tính giờ theo chính nó (giờ sửa thẻ, lần ôn cuối của thẻ, giờ ôn, giờ tạo tập) để bản mới hơn thắng khi trộn. CSP `connect-src` thêm `https://*.turso.io`. Kiểm thử dùng SQLite thật của Node (`node:sqlite`) giả làm máy chủ Turso, nên câu SQL được chạy thật.
- **Trang Sửa thẻ kiểu Quizlet (`#/decks/:id/edit`).** Mở từ nút "Sửa thẻ" ở đầu tập, hoặc "Thêm thẻ" khi đang mở một tập (khi đó con trỏ nằm sẵn ở dòng trống cuối). Mọi thẻ của tập (không gồm tập con) là các dòng đánh số theo thứ tự thêm, sửa thẳng hai mặt; một dòng tự lưu khi con trỏ rời khỏi nó, đầu trang hiện "Đã lưu". Dòng cuối luôn trống để gõ thẻ mới: Enter ở mặt trước sang mặt sau, Enter ở mặt sau lưu rồi quay về dòng trống (khi đang gõ bộ gõ tiếng Nhật thì Enter vẫn để chọn chữ), Shift+Enter xuống dòng trong ô. Thẻ thiếu một mặt không được lưu và có báo ngay dưới dòng. Nút thùng rác xóa thẻ (có "Hoàn tác"). Khi chưa thấy dòng trống cuối, góc dưới bên phải có nút nổi "↓ Thêm thẻ": trang trôi mượt xuống dòng trống (tức thì nếu máy bật giảm chuyển động) và đặt sẵn con trỏ ở mặt trước; tới gần cuối thì nút tự ẩn. Sửa nội dung giữ nguyên tiến độ học. Chỉ những dòng gần màn hình được vẽ (TanStack Virtual theo cuộn trang; dòng đang có con trỏ luôn được giữ), nên với tập 1.649 thẻ: mở trang ~0,9 s, lưu một thẻ ~80 ms, thêm một thẻ ~120 ms (Chromium, e2e). "Thêm thẻ" khi chưa chọn tập vẫn mở form một thẻ như cũ.
- Nhấn cùng một nút chấm hai lần trong 350 ms bị coi là bấm đúp và bỏ qua (chống chấm đôi); thẻ mới chấm "Đã thuộc" lần đầu vẫn hiện lại một lần theo bước học của FSRS, nên cần hai lần "Đã thuộc" để thẻ mới thoát khỏi hàng đợi trong ngày.

### Từ thiết kế giai đoạn 1 (TK) và brief (còn áp dụng)

- Giới hạn "từ mới mỗi ngày" đếm theo **từ** (note), không theo thẻ, đúng chữ "Từ mới mỗi ngày" của §5; thẻ New còn lại của một từ đã giới thiệu đi vào nhóm ôn và tính vào giới hạn lượt ôn (TK §7.3).
- Tham số FSRS giữ **mặc định** của ts-fsrs (chỉ chỉnh `desiredRetention`, bước học, khoảng ôn tối đa trong Cài đặt) vì chưa có bộ tối ưu tham số chạy được trong trình duyệt; log ôn giữ `fsrsLog` đầy đủ để tối ưu sau (TK §7.2).
- **Ngăn hoàn tác mất khi tải lại trang**: chỉ nằm trong bộ nhớ, cách đơn giản nhất (TK §7.5).
- Cảnh báo dồn thẻ chỉ hiện khi ngày nhiều nhất trong 7 ngày tới > 1,5 × trung bình **và** ≥ 20 thẻ, để không báo với kho nhỏ (TK §7.6).
- Khôi phục sao lưu là **thay thế toàn bộ**, không trộn (TK §10).

### Môi trường, công cụ, cấu trúc mã

- tsconfig tách thành `tsconfig.json` (gốc tham chiếu), `tsconfig.app.json`, `tsconfig.node.json` theo mẫu Vite.
- Giữ vite 8 vì vite-plugin-pwa 2.0 cài sạch với nó (không cần ghim vite 7).
- `bin/n` chỉ mở cổng (`-p ${PORT:-5173}:5173`) khi lệnh có `dev` hoặc `preview`, để các lệnh `bin/n npm test` chạy song song không tranh cổng.
- `@playwright/test` ghim đúng `1.65.2` (không dấu mũ) để khớp thẻ ảnh của `bin/e2e`; `@types/node` ở `^22` khớp runtime node:22.
- Thêm phụ thuộc `dexie-react-hooks` (Apache-2.0, cùng tác giả Dexie) để màn hình tự cập nhật khi dữ liệu đổi (`useLiveQuery`, `src/hooks/useLiveQuery.ts`).
- `useHasVoice` nằm ở `src/hooks/useHasVoice.ts` (không ở `src/lib/speech.ts` như kế hoạch ghi) vì `src/lib/**` không được import React; `speech.ts` có thêm `subscribeVoices` để hook dùng.
- Kiểu dáng form dùng chung (`.field`, `.input`, `.choice`, `.form-error`, `.file-pick`, `.status`) nằm ở `src/styles/forms.css`; định dạng ngày/số ở `src/lib/format.ts`, `downloadText` ở `src/lib/download.ts`, tên trạng thái từ (`STATUS_LABELS`) ở `src/lib/stats.ts`, để các màn hình không import chéo thư mục của nhau.
- `npm run size`: gzip (mức 9) các file `<script type="module">` và `<link rel="modulepreload">` mà `dist/index.html` tải; thoát mã 1 khi tổng ≥ 1 MiB. Phần tính nằm ở `scripts/sizeLib.mjs` để Vitest kiểm thử.

### Lịch ôn, hàng đợi, màn Học hôm nay (phần còn áp dụng; loại thẻ, chiều thẻ, mẹo nhớ đã bỏ ở 1.5)

- Chấm điểm: log ghi `newNote = true` khi thẻ của note còn ở trạng thái New ngay trước lượt chấm. "Học lại từ đầu" (`resetProgress`) đặt thẻ về New (giữ log, nên từ đó lại tính là từ mới), xóa `buriedUntil` và giữ cờ tạm ẩn. Bộ đếm trong ngày lấy log `srs` có `reviewedAt` trong `[dayStart, nextDayStart)`.
- Tự tạm ẩn thẻ hay quên (`leechAutoSuspend`): chỉ khi lượt chấm làm tăng `lapses` và `lapses` mới ≥ 8 (theo §5 "khi đến 8 lần"), nên thẻ người học đã bỏ tạm ẩn không bị ẩn lại ở các lượt sau.
- Ngăn hoàn tác chỉ nằm trong bộ nhớ và thuộc một DB: chấm trên DB khác thì xóa ngăn cũ; `undo(d)` trả `false` nếu bản ghi trên cùng không thuộc `d`. Hoàn tác lượt chấm của thẻ đã bị xóa không tạo lại thẻ. Khôi phục sao lưu cần gọi `clearUndo()`.
- Truy vấn sống (`useLiveQuery`): Dexie chỉ theo dõi các lần đọc nằm trong "vùng" của truy vấn, và một `await` gốc (của hàm async như `getSettings`, có khi cả của promise Dexie, tùy trình chạy) có thể làm mất vùng đó, khiến màn hình không tự cập nhật (huy hiệu "Học hôm nay" đứng yên sau khi đổi cài đặt trong Chromium). Vì vậy truy vấn sống bắt đầu mọi lần đọc trước `await` đầu tiên (`Promise.all([getSettings(d), …])`), hoặc nối bằng `.then` của promise Dexie; `loadQueue` nhận `settings` truyền vào để khỏi tự `await getSettings`.
- Mỗi lần thẻ hiện ra có một "lượt" riêng; bấm chấm hay hoàn tác là lượt đó hết hiệu lực ngay, nên lần bấm thứ hai (nút hay phím) trước khi thẻ kế tiếp kịp hiện bị bỏ qua, không chấm thẻ cũ hai lần. Chấm lỗi thì vẫn tải lại thẻ để chấm lại được.
- `durationMs` của lượt chấm = thời gian từ lúc thẻ hiện tới lúc chấm, tối đa 60 giây. Chấm xong thì thẻ kế tiếp hiện ngay từ hàng đợi trong bộ nhớ; lượt ghi chạy nền theo thứ tự, rồi phiên dựng lại hàng đợi một lần (`loadQueue`) mà không thay thẻ đang hiện; hoàn tác và lúc hết hàng đợi đã biết thì chờ dựng lại (xem "Bản sửa sau rà soát cuối"). Nhờ vậy mốc 4:00 sáng và thẻ đang học đến hạn vẫn được tính mà không cần tải lại trang (và mỗi phút khi đang ở màn hình hoàn thành).
- Dải nhắc học: hiện khi đã qua `reminderTime` của ngày học hiện tại (`reminderAt`: giờ nhắc tính trong ngày học bắt đầu lúc `dayStartsAt`, nên 01:00 sáng vẫn thuộc ngày học hôm trước và giờ nhắc trước `dayStartsAt` là đêm cuối ngày học; thông báo khi mở app dùng cùng luật; dải kiểm tra lại mỗi phút), còn thẻ và chưa đóng trong ngày học này; đóng thì lưu `meta['reminderDismissed'] = dayKey` của ngày học. Dải nhắc sao lưu không đóng được, có nút "Sao lưu" mở Cài đặt. Bấm "Dùng bộ mẫu N5" không hiện toast (thẻ đầu hiện ra là đủ; toast sẽ che bốn nút chấm).

### Nhập thẻ (phần còn áp dụng)

- Nhập: các từ mới của một lần nhập có `createdAt` lần lượt `now`, `now + 1`, `now + 2`… theo thứ tự trong file (cả bộ mẫu N5), nên từ mới ra để học đúng thứ tự file (hàng đợi xếp từ mới theo `createdAt`).
- Sau lần ghi thành công đầu tiên trong trang Nhập (nhập, bộ mẫu N5 hoặc khôi phục) gọi `navigator.storage.persist()` một lần. "Học ngay" đặt `selectedDeckIds` thành các tập vừa ghi rồi mở `#/`; "Xem trong Kho từ" mở tập đầu tiên (tập người dùng chọn đứng đầu).

### Tập thẻ và Kho từ

- Quản lý tập (`db/decks.ts`): tên tập được cắt khoảng trắng, không được rỗng hay chứa `›`; tập cha phải tồn tại. Đặt cha là chính nó hoặc tập con cháu bị chặn. Gộp tập vào chính nó bị chặn; gộp chuyển note và tập con trực tiếp sang đích, giữ thẻ và log. Gộp vào một tập con cháu của chính nó: tập đích lên thế chỗ tập nguồn (nhận tập cha của nguồn, hoặc thành tập gốc), rồi nhận note và các tập con khác của nguồn. Xóa tập áp cho cả cây con, **kể cả tập con đã lưu trữ**; "Chuyển các từ sang tập…" không nhận đích nằm trong cây đang xóa. Log ôn giữ nguyên `deckId` cũ (log là lịch sử), nên giới hạn từ mới riêng của tập đích trong hôm nay không tính các từ đã học hôm nay ở tập bị xóa/gộp; giới hạn chung vẫn tính. Xóa hoặc gộp tập thì bỏ id tập đó khỏi `selectedDeckIds` trong cùng giao dịch (danh sách thành rỗng nghĩa là "Tất cả").
- Lưu trữ tập: tập nằm dưới một tập đã lưu trữ cũng coi như lưu trữ (chọn học riêng tập đó không ra thẻ).
- Số liệu ở Kho từ (`listDecksWithCounts`): trả mọi tập (cả tập lưu trữ); "số thẻ" và "số đến hạn" của một tập tính **cả cây con mà "Học" sẽ học**, tức bỏ tập con lưu trữ (và mọi thứ dưới nó); riêng tập đã lưu trữ (hoặc nằm dưới tập lưu trữ) thì tính cả cây con của chính nó. "Đến hạn" đếm thẻ đang ôn hoặc đang học (không tính thẻ Mới), không tạm ẩn, không bị hoãn (`buriedUntil` còn hiệu lực) và có `due` trước mốc đầu ngày học kế tiếp; không áp giới hạn lượt ôn mỗi ngày.
- Kho từ — số liệu tập trong truy vấn sống: `listDecksWithCounts` mở transaction rồi `await getSettings` nên ném `PrematureCommitError` trong `useLiveQuery`; phần tính được tách thành hàm thuần `countDecks` (dùng chung, cùng luật), màn hình đọc settings/decks/notes/cards song song trước `await` rồi gọi `countDecks`. Bảng từ đọc note bằng một `where('deckId').equals(id)` cho mỗi tập thay vì `anyOf` (con trỏ, chậm hơn hàng trăm lần với 10.000 dòng).
- Thao tác hàng loạt: "Xóa" và "Học lại từ đầu" hỏi lại bằng hộp thoại; hộp thoại đóng trước rồi mới ghi và hiện toast (vùng toast bị `inert` khi hộp thoại mở). Xóa hiện toast "Đã xóa N từ" kèm "Hoàn tác" (`restoreSnapshot`, 8 giây). "Bỏ tag" chọn trong các tag mà các từ đã chọn đang có. "Chuyển tập" không liệt kê tập đang xem.
- Xóa tập: hộp thoại không chọn sẵn cách nào; "Xác nhận" chỉ bấm được khi đã chọn "Xóa luôn các từ", hoặc đã chọn "Chuyển các từ sang tập…" và chọn tập nhận (danh sách không có tập đang xóa và cây con của nó, kể cả tập con lưu trữ).

### Sao lưu, cài đặt, nhắc học, thống kê

- Sao lưu/khôi phục: `validateBackup` kiểm tra đầy đủ **trước** khi đụng DB (chấp nhận đối tượng hoặc chuỗi JSON; `schemaVersion` cũ hơn được nhận, mới hơn bị từ chối; mỗi bảng phải là mảng, mỗi dòng phải có khóa). File định dạng 2 được kiểm hình dạng từng dòng: note có `front`/`back` là chuỗi, `tags` là mảng; thẻ có `fsrs` với các trường số và `state` trong 0..3; log có `fsrsLog` hợp lệ; lỗi báo "File sao lưu thiếu dữ liệu: bảng (mục N)". File định dạng 1 (giai đoạn 1) được kiểm bằng luật cũ rồi chuyển sang thẻ hai mặt bằng `legacyToFlash`. `restoreBackup` kiểm lại, rồi xóa và ghi trong một transaction `rw` trên mọi bảng (lỗi giữa chừng thì hoàn lại, dữ liệu cũ còn nguyên) rồi xóa ngăn xếp hoàn tác; `wipeAll` cũng xóa ngăn xếp hoàn tác. Bản sao lưu gồm cả bảng `meta` (cài đặt, `extraNew:*`, `lastBackupAt`); `lastBackupAt` ghi sau khi chụp nên file chứa dấu thời gian của lần sao lưu **trước** đó (hoặc không có). Khi khôi phục, `lastBackupAt` được đặt thành max(giá trị trong file, `exportedAt` của file), nên dải nhắc sao lưu không hiện ngay sau khi khôi phục; `exportedAt` phải là số hữu hạn.
- Cài đặt tự lưu: ô chọn, nút chọn và danh sách lưu ngay; ô gõ và thanh trượt lưu sau 400 ms ngừng gõ (hoặc khi rời ô, rời trang). Giá trị sai hiện lỗi tiếng Việt và không lưu: bước học là các token `^\d+[mhd]$` lớn hơn 0, cách nhau bằng dấu cách (cần ít nhất một bước, "Bước học không hợp lệ"); từ mới/ngày 0–200, lượt ôn tối đa 0–9999, khoảng ôn tối đa 1–36500 ngày, mục tiêu tối thiểu 1–1000 thẻ (0 sẽ làm hỏng chuỗi ngày); giờ sang ngày mới chọn 0:00–23:00; tốc độ giọng 0,5–1,5. Khôi phục/xóa dữ liệu làm các ô đang hiện nhảy theo giá trị mới.
- Nhắc học: file `kotoba-nhac-hoc.ics`, `UID` tạo một lần (`meta.reminderUid`, trong transaction để hai lần bấm liền nhau vẫn cùng một UID; xóa toàn bộ dữ liệu thì tạo UID mới), sự kiện bắt đầu hôm nay nếu chưa tới giờ nhắc, không thì ngày mai (dựng bằng ngày giờ địa phương, `reminderStartDate`). "Cho phép thông báo" lưu `notificationsEnabled = (quyền == 'granted')`; trang ghi rõ trình duyệt chỉ báo khi app đang mở, file .ics mới là cách nhắc chắc chắn.
- Vùng nguy hiểm: nút "Xóa" chỉ bật khi ô gõ, sau khi chuẩn hóa NFC, đúng bằng `XÓA` (không bỏ khoảng trắng, không đổi hoa thường); xong hiện toast "Đã xóa toàn bộ dữ liệu". Khi đang đăng nhập, xóa và khôi phục được đồng bộ như mọi thay đổi khác (máy chủ và mọi máy cùng tài khoản cũng bị xóa/thay), và lời nhắc nói rõ điều đó.
- "Lượt ôn tối đa mỗi ngày" chỉ đếm lượt chấm thẻ đang ở trạng thái Ôn (Review), như Anki: các bước học của từ mới và bước học lại của từ vừa quên không dùng hết giới hạn này.
- Trạng thái thẻ có khoảng ôn từ 21 ngày tên là **Nhớ lâu** (không phải "Đã thuộc", vì "Đã thuộc" là nút chấm).
- Chấm một thẻ kèm số lần ôn (`reps`) của thẻ lúc hiện: thẻ đã được chấm ở tab khác thì lượt chấm thứ hai bị bỏ, không ghi đôi.
- Thống kê: chuỗi ngày đếm log `srs` mỗi ngày học (theo `dayStartsAt`); tỉ lệ nhớ chỉ tính log `srs` có trạng thái trước khi chấm là Review, trong 30 ngày trượt (đến `now`); dự báo bỏ thẻ tạm ẩn và thẻ chưa ở trạng thái Review; trạng thái thẻ: thẻ tạm ẩn là "Tạm ẩn", thẻ chưa có là "Mới"; "số từ mới theo tuần" chia theo cửa sổ trượt 7×24 giờ lùi từ `now`; lịch nhiệt gồm mọi log (kể cả log luyện tập cũ từ giai đoạn 1), đủ 365 ngày kể cả ngày 0.
- Thống kê: một lần đọc `loadStats` trong truy vấn sống (mọi lần đọc bắt đầu trước `await`), số liệu dẫn xuất ghi nhớ bằng `useMemo`. Ô số: chuỗi hiện tại/dài nhất, tỉ lệ nhớ 30 ngày so với mục tiêu ("—" khi chưa có lượt ôn Review), thời gian học hôm nay, tổng số từ, số từ đã thuộc (đúng sáu ô của TK §9/§6.5; không có ô "cần ôn hôm nay", vì số đó đã ở huy hiệu "Học hôm nay" với đúng phạm vi tập và giới hạn). Kho trống (không có thẻ và không có lượt ôn trong năm) hiện trạng thái trống với "Học hôm nay" và "Nhập thẻ". Lịch nhiệt: cột là tuần (thứ Hai trên cùng), 5 mức theo phần tư của ngày nhiều nhất; trên điện thoại cuộn ngang trong khung riêng và mở ở các tuần gần nhất. Màu biểu đồ là token `--chart-bar`, `--heat-0…4` (theme tối đảo độ sáng: ít = tối, nhiều = sáng). "20 từ hay quên nhất" xếp theo `lapses` của thẻ, bấm mở form sửa.
- `.ics`: giờ thả nổi, CRLF, gấp dòng 75 octet UTF-8 (không cắt giữa ký tự), thoát `\`, `;`, `,` và xuống dòng trong giá trị TEXT.

### Giao diện chung, provider §10

- Giao diện: `theme: 'auto'` không đặt `data-theme` trên `<html>` (CSS tự theo `prefers-color-scheme`); `light`/`dark` đặt `data-theme` tương ứng. Bảng màu tối viết hai lần trong `tokens.css` (cho chọn tay và cho hệ thống), có test giữ hai khối giống nhau. Mọi màu chữ đạt tương phản WCAG AA trên nền của nó; màu nhấn đỏ son dùng `#f0705b` cho chữ ở nền tối (đỏ son gốc chỉ đạt 3,6:1 trên `#0f131c`).
- Hộp thoại không đóng khi bấm ra nền (tránh mất dữ liệu đang gõ); đóng bằng Esc, nút × hoặc nút trong hộp thoại. Khi hộp thoại mở, phần còn lại của trang được đặt `inert` (kể cả vùng toast), Esc/Tab được bắt ở cấp `document` nên vẫn chạy khi focus rơi ra ngoài. Toast có thêm nút × để đóng sớm; nhiều toast thì xếp chồng.
- Phông Google Fonts nạp bằng `<link>` (`display=swap`), không chặn hiển thị: `index.html` có `<link rel="preload" as="style">` và một stylesheet `media="print"` có `data-webfonts`, `src/styles/fonts.ts` (`enableWebFonts`, gọi trong `main.tsx`) đổi sang `media="all"` (CSP cấm `onload` nội tuyến; Task 18, để Lighthouse di động ≥ 90); mỗi phông có danh sách phông hệ thống dự phòng nên app vẫn dùng được khi offline mà chưa có phông. `index.html` có `viewport-fit=cover` để `env(safe-area-inset-bottom)` có giá trị trên iPhone.
- Provider §10: có bản cục bộ cho mỗi interface (kể cả `emptyHandwritingProvider`, trả danh sách rỗng) vì §10 đòi vậy. Từ giai đoạn 1.5 không màn hình nào dùng các provider này (xem mục "Thêm provider AI sau này").

### PWA, iOS, hosting

- PWA: đăng ký service worker qua `virtual:pwa-register` trong `src/pwa/registerSW.ts` với `injectRegister: false`, nên `index.html` sau build không có script inline (CSP `script-src 'self'`). Toast "Có bản mới, tải lại?" không tự tắt; lần cài đầu hiện toast 4 giây "Đã sẵn sàng dùng ngoại tuyến". Precache theo `globPatterns`; `includeManifestIcons: false` vì icon đã nằm trong `globPatterns`.
- Google Fonts: CSS dùng `StaleWhileRevalidate` (theo brief Task 17; TK §11 ghi `CacheFirst` cho cả hai), file font dùng `CacheFirst` 1 năm, tối đa 30 file, nhận cả phản hồi opaque.
- Icon: chữ 言 trắng trên ô vuông bo góc nền chuyển sắc chàm → tím, như logo trên thanh điều hướng (`public/icons/icon.svg`, vẽ tay, chữ 言 là các nét vẽ nên không cần phông). PNG (192, 512, maskable 512 với chữ thu vào 80% giữa, apple-touch 180 không trong suốt) và 12 ảnh khởi động iOS tạo bằng `scripts/build-icons.mjs` (Chromium của Playwright, chạy trong image Playwright, lệnh ở đầu tệp); chạy lại sau khi sửa `icon.svg`. Bỏ `pwa-64x64.png` và `favicon.ico`, favicon dùng `icon.svg`.
- Thông báo cục bộ: kiểm tra khi app mở và mỗi lần quay lại app (`visibilitychange` → `visible`). Quyền đọc từ `Notification.permission` lúc gọi (cài đặt có thể còn bật sau khi người dùng chặn quyền). Số thẻ đếm như huy hiệu Học (tập đã chọn). "Đã báo hôm nay" tính theo ngày học (`dayStartsAt`), ghi `meta.lastNotifiedDay` sau khi báo thành công. Chờ service worker tối đa 10 giây; lỗi chỉ ghi `console.warn`; hai lần gọi chồng nhau dùng chung một lần chạy.
- Service worker: mỗi lần app quay lại màn hình (`visibilitychange` → `visible`) gọi `registration.update()` để app đã cài vẫn thấy bản mới (lỗi khi offline bỏ qua); toast "Có bản mới, tải lại?" chỉ hiện một cái dù được báo nhiều lần. `notifyIfDue` dừng sớm (trước khi đếm thẻ) khi đã báo hôm nay hoặc chưa tới giờ nhắc. Test dùng `src/test/pwa-register-stub.ts` thay cho module ảo `virtual:pwa-register` (alias trong `vitest.config.ts`).
- Hosting: `vercel.json` (framework `vite`, build `npm run build`, output `dist`) mang đúng các luật của `public/_headers` (giữ lại cho Cloudflare Pages/Netlify); `src/pwa/hosting.test.ts` bắt hai file khớp nhau và đúng CSP của TK §11. Không cần rewrites vì dùng HashRouter. `manifest.webmanifest` và `workbox-*.js` để cache mặc định của host (đã kiểm tra lại mỗi lần; file workbox có hash).
- iOS: thanh trạng thái `black-translucent`; `.app` đệm `env(safe-area-inset-top)` và `.app::before` tô dải cao bằng vùng an toàn trên bằng màu thanh điều hướng (chàm), nên chữ trắng của thanh trạng thái luôn đọc được ở cả hai chế độ sáng/tối. Thanh điều hướng, nội dung, toast và hộp thoại đệm thêm vùng an toàn trái/phải (tai thỏ khi xoay ngang). Có cả `apple-mobile-web-app-capable` và `mobile-web-app-capable`.
- Màn hình khởi động iOS: 12 ảnh dọc cho các cỡ iPhone (SE 2/3 đến 16/17 Pro Max), nền `#f4f5fb` (màu nền trang), biểu tượng ở giữa rộng 25%, PNG (~5-14 KB mỗi ảnh sau khi nén), tạo bằng `scripts/build-icons.mjs` từ `public/icons/icon.svg`. Không có ảnh tối hay ngang (iPhone mở app ở chiều dọc). Không precache (`globIgnores: ['splash/**']`): iOS tự tải ảnh lúc cài. `dict/**` cũng bỏ khỏi precache để dành cho từ điển giai đoạn 2. `src/pwa/ios.test.ts` kiểm tra mỗi thẻ `apple-touch-startup-image` trỏ tới file có đúng kích thước theo `media` và không có kênh trong suốt.
- Gợi ý cài trên iOS (trang Học): chỉ hiện trên iPhone/iPad (kể cả iPadOS báo là Mac nhưng có cảm ứng) khi chưa chạy dạng app đã cài; đóng là ẩn hẳn (`meta.iosInstallHintDismissed`). Trong Chrome/Firefox/Edge trên iOS và trình duyệt trong app (Zalo, Facebook, Instagram, LINE, Google) hiện biến thể "mở trang này bằng Safari, …", vì Safari là cách thêm vào Màn hình chính chắc chắn trên mọi bản iOS.

### Task 18: kiểm thử đầu-cuối, CI, README (giai đoạn 1)

- Hosting chính là **Vercel**, chủ dự án tự gắn repo từ GitHub (thay Cloudflare Pages của §12/TK §11 theo yêu cầu chủ dự án 2026-12-09). CI (`.github/workflows/ci.yml`) chạy trên mọi push/PR: `npm ci`, lint, typecheck, `npm test`, build, `npm run size`, Playwright Chromium; **không có bước deploy**. `public/_headers` giữ cho Cloudflare Pages/Netlify; GitHub Pages là dự phòng còn lại.
- Playwright chỉ chạy Chromium, `webServer` là `npx vite preview --port 4173 --strictPort` trên `dist/` đã build (`bin/e2e` và CI build trước). Vitest bỏ qua `e2e/**`; `e2e/` có `tsconfig.e2e.json` riêng (cần lib DOM cho `page.evaluate`).
- E2E để service worker chạy như người dùng thật (không chặn), nên toast 4 giây "Đã sẵn sàng dùng ngoại tuyến" có thể hiện giữa chừng: các bước bàn phím không bị ảnh hưởng, còn cú bấm của Playwright tự chờ đến khi toast không che nút. Bài 360 px dùng user agent iPhone để đo cả dải gợi ý cài iOS.
- E2E học (`study.spec.ts`) kiểm huy hiệu số thẻ trên thanh điều hướng và tiêu đề tab `(N) Kotoba` giảm ngay sau mỗi lượt chấm, không tải lại (lỗi truy vấn sống chỉ xảy ra trong Chromium, fake-indexeddb không bắt được).

### Bản sửa sau rà soát cuối giai đoạn 1 (2026-12-10)

- **Độ trễ chấm điểm (§9 "dưới 50 ms", kho 10.000 từ).** **Đo lại trên giao diện 1.5 (2026-12-11, máy để bàn, Chromium headless, 10.000 thẻ + 15 thẻ mẫu + 20.000 lượt ôn cũ, 8 lượt): chấm điểm tới thẻ kế tiếp trung vị 6 ms (tối đa 8 ms), lật thẻ ngay sau khi chấm trung vị 2 ms, không có long task; đạt mục tiêu dưới 50 ms của §9.** Các số phase 1 bên dưới giữ làm lịch sử. Đo bằng `perf/grade-latency.spec.ts` (Playwright Chromium headless trên `dist/`, máy để bàn): bộ mẫu N5 + 10.000 thẻ nhập bằng tệp `perf.tsv` ở trang Nhập + 20.000 lượt ôn cũ; thời gian từ lúc nhấn phím chấm tới khi thẻ kế tiếp có trong DOM, 8 lượt.
  - Trước (0261b0c): trung vị **1.823 ms** (tối đa 1.882); không có lượt ôn cũ: 1.332 ms. Luồng chính bị chặn 66 ms mỗi lượt chấm (long task).
  - Sau: trung vị **4 ms** (tối đa 5); không có lượt ôn cũ: 2 ms. Lật thẻ ngay sau khi chấm (trong lúc ghi và dựng lại hàng đợi chạy nền): trung vị 5 ms, tối đa 12 ms. Không còn long task nào.
  - Cách làm: (1) thẻ kế tiếp hiện ngay từ hàng đợi trong bộ nhớ (bỏ các thẻ cùng từ mà `grade` sẽ hoãn), số đếm tính lại từ hàng đợi đó; lượt ghi chạy nền theo thứ tự rồi dựng lại hàng đợi **một lần**, giữ nguyên thẻ đang hiện (cả trạng thái đã lật) nếu nó vẫn còn trong hàng đợi. Cơ chế "lượt" chống chấm hai lần và hoàn tác hai lần giữ nguyên, có test. Ghi lỗi thì báo và hiện lại hàng đợi theo DB. (2) `loadQueue` không đọc note nữa: tập và ngày tạo của mọi note lấy từ chỉ mục `[deckId+createdAt]`, chỉ lấy đủ note của 20 thẻ đầu hàng đợi (`bulkGet`), nên ảnh và nội dung thẻ không bị đọc mỗi lượt chấm. (3) Khi màn Học mở, huy hiệu lấy số của phiên học, truy vấn đếm riêng không chạy. (4) Chuỗi ngày học đọc lịch sử trước hôm nay một lần (truy vấn sống chỉ theo dõi khoảng `reviewedAt < đầu ngày`, nên lượt chấm hôm nay không làm nó chạy lại) và chỉ đếm lại số lượt hôm nay.
  - Còn lại: lần dựng lại chạy nền vẫn đọc mọi thẻ (khoảng 0,5 s cho 20.000 thẻ trên máy để bàn, chậm hơn nhiều trên điện thoại); nó không chặn tương tác trong phép đo nhưng tốn pin. Chấm thẻ cuối của hàng đợi đã biết (hoặc nhanh hơn 20 thẻ trước khi lần dựng lại kịp xong), hoàn tác và đổi tập vẫn chờ dựng lại xong. Chưa đo trên điện thoại thật.
  - Kiểm thử thời gian: **không đưa vào CI** (đồng hồ trên máy CI dùng chung dao động). Script đo nằm ngoài `e2e/` (`playwright.perf.config.ts`, thư mục `perf/`, Vitest cũng bỏ qua) và chỉ báo lỗi khi trung vị vượt 150 ms (đổi bằng `PERF_CEILING_MS`; số từ và số lượt ôn đổi bằng `PERF_WORDS`, `PERF_LOGS`). CI giữ các test đơn vị về hành vi: thẻ kế tiếp hiện trước khi lượt chấm được ghi, không hiện thẻ cùng từ vừa chấm, lần dựng lại giữ thẻ đang lật, lịch sử chuỗi ngày không chạy lại khi thêm lượt ôn hôm nay.
- **Không để một lỗi khóa app.** Đếm thẻ cho huy hiệu lỗi thì giữ số cũ. Màn lỗi gốc có "Mở Cài đặt", tải file sao lưu, khôi phục từ file và xóa toàn bộ (gõ XÓA), không cần router. Kiểm tra file sao lưu mô tả ở mục Sao lưu; dòng cài đặt được lọc từng trường khi khôi phục và mỗi lần đọc (`withDefaults`); bộ đếm "+N từ mới" không phải số thì bỏ.
- **Toast.** Dừng đếm giờ khi rê chuột lên hoặc focus ở trong toast, đếm tiếp phần còn lại (ít nhất 3 giây). Toast có nút hành động sống 15 giây. Sau khi xóa hàng loạt, focus chuyển tới nút "Hoàn tác".
- **Giờ nhắc** so trong ngày học (xem dòng "Dải nhắc học" ở trên), cho cả dải nhắc và thông báo.
- Bỏ `bin/vercel` (không dùng; chủ dự án deploy từ GitHub). Danh sách bảng của sao lưu có test đối chiếu với các bảng của DB.
