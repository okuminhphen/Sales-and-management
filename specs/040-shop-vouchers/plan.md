# Kế hoạch

1. Viết test HTTP trên PostgreSQL 17 cho quản trị, báo giá và đặt hàng. Hoàn tác từng ca, dùng kết nối riêng cho tranh chấp.
2. Thay danh sách công khai bằng bốn lệnh theo [hợp đồng](spec.md). Kiểm Zod, quyền theo shop và audit thao tác ghi. Lọc, đếm và phân trang trong SQL.
3. Khóa voucher như checkout, so phiên bản rồi đếm cả lượt theo khách. Gắn phiên bản mã vào chữ ký báo giá, giữ nguyên ưu đãi đã lưu trên đơn.

## Constitution Check

Mọi truy vấn nghiệp vụ theo shop. Tiền dùng chuỗi thập phân. Lệnh ghi chạy trong giao dịch. Không trả danh sách mã cho khách.

## Complexity Tracking

Dùng khóa duy nhất sẵn có trên `(store_id, code)`. Cột thời gian chính xác đến giây, mỗi lần sửa tăng `updated_at` ít nhất một giây để phiên bản không trùng khi ghi nhanh. Không cần migration.
