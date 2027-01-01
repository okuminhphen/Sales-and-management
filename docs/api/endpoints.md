# Danh mục endpoint API

Cập nhật: 2027-01-01. Sinh từ khai báo `router.<method>()` trong `apps/api/src/modules`
rồi kiểm tra tay cột truy cập. Base path `/api/v1`. Quy ước: [conventions.md](conventions.md).

- **Công khai**: không cần đăng nhập (có thể vẫn bị rate limit hoặc reCAPTCHA).
- **Đăng nhập**: cần cookie hợp lệ; permission cụ thể được kiểm trong service, xem spec tương ứng
  và [vai trò](../product/roles-and-permissions.md).
- **Theo shop**: mọi route bên dưới, trừ Store Studio, cũng có ở `/shops/:slug/…`. `GET /shops/:slug` là công khai, trả tên, ID, `open` và [trang đã xuất bản](../../specs/021-storefront-blocks/contracts/shop-page.md) của shop
  đang mở bán. Xem [hợp đồng](../../specs/007-store-scope-web/contracts/shop-address.md).
  Shop đã đóng mà từng có khách chỉ còn đường đăng nhập và đọc đơn, route khác trả 404 `STORE_CLOSED`. Xem [kế hoạch](../../specs/026-shop-cart/plan.md).
- **Khu quản trị theo shop**: các route đó cũng có ở `/stores/:storeId/…`, chỉ dành cho chủ và nhân viên của shop, kể cả route ghi là công khai.
  `GET /stores/:storeId` trả tên, slug và shop đã mở bán hay chưa. Xem [hợp đồng](../../specs/008-store-scope-admin/contracts/admin-address.md).
- **Store Studio**: `/stores/:storeId/storefront` chỉ dành cho chủ shop, gồm nháp, lịch sử, mở bán và ngừng bán. `/platform/stores/:storeId/suspend|resume` chỉ dành cho quản trị nền tảng.
  Xem [hợp đồng](../../specs/022-publish-shop/contracts/storefront-http.md).
- **Xóa ảnh trang** bằng `DELETE /stores/:storeId/storefront/assets/:assetId` với quyền sửa trang. Trả 200 `{data:null}` cả khi đã xóa, không có ảnh hoặc ảnh thuộc shop khác. Trả 409 `PHOTO_IN_USE` nếu một bản đã lưu hoặc phương án còn áp dụng được đang dùng ảnh. Không cần khóa lệnh, không tăng phiên bản. Worker dọn tệp sau khi giao dịch thành công.
- **Ảnh trang shop** tại `/stores/:storeId/storefront/assets` chỉ dành cho chủ có quyền sửa. GET trả mảng `{id,url}` mới nhất trước. POST dùng `Idempotency-Key` và multipart một tệp `image` JPEG, PNG hoặc WebP tối đa 5 MiB. Trả 201 và `{id,url}`, không tăng version. 400 khi sai tệp, 409 khi khác nội dung cùng khóa, đang xử lý hoặc đủ 100 ảnh (`PHOTO_LIMIT`), 503 khi tải lỗi. Gửi lại lệnh đã xóa ảnh trả 409 `PHOTO_DELETED` và không tải lên lần nữa. Muốn tải lại tệp, dùng khóa mới. [Quy tắc lưu và khôi phục](../../specs/036-shop-photos/spec.md).
- **Trợ lý dựng cửa hàng**: `POST /store-intake` cho tài khoản chưa có shop, `/stores/:storeId/design-sessions` cho chủ shop, gồm mở lại phiên và dùng một phương án làm bản nháp. Lệnh gọi mô hình trả 503 khi trợ lý tắt, đọc và áp phương án vẫn chạy. Hợp đồng: [phiên](../../specs/024-store-assistant/contracts/store-assistant-http.md), [áp phương án](../../specs/025-assistant-studio/contracts/apply-http.md).
  Xem [hợp đồng](../../specs/024-store-assistant/contracts/store-assistant-http.md).

AI service (private, chỉ API gọi): `GET /health/live`, `POST /chat?storeId=`, `GET /recommend/{product_id}?storeId=`,
`GET /recommend-product-for-user?storeId=&userId=&num=`. Thiếu `storeId` trả 422, xem
[hợp đồng](../../specs/005-store-scope-ai/contracts/ai-internal-http.md). OpenAPI tại `http://localhost:8000/docs`.

## API Node

### address

| Method | Path | Truy cập |
| --- | --- | --- |
| GET | `/address/districts` | Công khai |
| GET | `/address/provinces` | Công khai |
| GET | `/address/wards` | Công khai |

### auth

