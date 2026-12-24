# Tasks: Sự kiện và worker biết rõ shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts](contracts/domain-event.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `src/` và `tests/` nằm trong `apps/api/`.

## Phase 1: User Story 1 - Sự kiện nêu shop (P1) 🎯 MVP

- [x] T001 [US1] Viết test đỏ cho sự kiện sản phẩm của hai shop và phát lại trong `tests/integration/storeScopeEvents.test.ts`
- [x] T002 [US1] Thêm `storeId`, `schemaVersion` trong `src/modules/outbox/{application/outbox-publisher-v2.worker.ts,persistence/outbox-publisher-v2.repository.ts}`

## Phase 2: User Story 2 - Sự kiện chưa có nơi nhận (P1)

- [x] T003 [US2] Viết test đỏ cho sự kiện đơn hàng trong `tests/integration/storeScopeEvents.test.ts` và `tests/unit/outboxPublisherV2Worker.test.ts`
- [x] T004 [US2] Thu hẹp `PUBLISHABLE_V2_EVENT_TYPES` trong `src/modules/outbox/persistence/outbox-publisher-v2.repository.ts`

## Phase 3: User Story 3 - Dọn ảnh (P2)

- [x] T005 [US3] Viết test hai shop cho worker dọn ảnh trong `tests/integration/storeScopeEvents.test.ts`. Hành vi đã đúng nên test xanh ngay, kiểm bằng cách thử lọc sai

## Phase 4: Polish

- [x] T006 Chạy `quickstart.md` mục 2 và 3
- [x] T007 [P] Cập nhật `docs/platform/todo.md`, `docs/architecture/backend.md`, `docs/database-v2/README.md`, `docs/quality/security.md`, `docs/operations/runbook.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- US1 và US2 sửa cùng một repository nên làm lần lượt. US3 độc lập.
- T08b chỉ bắt đầu sau US1.
