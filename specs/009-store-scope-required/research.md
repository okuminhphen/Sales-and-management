# Research: Lệnh ghi nào cũng phải nêu shop

## R1. Migration tự tìm cột còn mặc định

- **Decision**: Migration 0009 đọc `information_schema.columns` rồi bỏ mặc định ở mọi cột `store_id` của schema hiện tại.
- **Rationale**: Không thể sót bảng. Danh sách bảng trong 0008 không dùng lại được, vì sửa file đó là đổi checksum đã duyệt.
- **Alternatives considered**: Chép lại danh sách 42 bảng: thêm một chỗ phải khớp tay. Sửa 0008: database đã chạy 0008 sẽ bị từ chối.

## R2. Bản ghi cũ giữ nguyên shop

- **Decision**: Chỉ chạy `ALTER COLUMN ... DROP DEFAULT`, không cập nhật dữ liệu.
- **Rationale**: PostgreSQL chỉ đổi định nghĩa cột. Giá trị của bản ghi có từ trước 0008 được lưu riêng khi thêm cột, không phụ thuộc mặc định hiện tại.

## R3. Bắt lỗi từ lúc biên dịch

- **Decision**: Bỏ `defaultValue` trong `shopScope()` và bỏ kiểu `GeneratedKeys`. Lệnh tạo bản ghi chỉ được bỏ qua `id`.
- **Rationale**: Có ba lớp. Thiếu `storeId` là lỗi kiểu. Bỏ qua kiểu thì Sequelize từ chối. Viết SQL tay thì database từ chối.
- **Giới hạn**: Lỗi kiểu chỉ hiện ở các thư mục trong `apps/api/tsconfig.strict.json`, vì cấu hình thường tắt `strictNullChecks`. Mọi lệnh ghi qua model hiện
  nằm trong đó, ở `catalog` và `identity-access`. Các module còn lại viết SQL, nên lỗi chỉ hiện khi câu lệnh chạy.

## R4. Dữ liệu thử nêu shop ngay trong câu SQL

- **Decision**: Test ghi thẳng `store_id` bằng hằng `HAPPYSHOP`, là câu con đọc ID của `happyshop`.
- **Rationale**: Khoảng 200 câu INSERT trong test đang dựa vào mặc định. Câu con chạy đúng dù ID của `happyshop` là số nào.
- **Alternatives considered**: Đặt lại mặc định trong database test: test sẽ không bao giờ thấy lệnh ghi thiếu shop. Trigger tự điền: như trên.