| Method | Path | Truy cập |
| --- | --- | --- |
| POST | `/auth/email-verification/challenges` | Công khai |
| POST | `/auth/email-verification/challenges/:challengeId/verify` | Công khai |

### catalog

| Method | Path | Truy cập |
| --- | --- | --- |
| POST | `/banner/create` | Đăng nhập |
| DELETE | `/banner/delete/:bannerId` | Đăng nhập |
| GET | `/banner/read` | Đăng nhập |
| GET | `/banner/read/active` | Công khai |
| PUT | `/banner/update/:bannerId` | Đăng nhập |
| GET | `/catalog/filters` | Công khai |
| GET | `/catalog/products` | Đăng nhập |
| POST | `/catalog/products` | Đăng nhập |
| GET | `/catalog/products/:productId` | Đăng nhập |
| PUT | `/catalog/products/:productId` | Đăng nhập |
| GET | `/catalog/schema` | Đăng nhập |
| POST | `/category/create` | Đăng nhập |
| DELETE | `/category/delete/:categoryId` | Đăng nhập |
| GET | `/category/read` | Công khai |
| PUT | `/category/update/:categoryId` | Đăng nhập |
| DELETE | `/product/:productId/images` | Đăng nhập |
| PUT | `/product/:productId/images` | Đăng nhập |
| GET | `/products` | Công khai |
| GET | `/products/:productId` | Công khai |

### chatbot

| Method | Path | Truy cập |
| --- | --- | --- |
| POST | `/bot/chat` | Công khai |
| GET | `/product/recommend/:productId` | Công khai |
| GET | `/recommend-product` | Đăng nhập |

### commerce

Bốn route [quản lý mã giảm giá](../../specs/040-shop-vouchers/spec.md) cần quyền `voucher.manage.global` ở shop hoặc nền tảng. Khách nhập mã lúc báo giá.

| Method | Path | Truy cập |
| --- | --- | --- |
| DELETE | `/cart/delete/:cartItemId` | Đăng nhập |
| GET | `/cart/read/:userId` | Đăng nhập |
| PUT | `/cart/items/:variantId` | Đăng nhập |
| GET | `/order/:orderId` | Đăng nhập |
| GET | `/order/read/:userId` | Đăng nhập |
| GET | `/vouchers` | Đăng nhập |
| POST | `/vouchers` | Đăng nhập |
| PUT | `/vouchers/:id` | Đăng nhập |
| PUT | `/vouchers/:id/status` | Đăng nhập |
| POST | `/checkout/quotes` | Đăng nhập |
| GET | `/orders` | Đăng nhập |
| POST | `/orders` | Đăng nhập |
| POST | `/orders/:orderId/cancel` | Đăng nhập |
| POST | `/orders/:orderId/confirm` | Đăng nhập |
| POST | `/orders/:orderId/exception` | Đăng nhập |
| POST | `/orders/:orderId/handover` | Đăng nhập |
| POST | `/orders/:orderId/ready` | Đăng nhập |
| GET | `/reports/sales` | Đăng nhập |

### communication-ai

[Hộp thư của shop](../../specs/041-shop-inbox/spec.md) dùng `/conversations` với quyền `conversation.manage.branch` ở phạm vi shop hoặc nền tảng. Quyền tại chi nhánh không đủ.

| Method | Path | Truy cập |
| --- | --- | --- |
| GET | `/behavior/favorites` | Đăng nhập |
| GET | `/behavior/like-status/:productId` | Đăng nhập |
| POST | `/behavior/like/:productId` | Đăng nhập |
| PUT | `/behavior/like/:productId` | Đăng nhập |
| POST | `/behavior/view/:productId` | Đăng nhập |
| POST | `/conversation/create` | Đăng nhập |
| GET | `/conversations` | Đăng nhập |
| GET | `/conversations/count` | Đăng nhập |
| GET | `/conversations/:id/messages` | Đăng nhập |
| POST | `/conversations/:id/messages` | Đăng nhập |
| PUT | `/conversations/:id/handled` | Đăng nhập |
| GET | `/message/get/:conversationId` | Đăng nhập |
| POST | `/message/send/:conversationId` | Đăng nhập |
| PATCH | `/notifications/:notificationId/read` | Đăng nhập |
| GET | `/notifications/count?audience=shop\|buyer` | Đăng nhập |
| GET | `/notifications/my?audience=shop\|buyer` | Đăng nhập |

