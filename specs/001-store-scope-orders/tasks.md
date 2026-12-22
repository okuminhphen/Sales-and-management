# Tasks: Khách hàng và đơn hàng tách theo từng shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts](contracts/repository-ports.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Mã T001… chỉ dùng trong thư mục này. Mã T07c thuộc [kế hoạch nhiều shop](../../docs/platform/todo.md).
Đường dẫn rút gọn: `src/` và `tests/` nằm trong `apps/api/`.

## Phase 1: Setup

- [x] T001 Chạy PostgreSQL tạm theo `quickstart.md` mục 1 và xác nhận test cũ của đơn hàng đạt trước khi sửa

## Phase 2: Foundational

**Purpose**: Dữ liệu hai shop dùng chung cho mọi câu chuyện

- [x] T002 Viết phần dựng dữ liệu hai shop trùng mã trong `tests/integration/storeScopeOrders.test.ts`: chi nhánh, sản phẩm, tồn, voucher, một tài khoản có hồ sơ khách ở cả hai shop

**Checkpoint**: Dựng được hai shop bằng service thật

## Phase 3: User Story 1 - Mua hàng trong đúng một shop (P1) 🎯 MVP

**Goal**: Giỏ, voucher và đặt hàng nằm trong một shop

**Independent Test**: Đặt đơn cùng khóa và cùng mã voucher ở hai shop, so số bản ghi và số tiền từng bên

- [x] T003 [US1] Viết test đỏ cho giỏ, danh sách voucher, đặt hàng, gửi lại và mã của shop khác trong `tests/integration/storeScopeOrders.test.ts`
- [x] T004 [P] [US1] Lọc giỏ và biến thể trong `src/modules/commerce/application/cart-*-v2.*.ts`, `src/modules/commerce/persistence/cart-*-v2.*.ts` và `src/modules/commerce/interfaces/http/cart-v2.controller.ts`
- [x] T005 [P] [US1] Lọc danh sách voucher trong `src/modules/commerce/{application/voucher-directory-v2.service.ts,persistence/voucher-directory-v2.repository.ts,interfaces/http/voucher-directory-v2.routes.ts}`
- [x] T006 [P] [US1] Lọc giữ lượt và chuyển trạng thái voucher trong `src/modules/commerce/persistence/voucher-{claim,transition}-v2.repository.ts`, theo `data-model.md` bảng `vouchers.code`
- [x] T007 [US1] Lọc tạo giữ hàng trong `src/modules/inventory-transfer/{application/inventory-reservation-v2.service.ts,persistence/inventory-reservation-v2.repository.ts}`, theo `data-model.md` bảng `inventory_reservations.idempotency_key`
- [x] T008 [US1] Lọc đặt hàng và gửi lại trong `src/modules/commerce/{application/order-checkout-v2.service.ts,persistence/order-checkout-v2.repository.ts}`, theo `data-model.md` bảng `orders.checkout_key`
- [x] T009 [US1] Ghép resolver shop vào `src/routes/order-v2.ts`

**Checkpoint**: Test US1 xanh

## Phase 4: User Story 2 - Nhân viên chỉ xử lý đơn của shop mình (P1)

**Goal**: Đọc, xác nhận, hủy, xuất hàng giữ cho đơn trong một shop

**Independent Test**: Dùng quyền của shop này thử mọi lệnh trên đơn của shop kia

- [x] T010 [US2] Viết test đỏ cho đọc, xác nhận, hủy và ba lệnh giữ hàng trong `tests/integration/storeScopeOrders.test.ts`
- [x] T011 [P] [US2] Lọc đọc đơn trong `src/modules/commerce/{application/order-query-v2.service.ts,persistence/order-query-v2.repository.ts}`
- [x] T012 [P] [US2] Lọc xác nhận, nhả, xuất hàng giữ trong `src/modules/inventory-transfer/application/inventory-reservation-{confirmation,release,consume}-v2.service.ts` và `src/modules/inventory-transfer/persistence/inventory-reservation-v2.repository.ts`
- [x] T013 [US2] Lọc xác nhận và hủy đơn trong `src/modules/commerce/{application,persistence}/order-{confirmation,cancellation}-v2.*.ts`

**Checkpoint**: Test US1 và US2 xanh

## Phase 5: User Story 3 - Giữ hàng hết hạn được nhả ở mọi shop (P1)

**Goal**: Worker xử lý mọi shop, mỗi lần nhả trong đúng shop

**Independent Test**: Hai shop cùng có lượt giữ quá hạn, chạy worker tới khi hết

- [x] T014 [US3] Viết test đỏ cho worker hai shop trong `tests/integration/storeScopeOrders.test.ts` và cho lượt lỗi trong `tests/unit/inventoryReservationExpiryV2Worker.test.ts`
- [x] T015 [US3] Trả shop cùng lượt giữ và nhả theo shop trong `src/modules/inventory-transfer/{application/inventory-reservation-expiry-v2.worker.ts,persistence/inventory-reservation-expiry-v2.repository.ts}`

**Checkpoint**: Test US3 xanh

## Phase 6: User Story 4 - Hồ sơ khách theo từng shop (P2)

**Goal**: Đăng ký, đăng nhập và sửa hồ sơ trong shop xác định

**Independent Test**: Một tài khoản có hồ sơ ở hai shop, sửa một bên và đọc bên kia

- [x] T016 [US4] Viết test đỏ cho đăng ký, đăng nhập, hồ sơ trong `tests/integration/storeScopeOrders.test.ts`
- [x] T017 [P] [US4] Lọc hồ sơ trong `src/modules/identity-access/{application/customer-profile-v2.service.ts,persistence/customer-profile-v2.repository.ts}`
- [x] T018 [US4] Nhận shop từ route khi đăng ký, đăng nhập trong `src/modules/identity-access/{application/customer-auth-v2.service.ts,persistence/customer-auth-v2.repository.ts,interfaces/http/identity-v2.routes.ts}` và `src/routes/identity-v2.ts`

**Checkpoint**: Mọi câu chuyện xanh

## Phase 7: Polish

- [x] T019 Đổi test cũ theo chữ ký mới trong `tests/unit/` và `tests/integration/`, không giảm điều kiện kiểm
- [x] T020 Viết test route cũ chỉ phục vụ `happyshop` và 503 khi không tìm được shop trong `tests/integration/storeScopeOrders.test.ts`
- [x] T021 Chạy `quickstart.md` mục 3: typecheck, unit, integration
- [x] T022 Chạy `quickstart.md` mục 4 và ghi điều kiện còn sót vào `research.md` mục R6
- [x] T023 [P] Cập nhật `docs/platform/todo.md`, `docs/architecture/backend.md`, `docs/adr/0003-multi-store-platform.md`, `docs/specs/{cart-checkout,orders-fulfillment,auth-account}.md`

## Dependencies & Execution Order

- T001, T002 trước mọi câu chuyện.
- US1 trước US2 vì cần đơn để xác nhận và hủy. T007 trước T008, T012 sau T007 vì cùng file.
- US3 cần T007. US4 độc lập với US1 đến US3.
- T019 làm cùng từng câu chuyện để typecheck luôn chạy được, đóng lại ở cuối.

## Parallel Example: User Story 1

```text
T004 giỏ · T005 danh sách voucher · T006 lượt voucher
```

## Implementation Strategy

Làm US1 rồi dừng kiểm. Tiếp US2 và US3 để đơn đi hết vòng đời, cuối cùng US4. Tất cả nằm trong một PR vì các chữ ký dùng chung.
