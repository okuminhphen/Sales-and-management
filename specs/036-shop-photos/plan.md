# Kế hoạch

Migration 0022 thêm store_assets theo shop. GET và POST /stores/:storeId/storefront/assets, multipart một trường image. Khóa shop ngắn để giữ chỗ và chống trùng theo người gửi, khóa lệnh và băm tệp. Ghi outbox trước khi tải, chốt ảnh cùng việc đóng giữ chỗ sau khi kiểm lại quyền. Worker catalog dọn lần tải dang dở sau 5 phút. DELETE /stores/:storeId/storefront/assets/:assetId dùng khóa của lưu nháp. Kiểm mã chính xác trong home bằng JSONB, xóa hàng cùng lúc ghi outbox cho worker. Trả cùng kết quả khi ảnh vắng mặt. Giữ lệnh tải cũ để báo PHOTO_DELETED khi gửi lại.

Tách URL khỏi cấu hình. Web dùng chung khối và hàm đổi kích thước cho xem thử và trang khách. Worker trợ lý giữ bản gốc nội bộ để áp lệnh theo thứ tự. Kiểm lại ảnh khi chốt phương án dưới khóa shop và mời tạo lại nếu ảnh đã bị xóa, tránh sửa phần khóa hoặc đưa ra phương án không áp dụng được. Dùng khóa ổn định cho khối khi đổi vị trí, giữ kết quả tải trong danh sách chung.

## Constitution Check

Test đỏ Vitest trước, PostgreSQL 17 riêng hai shop và nâng từ revision 18. Kiểm phạm vi khi đọc, khóa và ghi. Không đổi tiền/kho, không gọi ngoài trong transaction, không thêm thư viện. Dùng nhà cung cấp giả, cập nhật hợp đồng và hướng dẫn.

## Complexity Tracking

Không có ngoại lệ.
