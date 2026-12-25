# Tasks: Mỗi bản ghi của shop được nhận diện cùng với shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`.

## Phase 1: Khảo sát

- [x] T001 Liệt kê khóa, khóa ngoại và câu truy vấn của mọi bảng có `store_id`

## Phase 2: Database (US1) 🎯 MVP

- [x] T002 [US1] Viết test đỏ cho dạng khóa, số duy nhất và index thừa trong `api/tests/integration/multiStoreSchema.test.ts`
- [x] T003 [P] [US1] Viết test đỏ so khóa trong DBML với database ở `api/tests/integration/databaseV2FullSchema.test.ts`
- [x] T004 [US1] Migration `0012-shop-primary-keys.ts`, DBML revision 9 và hai manifest

## Phase 3: Mã nguồn (US2, US3)

- [x] T005 [US3] Viết test đỏ cho điều kiện lưu của từng model trong `api/tests/unit/databaseV2ShopScope.test.ts`, rồi thêm `shopKey()`
- [x] T006 [US2] Viết test đỏ rồi nêu shop khi tìm chi nhánh của voucher ở `voucher-claim-v2.repository.ts`

## Phase 4: Nâng cấp

- [x] T007 [US2] Nâng cấp một database revision 8 có 500.000 đơn, so dữ liệu và khóa ngoại, đo khóa cũ và khóa mới

## Phase 5: Polish

- [x] T008 Chạy toàn bộ test, cố tình làm sai để chắc test bắt được
- [x] T009 [P] ADR 0005, `docs/database.md`, `docs/database-v2/README.md`, `docs/platform/`, kiến trúc, `CHANGELOG.md`

## Dependencies & Execution Order

- T004 làm xanh T002 và T003.
- T005, T006 và T007 cần T004.
