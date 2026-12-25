# Implementation Plan: Danh sách cần xử lý và báo cáo bán hàng

**Branch**: `feat/orders-reports` | **Spec**: [spec.md](spec.md)

## Quyết định

| Việc | Chọn | Vì sao |
| --- | --- | --- |
| Đường đọc đơn của shop | Một đường `GET /stores/:storeId/orders`, bỏ `/order/read` và `/order/branch/:id` | Hai đường cũ buộc trình duyệt tải hết đơn. Web là nơi duy nhất gọi chúng |
| Lý do cần xử lý | Tính bằng SQL lúc đọc, không lưu cột | Quá hạn đổi theo giờ. Cột lưu sẵn sẽ sai nếu worker dừng |
| Báo cáo | Cộng trực tiếp trên `orders` với chỉ mục riêng | Pilot chưa cần bảng tổng hợp. Khoảng tối đa 366 ngày hoặc 36 tháng |
| Mã đơn | 8 ký tự ngẫu nhiên từ 30 ký tự | Số tăng dần cho đối thủ biết lượng đơn. UUID 36 ký tự không đọc được |

## Hợp đồng HTTP

`GET /api/v1/stores/:storeId/orders`

| Tham số | Giá trị |
| --- | --- |
| `need` | `any` hoặc một trong `refund`, `exception`, `payment`, `overdue`, `confirm`, `prepare`. Bỏ trống là tất cả đơn |
| `status` | `pending`, `confirmed`, `completed`, `cancelled` |
| `search` | Tối đa 100 ký tự. Mã đơn, tên, điện thoại hoặc email |
| `branchId` | Một chi nhánh người gọi được xem |
| `page`, `limit` | Mặc định 1 và 20, `limit` tối đa 100 |

Trả `{data: {orders, page, limit, totalItems, needs}}`. Mỗi đơn có `need` hoặc `null`. `needs` đếm từng lý do trong phạm vi chi nhánh, không theo bộ lọc khác. Danh sách cần xử lý xếp theo độ gấp rồi đơn cũ trước. Danh sách tất cả xếp đơn mới trước.

`GET /api/v1/stores/:storeId/reports/sales?from=2026-12-01&to=2027-01-01&by=day&branchId=`

Trả `{data: {from, to, by, sales, orders, refunds, periods: [{start, sales, orders, refunds}]}}`. `to` không nằm trong khoảng.

Lỗi: 400 `INVALID_INPUT`, 401, 403 `FORBIDDEN`, 503.

## Schema revision 17

Migration `0020-order-reports`: chỉ mục cho đơn đang mở, đơn hoàn tất theo ngày giao, khoản hoàn đang chờ và khoản đã hoàn theo ngày.

## Kiểm thử

Test tích hợp trên PostgreSQL cho từng lý do, quyền chi nhánh, biên ngày và mã đơn. Test web cho bộ lọc, trạng thái rỗng, lỗi và quyền. Xem bằng trình duyệt ở 360 và 1280 px. Phá từng luật để biết test có bắt được.
