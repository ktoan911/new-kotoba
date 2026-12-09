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

## Tiêu chí hoàn thành
