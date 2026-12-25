# Tasks: Bỏ dữ liệu và API theo cỡ

**Input**: [spec.md](spec.md), [plan.md](plan.md), hợp đồng [stock-api](contracts/stock-api.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `web/` là `apps/web/src/`, `api/` là `apps/api/`.

## Phase 1: Một cách ghi và đọc sản phẩm (US2)

- [x] T001 [US2] Chuyển sự kiện và phiên bản sản phẩm sang `product-events.ts`, bỏ service, repository và route theo cỡ
- [x] T002 [US2] Chuyển dữ liệu mẫu của test sang form sản phẩm hiện tại. Quy tắc cũ còn dùng được giữ trong `catalogV2Http.test.ts` và `storeScopeCatalog.test.ts`
- [x] T003 [US2] Test rồi viết migration 0015 trong `api/tests/integration/dropSizesMigration.test.ts`: giữ đủ SKU, dừng khi có SKU sẽ mất cỡ

## Phase 2: Kho nêu đúng SKU (US1)

- [x] T004 [US1] Tồn kho, yêu cầu nhập hàng và phiếu chuyển trả `choices`, giá theo SKU
- [x] T005 [US1] Bốn màn hình kho dùng chung `web/utils/choices.ts`. Chi tiết yêu cầu hiện tên hàng thay cho mã số
- [x] T006 [P] Bỏ màn hình Kích thước, đổi `cartProductSizeId` thành `cartItemId`
- [x] T007 [P] Bỏ `sizeId` khỏi hợp đồng tìm kiếm của AI

## Phase 3: Polish

- [x] T008 Schema revision 12, manifest, DBML và tài liệu

## Dependencies & Execution Order

- T003 cần T001 và T002. T005 cần T004. T008 cần T003.
