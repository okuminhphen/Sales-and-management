# Kiến trúc Backend (apps/api)

Cập nhật: 2026-12-24. Đọc cùng [tổng quan](overview.md).

## Kết luận ngắn: có phải Clean Architecture không?

**Gần đúng, nhưng chưa phải Clean Architecture đầy đủ.** Chính xác hơn, backend là một
**modular monolith theo Ports & Adapters (Hexagonal)**, chia module theo năng lực nghiệp vụ,
mỗi module có 3 tầng `application / interfaces / persistence`.

| Nguyên tắc Clean Architecture | Hiện trạng | Đánh giá |
| --- | --- | --- |
| Dependency hướng vào trong | `application` không import Express, Sequelize, `persistence`, `interfaces`; adapter implement interface do application khai báo | ✅ Đạt |
| Use case độc lập framework | Service nhận dependency qua constructor, test bằng fake không cần DB/HTTP | ✅ Đạt |
| Composition root | Wiring tập trung ở `main.ts` và `routes/*-v2.ts` | ✅ Đạt |
| Kết quả nghiệp vụ tường minh | Service trả discriminated union (`{ kind: "forbidden" }`), không ném lỗi cho luồng bình thường | ✅ Tốt |
| **Tầng Domain (Entity/Value Object)** | Không có thư mục `domain/`; luật nằm rải rác trong service, hàm thuần (`order-pricing-v2.ts`, `voucher-pricing-v2.ts`) và SQL | ⚠️ Thiếu |
| **Use case nằm ở application** | Với các luồng nhiều bước có khóa (checkout, xác nhận/hủy đơn, giữ hàng, IPN), phần điều phối thật nằm trong repository (ví dụ `checkout.repository.ts`) | ⚠️ Lệch |
| Application không biết hạ tầng | 3 service `inventory-transfer` import `database/v2/transaction-retry` (mã lỗi PostgreSQL) | ⚠️ Lệch nhẹ |
| Phân quyền ở application | Phần lớn kiểm tra trong service; riêng hồ sơ khách kiểm tra `params.userId === customerId` ở route | ⚠️ Lệch nhẹ |
| Module độc lập | 35 import chéo vào `identity-access` (access context) là shared kernel chấp nhận được; `commerce` gọi thẳng repository của `inventory-transfer` | ⚠️ Cần ranh giới |

### Vì sao use case lại nằm trong repository?

Checkout/xác nhận đơn cần **một transaction PostgreSQL** khóa theo thứ tự cố định
(order → voucher → payment → inventory) để không bán vượt tồn kho và tránh deadlock. Cách nhanh
nhất là viết cả luồng bằng SQL trong một repository. Đây là **Transaction Script đặt trong
adapter**: đúng và an toàn, nhưng luật nghiệp vụ (đủ tiền mới xác nhận, chỉ hủy đơn
`store_pickup` chưa trả tiền…) bị khóa vào SQL, khó unit test và khó đọc.

### Hướng tiến tới Clean Architecture (làm dần, không viết lại)

1. **Unit of Work port**: application khai báo `TransactionRunner.run(work)`; persistence
   implement bằng Sequelize transaction + retry deadlock. Service điều phối các bước, repository
   chỉ còn thao tác dữ liệu (`lockOrder`, `findPayments`, `insertOrder`…). Bắt đầu với
   `order-cancellation` (nhỏ nhất), rồi confirmation, checkout.
2. **Domain thuần**: tạo `modules/<m>/domain/` cho luật không phụ thuộc DB, ví dụ
   `Order.canBeCancelledBy(...)`, `Order.canBeConfirmed(payments, refunds)`,
   `Reservation.isExpired(now)`. Chuyển `order-pricing-v2.ts`, `voucher-pricing-v2.ts` vào đây.
3. **Retry thuộc hạ tầng**: chuyển `retryV2Transaction`/`isRetryableV2TransactionError` ra sau
   port `TransactionRunner`, application không còn biết mã lỗi PostgreSQL.
4. **Giao tiếp giữa module qua port**: `commerce` gọi `InventoryReservationPort` thay vì
   `new SequelizeInventoryReservationV2Repository(...)`.
5. **Phân quyền ở application**: chuyển kiểm tra chính chủ từ route vào service hồ sơ.

Mỗi bước giữ nguyên HTTP contract và có integration test cho race condition trước khi gộp.

## Cấu trúc thư mục

```text
apps/api/src/
  main.ts                 composition root: env, DB V2 gate, Redis, HTTP, Socket.IO
  app.ts                  Express app: header bảo mật, CORS, parser, 404, error handler
  routes/                 ghép router từng capability (api-v2.ts là gốc)
  modules/<capability>/
    application/          use case + port (interface repository/provider) + hàm luật thuần
    interfaces/http/      routes, Zod DTO, controller, map kết quả → HTTP
    persistence/          Sequelize/SQL implement port
  infrastructure/         adapter nhà cung cấp: VNPay, GHN, Resend, reCAPTCHA, Cloudinary…
  database/v2/            migration, seed, runtime gate, retry
  middlewares/            rate limit, request context, validate
  observability/          logger JSON có che PII, audit HTTP, dependency-failure
  security/               JWT
  shared/contracts/       EntityId, Money và scalar dùng chung
  workers/                outbox publisher, reservation expiry, payment reconciliation (process riêng)
```

