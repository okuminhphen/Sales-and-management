# Tasks: Lệnh ghi nào cũng phải nêu shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`, `ai/` là `apps/ai-service/`.

## Phase 1: Database và model (US1) 🎯 MVP

- [x] T001 [US1] Viết test đỏ cho mọi bảng và lệnh ghi thiếu shop trong `api/tests/integration/multiStoreSchema.test.ts`
- [x] T002 [P] [US1] Viết test đỏ cho mọi model trong `api/tests/unit/databaseV2ShopScope.test.ts`
- [x] T003 [US1] Migration `0009-store-scope-required.ts`, DBML revision 6 và hai manifest
- [x] T004 [US1] Bỏ mặc định trong `shopScope()` và buộc `storeId` trong kiểu của lệnh tạo bản ghi

## Phase 2: Dữ liệu thử (US1)

- [x] T005 [P] [US1] Test của API ghi `store_id` trong `api/tests/integration/`
- [x] T006 [P] [US1] Test của AI service ghi `store_id` trong `ai/tests/test_postgres_repository_integration.py`

## Phase 3: Nâng cấp (US2)

- [x] T007 [US2] Nâng cấp một database revision 5 có dữ liệu hai shop, so từng bảng trước và sau

## Phase 4: Polish

- [x] T008 Chạy toàn bộ test, cố tình làm sai để chắc test bắt được
- [x] T009 [P] Cập nhật `docs/database.md`, `docs/database-v2/README.md`, `docs/platform/`, kiến trúc, ADR 0003, `CHANGELOG.md`

## Dependencies & Execution Order

- T003 làm đỏ các test còn dựa vào mặc định, T005 và T006 đưa chúng về xanh.
- T007 cần T003.
