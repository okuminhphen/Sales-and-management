# Tasks: Soạn trang và mở bán

**Input**: [spec.md](spec.md), [plan.md](plan.md), hợp đồng [storefront-http](contracts/storefront-http.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `web/` là `apps/web/src/`, `api/` là `apps/api/`.

## Phase 1: API (US1, US2, US3, US4)

- [x] T001 [US2] Nháp phiên bản 2, mã nhóm và sản phẩm phải thuộc shop, test trong `api/tests/integration/storefrontPublish.test.ts`
- [x] T002 [US1] Danh sách việc cần làm, mở bán trong một transaction, gửi lại không làm hai lần
- [x] T003 [US3] Khôi phục thành nháp mới, xem một bản đã lưu
- [x] T004 [US4] Ngừng bán, tạm ngưng và khôi phục shop có lý do

## Phase 2: Web

- [x] T005 [US2] Trang xem thử ở `/stores/:storeId/preview` dùng phiên của Studio, test `apps/web/tests/unit/shop/shopPreview.test.tsx`
- [x] T006 [US2] Soạn theo khối, giữ nội dung chưa lưu, xử lý hai tab, test `apps/web/tests/unit/studioEditor.test.tsx`
- [x] T007 [US1] Mở bán, ngừng bán, việc cần làm có đường dẫn tới chỗ sửa
- [x] T008 [US3] Các bản đã lưu, xem và dùng lại

## Phase 3: Polish

- [x] T010 [US1] Chi nhánh có mục **Khách nhận hàng tại đây**, vì đó là một điều kiện mở bán, test `apps/web/tests/unit/admin-operations/branchManager.test.tsx`
- [x] T009 Tạo shop mới rồi mở bán trên trình duyệt với API và PostgreSQL thật, tài liệu

## Dependencies & Execution Order

- T005 tới T008 cần T001 tới T004.
