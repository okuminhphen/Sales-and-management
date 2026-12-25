# Tasks: Danh sách đơn và sản phẩm mở nhanh ở shop lớn

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`, `ai/` là `apps/ai-service/`.

## Phase 1: Chọn index

- [x] T001 Đọc mọi câu truy vấn `orders` và `products` trong API và AI service
- [x] T002 [US1] [US2] [US3] Đo đọc và ghi của ba phương án trên 500.000 đơn, ghi kết quả vào `research.md`

## Phase 2: Database (US1, US2) 🎯 MVP

- [x] T003 [US1] [US2] Viết test đỏ cho kế hoạch của từng danh sách trong `api/tests/integration/storeListIndexes.test.ts`
- [x] T004 [P] Viết test đỏ cho index trong DBML ở `api/tests/integration/databaseV2FullSchema.test.ts`
- [x] T005 [US1] [US2] Migration `0011-shop-list-indexes.ts`, DBML revision 8 và hai manifest
- [x] T006 [US2] Viết test đỏ rồi nêu shop trong câu gợi ý ở `ai/app/infrastructure/postgres_repository.py`

## Phase 3: Nâng cấp

- [x] T007 Nâng cấp một database revision 7 có 500.000 đơn, so từng bản ghi trước và sau, đo lại danh sách

## Phase 4: Polish

- [x] T008 Chạy toàn bộ test, cố tình làm sai để chắc test bắt được
- [x] T009 [P] Cập nhật `docs/database.md`, `docs/database-v2/README.md`, `docs/platform/`, kiến trúc, ADR 0003, `CHANGELOG.md`

## Dependencies & Execution Order

- T005 cần kết quả của T002 và làm xanh T003, T004.
- T006 và T007 cần T005.
