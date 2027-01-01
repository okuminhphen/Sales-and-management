# Kế hoạch

1. Kiểm thử HTTP và Socket.IO với PostgreSQL 17, gồm hai shop và các lệnh đồng thời.
2. Migration 0024 thêm `staff_handled_seq` từ 0 đến `last_message_seq` và chỉ mục theo shop, thời điểm tin cuối, ID. Đồng bộ DBML, manifest và model.
3. Dùng chung khóa dòng hội thoại, cấp seq, chống trùng và phát sự kiện sau commit. Đọc lịch sử theo seq, phân trang danh sách theo thời gian và ID.

## Constitution Check

Mỗi truy vấn giới hạn theo shop. Không ghi nội dung vào log hoặc audit. Chỉ trả tên hồ sơ cần thiết.

## Complexity Tracking

Một mốc xử lý chung cho cả shop. Không thêm bảng hay luồng phân công.

## Chỉ mục

Các chỉ mục cũ bắt đầu bằng khách, chi nhánh hoặc người được giao. Chỉ mục mới `idx_conversations_shop_inbox` dùng `(store_id, last_message_at, id)` cho hội thoại có tin. Với 5.000 hội thoại thử, một nửa cần trả lời, `EXPLAIN (ANALYZE, BUFFERS)` trên PostgreSQL 17 cho trang đầu không tìm tên dùng `Index Scan Backward`, lọc 21 dòng và lấy 21 dòng, không cần Sort. Thời gian thực thi lần đo này là 1,195 ms.