[Thông báo đơn hàng](../../specs/039-order-notifications/spec.md#hợp-đồng-cho-web) nằm trong `DT` của đúng tài khoản và shop. Mỗi dòng giữ `id, type, title, content, readAt, createdAt` và thêm `order: { id: string, code: string } | null`. Không trả JSON `data`. Nếu thông báo không gắn với đơn, ID sai hoặc không tìm thấy đơn trong shop, `order` là `null`. Giữ nguyên `pagination.nextCursor`. Khi đơn sẵn sàng, `order_updated` có hạn nhận trong `content` nếu có `pickup_due_at`. API đã định dạng theo giờ Việt Nam, ví dụ `18:00 05/01/2027`.

### identity-access

| Method | Path | Truy cập |
| --- | --- | --- |
| POST | `/admin/login` | Công khai |
| GET | `/branch/:branchId` | Đăng nhập |
| PUT | `/branch/:branchId/manager` | Đăng nhập |
| POST | `/branch/create` | Đăng nhập |
| GET | `/branch/pickup/read` | Công khai |
| GET | `/branch/read` | Đăng nhập |
| PUT | `/branch/update/:branchId` | Đăng nhập |
| PUT | `/employee/:employeeId/account` | Đăng nhập |
| PUT | `/employee/:employeeId/transfer` | Đăng nhập |
| POST | `/employee/create` | Đăng nhập |
| DELETE | `/employee/delete/:employeeId` | Đăng nhập |
| GET | `/employee/read/:branchId` | Đăng nhập |
| PUT | `/employee/update/:employeeId` | Đăng nhập |
| POST | `/login` | Công khai |
| POST | `/logout` | Công khai |
| GET | `/profile` | Đăng nhập |
| POST | `/register` | Đăng nhập |
| POST | `/role/create` | Đăng nhập |
| DELETE | `/role/delete/:roleId` | Đăng nhập |
| GET | `/role/permissions` | Đăng nhập |
| GET | `/role/read` | Đăng nhập |
| PUT | `/role/update/:roleId` | Đăng nhập |
| GET | `/staff/:employeeId/grants` | Đăng nhập |
| PUT | `/staff/:employeeId/grants` | Đăng nhập |
| GET | `/user/:id` | Đăng nhập |
| PUT | `/user/update-password/:userId` | Đăng nhập |
| PUT | `/user/update/:userId` | Đăng nhập |

### inventory-transfer

| Method | Path | Truy cập |
| --- | --- | --- |
| POST | `/admin/stock-requests/:id/approve` | Đăng nhập |
| POST | `/admin/stock-requests/:id/reject` | Đăng nhập |
| GET | `/admin/stock-requests/pending` | Đăng nhập |
| GET | `/inventory/:branchId` | Đăng nhập |
| GET | `/product/:productId/availability` | Công khai |
| POST | `/stock-adjustments` | Đăng nhập |
| POST | `/stock-requests` | Đăng nhập |
| DELETE | `/stock-requests/:id` | Đăng nhập |
| PUT | `/stock-requests/:id` | Đăng nhập |
| GET | `/stock-requests/my/:branchId` | Đăng nhập |
| GET | `/transfer-receipts` | Đăng nhập |
| GET | `/transfer-receipts/:id` | Đăng nhập |
| POST | `/transfer-receipts/:id/approve` | Đăng nhập |
| POST | `/transfer-receipts/:id/approve-discrepancy` | Đăng nhập |
| POST | `/transfer-receipts/:id/cancel` | Đăng nhập |
| POST | `/transfer-receipts/:id/complete` | Đăng nhập |
| POST | `/transfer-receipts/:id/dispatch` | Đăng nhập |
| POST | `/transfer-receipts/:id/record-discrepancy` | Đăng nhập |
| POST | `/transfer-receipts/:id/reject` | Đăng nhập |

### payment

| Method | Path | Truy cập |
| --- | --- | --- |
| POST | `/create-payment-url` | Đăng nhập |
| GET | `/order/:orderId/payment-status` | Đăng nhập |
| GET | `/payment-capabilities` | Công khai |
| GET | `/payment-methods` | Đăng nhập |
| GET | `/payment-return` | Công khai |
| GET | `/payment-config/vnpay` | Đăng nhập |
| PUT | `/payment-config/vnpay` | Đăng nhập |
| DELETE | `/payment-config/vnpay` | Đăng nhập |
| GET | `/orders/:orderId/payments` | Đăng nhập |
| POST | `/payments/:paymentId/refunds` | Đăng nhập |
| POST | `/refunds/:refundId/complete` | Đăng nhập |
| POST | `/refunds/:refundId/cancel` | Đăng nhập |
| GET | `/vnpay/ipn` | Công khai |

### review

| Method | Path | Truy cập |
| --- | --- | --- |
| POST | `/review/add` | Đăng nhập |
| DELETE | `/review/own/:id` | Đăng nhập |
| PUT | `/review/own/:id` | Đăng nhập |
| GET | `/review/own/product/:id` | Đăng nhập |
| GET | `/review/product/:productId` | Công khai |