Module hiện có: `identity-access`, `catalog`, `commerce`, `payment`, `inventory-transfer`,
`communication-ai`, `review`, `chatbot` (proxy AI), `address` (GHN master-data), `auth/otp`, `outbox`.

## Phiên đăng nhập

HTTP và Socket.IO kiểm JWT truy cập tối đa 15 phút. Chỉ đường gia hạn và đăng xuất dùng bộ kiểm riêng cho token vừa hết hạn. API giới hạn gia hạn theo `sid`, kiểm tra thu hồi trong Redis rồi đọc lại tài khoản, dấu mật khẩu và quyền đúng shop từ PostgreSQL. Không tạo hồ sơ mới khi gia hạn. Xem [ADR-0008](../adr/0008-session-renewal.md) và [hợp đồng tài khoản](../specs/auth-account.md).

## Quy tắc khi viết code mới

1. Route chỉ: middleware → validate DTO → gọi service → map `kind` sang HTTP. Không SQL, không luật.
2. Service nhận dependency qua constructor; trả union `kind`, không trả object Sequelize.
3. Lỗi hạ tầng chuyển thành `*_unavailable` **và gọi** `reportDependencyFailure(scope, error)`
   để còn dấu vết khi điều tra sự cố.
4. Tiền dùng `Money` (chuỗi `DECIMAL`), ID dùng `EntityId` (chuỗi BIGINT); không dùng `number`.
5. Mutation nhiều bảng dùng transaction, khóa theo thứ tự cố định, có idempotency key.
6. Sự kiện cho hệ thống khác ghi vào `outbox_events` trong cùng transaction. Bản gửi đi có `storeId` theo
   [hợp đồng sự kiện](../../specs/004-store-scope-events/contracts/domain-event.md). Chỉ thêm loại vào
   `PUBLISHABLE_V2_EVENT_TYPES` khi đã có hàng đợi nhận.
7. Không import `persistence/` hoặc `interfaces/` từ `application/`.
8. Hàm repository trên dữ liệu của shop nhận `StoreScope` làm tham số đầu và lọc theo `storeId` ở mọi lệnh
   đọc, đếm, khóa, ghi và outbox. Service truyền thẳng access context. `createShopRouter` tìm shop của `/shops/:slug` và ghi
   `request.storeScope`. `createStoreAdminRouter` làm việc này cho `/stores/:storeId` và chặn mọi người không điều hành shop trước khi vào route,
   nên route công khai thêm sau này cũng không làm lộ shop nháp. Lớp xác thực phân giải quyền trong shop đó, route công khai lấy shop bằng `createStoreScopeResolver`.
   Không có shop trong đường dẫn thì cả hai dùng `happyshop`. Dữ liệu của shop khác trả như không tồn tại. Mọi module bán hàng của API đã theo
   quy tắc này. Khi gọi AI service, API gửi `storeId` theo [hợp đồng nội bộ](../../specs/005-store-scope-ai/contracts/ai-internal-http.md).
   Mỗi kết nối Socket.IO thuộc một shop. Nơi phát tin truyền `StoreScope` để ra đúng phòng, theo [hợp đồng](../../specs/006-store-scope-realtime/contracts/socket.md).
9. Mọi câu SQL chạm bảng thuộc shop phải nêu shop cho từng bảng: `store_id = ?`, hoặc `b.store_id = a.store_id` khi nối. Thiếu thì
   test tích hợp đỏ và báo file, dòng, bảng. Câu cố ý đọc mọi shop mở đầu bằng `/* every shop: <lý do> */`.
   Lý do ở [research 017](../../specs/017-shop-in-every-query/research.md).
10. Worker quét mọi shop, nhưng mỗi lượt xử lý mang theo shop của bản ghi và chạy trong phạm vi shop đó.
11. Callback của nhà cung cấp không nêu shop. Repository tìm bản ghi theo mã tham chiếu đã xác thực chữ ký rồi dùng
    shop của bản ghi đó, không nhận shop từ URL hay nội dung. Mã gửi ra ngoài (mã khoản VNPay, mã yêu cầu gửi hãng
    vận chuyển) duy nhất trên mọi shop. Lý do ở [research T07d](../../specs/002-store-scope-payments/research.md).

## Nợ kỹ thuật backend

| Mục | Mức | Ghi chú |
| --- | --- | --- |
| Hai kiểu response (`{EM,EC,DT}` và `{error:{code,message}}`) | Trung bình | Chuẩn hóa ở API v2; xem [api/conventions](../api/conventions.md) |
| Endpoint kiểu RPC (`/category/create`, `/banner/delete`) | Thấp | Đổi sang REST khi ra version mới, giữ alias |
| Hậu tố `-v2` khắp tên file dù v1 đã xóa | Thấp | Đổi tên hàng loạt trong một PR riêng |
| Use case nằm trong repository | Trung bình | Lộ trình ở trên |
| `PAYMENT_WEBHOOK_SECRET`, `DEFAULT_FULFILLMENT_BRANCH_ID` có trong env nhưng không dùng | Thấp | Xóa hoặc dùng |
