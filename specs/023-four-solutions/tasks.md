# Tasks: Đủ bốn giải pháp

**Input**: [spec.md](spec.md), [plan.md](plan.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `web/` là `apps/web/src/`, `api/` là `apps/api/`.

- [x] T001 [US2] Lọc danh sách theo loại hàng, bảo hành 0 tháng khác với không khai, test trong `api/tests/integration/storeProducts.test.ts`
- [x] T002 [US1] `selfTransport` trong khai báo loại hàng, test trong `api/tests/unit/productSpec.test.ts`
- [x] T003 [US3] Khối tìm nhanh có nhóm hàng, dữ liệu mẫu trong `contracts/storefront-config.v2.json`
- [x] T004 [US3] C7: hai shop bán cùng mã không ảnh hưởng nhau
- [x] T005 [US1] Khối điểm nhận và thông tin tự nhận hàng ở trang sản phẩm
- [x] T006 [US2] Khối so sánh
- [x] T007 [US3] Màn hình soạn trang cho chọn hai khối mới và nhóm của khối tìm nhanh
- [x] T008 F1 trên cả bốn giải pháp, ảnh hỏng, hết hàng, màn hình 360 px, tài liệu

## Dependencies & Execution Order

- T005 tới T007 cần T001 tới T003. T008 làm sau cùng.
