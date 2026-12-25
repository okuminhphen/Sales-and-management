# Tasks: Sản phẩm có lựa chọn theo ngành, giá theo SKU và điểm nhận có tồn

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/product-api.md](contracts/product-api.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`.

## Phase 1: Dữ liệu (US1, US3)

- [x] T001 [US1] Viết test đỏ cho lựa chọn, tổ hợp và giá trong `api/tests/integration/multiStoreSchema.test.ts`
- [x] T002 [US1] Migration `0013-product-options.ts`, DBML revision 10, hai manifest và model
- [x] T003 [US3] Giỏ, thanh toán, đơn, kho và phiếu chuyển đọc lựa chọn thay cho cỡ
- [x] T004 [US1] Form cũ ghi cỡ như một lựa chọn và tăng phiên bản sản phẩm
- [x] T005 [US3] Nâng cấp database revision 9 có dữ liệu hai shop, so SKU, cỡ và dòng đơn

## Phase 2: API (US1, US2, US4)

- [x] T006 Viết test đỏ C1, C2, C3, C4, C6 qua HTTP trong `api/tests/integration/storeProducts.test.ts`
- [x] T007 [US1] Đọc hồ sơ, danh sách, đọc và lưu sản phẩm cho người quản lý
- [x] T008 [US2] Danh sách và chi tiết công khai, bộ lọc theo hồ sơ
- [x] T009 [P] [US4] `POST /stock-adjustments` và `pickupEnabled` của chi nhánh

## Phase 3: Polish

- [x] T010 Đo danh sách trên shop 20.000 sản phẩm
- [x] T011 Chạy toàn bộ test, cố tình làm sai mười hai chỗ để chắc test bắt được
- [x] T012 [P] `docs/database.md`, `docs/database-v2/README.md`, `docs/platform/`, kiến trúc, `CHANGELOG.md`

## Dependencies & Execution Order

- T002 làm xanh T001. T003 và T004 cần T002.
- T007, T008 và T009 làm xanh T006.
