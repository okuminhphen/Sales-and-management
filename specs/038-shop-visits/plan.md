# Kế hoạch

1. Viết test đỏ cho HTTP, báo cáo pilot và schema. Dùng PostgreSQL 17 cùng fixture hoàn tác, riêng ca đồng thời cần nhiều kết nối và dọn theo shop.
2. Thêm migration 0023, model và [DBML](../../docs/database-v2/target-schema.dbml) revision 20. Cộng nguyên tử một dòng mỗi shop, ngày Việt Nam và bước. Không tạo lượt khi seed.
3. Tách đường công khai khỏi xem thử. Dùng giới hạn Redis theo shop. Dùng lại khoảng thời gian và quyền doanh số. Gộp đơn và lượt riêng trước khi ghép theo kỳ. Bổ sung số cho pilot trong transaction chỉ đọc.

## Constitution Check

Không lưu sự kiện cá nhân. Không dùng IP cho hạn mức. Mọi lượt và đơn đều gắn shop. Không thêm dịch vụ hoặc biến cấu hình.

## Complexity Tracking

Một bảng bốn cột, một khóa chính ghép và một khóa ngoại. Không thêm chỉ mục phụ.
