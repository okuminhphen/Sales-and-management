# Kế hoạch

1. Viết test Vitest cho tham số, số gộp, bảng và PostgreSQL 17 với nhiều shop trùng khóa. Kiểm tra lỗi trước khi triển khai.
2. Dùng kết nối V2 của API. Đọc các mốc, số lượt và cờ cần thiết trong một transaction REPEATABLE READ, READ ONLY. So cấu hình ngay trong PostgreSQL vì phiên chỉ trỏ tới revision đã áp dụng.
3. Hàm thuần tính cùng một bộ số cho bảng và JSON. Kiểm thử lệnh, cập nhật hướng dẫn, PRD và changelog.

## Constitution Check

Lệnh nội bộ xuyên shop có chú thích lý do, ghép đúng store_id và session_id. Không xuất định danh hay nội dung riêng, kể cả khi lỗi. Chỉ tạo dữ liệu thử trong database đuôi `_test`. Không thêm thư viện, schema, sự kiện hoặc đường HTTP.

## Complexity Tracking

Không có ngoại lệ.
