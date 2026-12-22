# Tasks: Thanh toán, trả hàng và giao hàng tách theo từng shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts](contracts/repository-ports.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `src/` và `tests/` nằm trong `apps/api/`.

## Phase 1: Foundational

- [x] T001 Chuyển phần dựng shop có hàng và hồ sơ khách từ `tests/integration/storeScopeOrders.test.ts` sang `tests/integration/support/testShop.ts`, test T07c vẫn đạt

## Phase 2: User Story 1 và 2 - Thanh toán (P1) 🎯 MVP

- [x] T002 [US1] Viết test đỏ cho mở thanh toán, callback, gửi lại, mã trùng giữa hai shop và shop tạm ngưng trong `tests/integration/storeScopePayments.test.ts`
- [x] T003 [US2] Viết test đỏ cho đọc trạng thái và mở thanh toán của shop khác trong cùng file
- [x] T004 [US1] Lọc và ghi shop trong `src/modules/payment/{application/vnpay-attempt-v2.service.ts,persistence/vnpay-attempt-v2.repository.ts}`
- [x] T005 [US1] Lấy shop từ khoản thanh toán trong `src/modules/payment/persistence/vnpay-payment-callback-v2.repository.ts`
- [x] T006 [US2] Lọc trạng thái trong `src/modules/payment/{application/payment-status-v2.service.ts,persistence/payment-status-v2.repository.ts}`

**Checkpoint**: Test US1 và US2 xanh

## Phase 3: User Story 3 - Nhập lại hàng trả (P2)

- [x] T007 [US3] Viết test đỏ cho nhập lại hàng ở hai shop trong `tests/integration/storeScopePayments.test.ts`
- [x] T008 [US3] Lọc và ghi shop trong `src/modules/inventory-transfer/persistence/inventory-return-restock-v2.repository.ts`

## Phase 4: User Story 4 - Phiếu giao (P2)

- [x] T009 [US4] Viết test đỏ cho phiếu giao ở hai shop trong `tests/integration/storeScopePayments.test.ts`
- [x] T010 [US4] Lọc và ghi shop trong `src/modules/commerce/{application/delivery-shipment-v2.service.ts,persistence/delivery-shipment-v2.repository.ts}`

## Phase 5: Polish

- [x] T011 Đổi test cũ theo chữ ký mới, không giảm điều kiện kiểm
- [x] T012 Kiểm IPN, trang quay về và trạng thái qua route thật trong `tests/integration/storeScopePayments.test.ts`
- [x] T013 Chạy `quickstart.md` mục 2: typecheck, unit, integration
- [x] T014 Chạy `quickstart.md` mục 3 và ghi kết quả vào `research.md` mục R5
- [x] T015 [P] Cập nhật `docs/platform/todo.md`, `docs/architecture/backend.md`, `docs/adr/0003-multi-store-platform.md`, `docs/specs/{payment-vnpay,orders-fulfillment}.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- T001 trước mọi test mới. T002, T003 trước T004 đến T006. T007 trước T008, T009 trước T010.
- Ba nhóm thanh toán, trả hàng, giao hàng không dùng chung file nguồn.
