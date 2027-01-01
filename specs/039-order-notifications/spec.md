# Thông báo đơn hàng

Khi khách đặt đơn trả tại quầy, hệ thống gửi `order_new` cho chủ shop và nhân viên có quyền đọc đơn tại chi nhánh nhận hàng. Đơn 0 đồng cũng báo ngay vì shop cần xác nhận. Với VNPay, chỉ báo khi IPN hoặc đối soát xác nhận đã trả đủ. Gửi lại yêu cầu hay xác nhận tiền nhiều lần vẫn chỉ báo một lần. Tiền đến sau khi hủy thuộc nhóm chờ hoàn tiền theo [spec 031](../031-orders-reports/spec.md).

Mỗi tài khoản hoạt động nhận tối đa một bản cho mỗi lần báo. Nhân viên phải đang làm việc và có quyền `order.read.branch` đúng chi nhánh hoặc `order.read.global` của cả shop. Kho chỉ lưu các vai trò đang được cấp, chưa có ngày hết hạn. Thu hồi bằng cách xóa bản ghi cấp quyền. Chỉ dùng vai trò nền tảng `SUPER_ADMIN` khi shop chưa có chủ.

Khách nhận `order_updated` khi shop xác nhận, báo sẵn sàng nhận, hủy, bàn giao xong hoặc khi đơn tự hủy do hết hạn giữ hàng. Thông báo ghi mã đơn, tên chi nhánh và tổng tiền, không ghi thông tin cá nhân hay lý do hủy tự nhập.

Khi đơn chuyển sang `ready_for_pickup`, tiêu đề là “Đơn đã sẵn sàng, mời bạn đến nhận”. Nếu có `pickup_due_at`, nội dung kết thúc bằng hạn nhận theo giờ Việt Nam, ví dụ “Đơn AB23CD45 · Quầy · 150.000 ₫ · Hạn nhận 18:00 05/01/2027”. Gửi lại lệnh `ready` khi đơn đã sẵn sàng không tạo thêm thông báo. Trạng thái `exception` không gửi thông báo.

## Hợp đồng cho web

Gọi `GET /api/v1/stores/{storeId}/notifications/my` cho quản trị hoặc `GET /api/v1/shops/{slug}/notifications/my` cho khách, kèm Bearer. HappyShop dùng `GET /api/v1/notifications/my`. Giữ nguyên `EM`, `EC`, `DT` và `pagination.nextCursor`. Ví dụ dưới đây là một dòng trong `DT`.

```json
{"id":"91","type":"order_new","title":"Đơn hàng mới","content":"Đơn AB23CD45 · Quầy · 150.000 ₫","readAt":null,"createdAt":"2027-01-01T03:00:00.000Z","order":{"id":"41","code":"AB23CD45"}}
```

Hiện `order.code`, dùng `order.id` dạng chuỗi để mở đơn trong shop hiện tại. Với `order_new` mở chi tiết quản trị, với `order_updated` mở đơn của khách. Khi `order` là `null` thì không hiện liên kết. API không trả `data`. Một người có thể vừa bán vừa mua ở cùng shop bằng một tài khoản, nên `GET /notifications/my` và `GET /notifications/count` nhận thêm `audience`. Khu quản trị gửi `audience=shop` để bỏ thông báo về đơn mình đã mua, trang bán hàng gửi `audience=buyer` để chỉ nhận thông báo về đơn mình đã mua và thông báo hệ thống. Không gửi thì nhận cả hai. Đánh dấu đã đọc giữ nguyên.

## Trên web

Chuông ở hai thanh điều hướng hiện số chưa đọc. Web hỏi số này lúc mở trang, mỗi 60 giây khi tab đang hiện và khi quay lại tab. Khu quản trị báo "Có đơn mới" khi số tăng. "Xem đơn" đánh dấu đã đọc rồi mở đúng đơn: `/admin?tab=orders&order={id}` hoặc `/orders/details/{id}`. Việc hỏi định kỳ không giữ phiên của máy bỏ quên: quá 2 giờ không thao tác thì phải đăng nhập lại, theo [spec 034](../034-session-renewal/spec.md).
