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

## Tiêu chí hoàn thành
