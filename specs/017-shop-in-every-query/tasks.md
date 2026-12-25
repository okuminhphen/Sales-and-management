# Tasks: Mỗi câu truy vấn nêu shop của dữ liệu

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`, `ai/` là `apps/ai-service/`.

## Phase 1: Kiểm tra (US1, US3) 🎯 MVP

- [x] T001 [US1] Viết test rồi viết `api/tests/integration/support/shopScopeOfSql.ts`
- [x] T002 [US1] Chạy mọi test tích hợp để liệt kê câu còn thiếu
- [x] T003 [US1] [US3] Gắn kiểm tra vào mọi test tích hợp qua `api/vitest.config.ts`

## Phase 2: Mã nguồn (US1, US2)

- [x] T004 [US1] Nêu shop trong từng module của `api/src/modules`
- [x] T005 [US1] Worker sự kiện và worker dọn ảnh ghi kết quả theo shop của sự kiện
- [x] T006 [US3] Ghi lý do ở sáu câu đọc mọi shop
- [x] T007 [P] [US1] Viết test đỏ ở `ai/tests/test_shop_in_every_statement.py`, rồi sửa ba câu của AI service

## Phase 3: Database (US2)

- [x] T008 [US2] Viết test đỏ cho khóa và index trong `api/tests/integration/multiStoreSchema.test.ts`
- [x] T009 [US2] Migration `0014-shop-in-every-query.ts`, DBML revision 11 và hai manifest
- [x] T010 [US2] Nâng cấp database có 500.000 đơn, đo trước và sau

## Phase 4: Polish

- [x] T011 Chạy toàn bộ test, cố tình bỏ shop để chắc test bắt được
- [x] T012 [P] ADR 0005, kiến trúc, chiến lược test, `docs/database.md`, `docs/platform/`, `CHANGELOG.md`

## Dependencies & Execution Order

- T003 cần T001. T004–T006 làm xanh T003.
- T009 cần T004–T007, vì bỏ khóa trước thì câu còn thiếu shop chậm đi.
