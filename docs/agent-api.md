# API cho app quản lý (`agent/v1`)

`POST /api/agent` để app quản lý (hub) đọc và ghi thay chủ tài khoản. Giao thức giống mọi app con khác của hub.

**Khóa**: Cài đặt → Kết nối app quản lý → Tạo khóa. Hub gửi `Authorization: Bearer ktb_…`. Máy chủ chỉ giữ SHA-256 của khóa, mỗi tài khoản một khóa; tạo khóa mới hoặc bấm Thu hồi là khóa cũ hết dùng. Khóa này không mở được `/api/sync`.

| `op` | Gửi | Trả về |
| --- | --- | --- |
| `manifest` | | tên app, lời dặn cho AI, danh sách công cụ |
| `call` | `tool`, `args` | `{type:"data"}` hoặc `{type:"proposal"}` |
| `execute` | `kind`, `input`, `idempotencyKey` (UUID) | `message`, `href`, `undo` |
| `undo` | `kind`, `input` lấy từ `undo` | `message` |
| `summary` | `from`, `to` (gồm cả hai ngày) | số chính, thẻ đến hạn theo tập, lượt ôn mỗi ngày |

Mọi lệnh nhận thêm `tz` (múi giờ IANA, mặc định `Asia/Tokyo`) để tính ngày học.

- `call` không ghi; công cụ ghi trả đề xuất, `execute` mới ghi. Gửi lại cùng `idempotencyKey` không thêm hai lần.
- Dữ liệu đọc là bản đã đồng bộ. Từ hub thêm (`note.source = "agent"`) tới các máy ở lần đồng bộ kế tiếp.
- Không có lệnh xóa từ của người học và không chấm điểm ôn. Hoàn tác chỉ bỏ được từ do hub thêm mà chưa học, chưa sửa.
- Số thẻ đến hạn không tính chế độ "Chỉ học từ gắn sao" và giới hạn thẻ ôn mỗi ngày, nên có thể khác màn Học.
