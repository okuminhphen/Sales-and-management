# Tasks: Chủ shop đăng sản phẩm theo ngành và nhập tồn

**Input**: [spec.md](spec.md), [plan.md](plan.md), hợp đồng [product-api](../016-product-options/contracts/product-api.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `web/` là `apps/web/`, `form/` là `apps/web/src/components/ManageProducts/`.

## Phase 1: Đăng và sửa (US1, US2) 🎯 MVP

- [x] T001 [US1] Test rồi viết luật của form trong `form/productForm.ts`: đọc giá, lập SKU, đổi loại hàng, vị trí lỗi
- [x] T002 [US1] `web/src/services/storeProductService.ts` và form dựng từ hồ sơ
- [x] T003 [US2] Test rồi viết: lưu theo phiên bản, lỗi 409, bộ lựa chọn đã khóa, gửi lại riêng ảnh
- [x] T004 [US2] Giữ nội dung chưa lưu theo shop và tài khoản trong `web/src/utils/unsavedForm.ts`

## Phase 2: Tồn và danh sách (US3, US4)

- [x] T005 [US3] Hộp sửa tồn có khóa chống trùng, dùng ở form và trang Tồn kho
- [x] T006 [US4] Danh sách tìm, lọc và chia trang ở máy chủ
- [x] T007 [US3] Ẩn sửa tồn với nhân viên bán hàng

## Phase 3: Polish

- [x] T008 Bỏ cách lưu nhiều bước cũ cùng ba file test của nó
- [x] T009 Khai báo 11 token còn thiếu, thêm test chặn token chưa khai báo
- [x] T010 Đăng, mở lại và lưu cả 18 loại hàng với API thật
- [x] T011 Kiểm bàn phím, nền tối và 360, 768, 1440 px trên trình duyệt
- [x] T012 [P] `docs/specs/catalog.md`, `docs/architecture/frontend.md`, `docs/platform/todo.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- T002 cần T001. T003–T005 cần T002. T008 cần T003 và T006.
