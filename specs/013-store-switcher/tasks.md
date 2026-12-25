# Tasks: Chọn, chuyển và tạo shop trên web

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts/browser-session.md](contracts/browser-session.md)

Test viết trước và phải đỏ đúng lý do. `[P]` là làm song song được.

## Phase 1: User Story 1 - Chuyển shop (P1)

- [x] T001 Test token của danh sách ở cổng quản trị trong `apps/api/tests/integration/storeScopeAdmin.test.ts` (giả định của R1)
- [x] T002 [P] Test và vai trò khách cho chủ HappyShop trong `storeAccess.test.ts`, `claim-store.ts`
- [x] T003 Test mở shop, mất quyền, shop khác, mất mạng, đọc lại danh sách trong `apps/web/tests/unit/storePortfolio.test.tsx`
- [x] T004 Mở shop bằng phiên đang có, trạng thái của danh sách
- [x] T005 Test và giao diện đầu trang quản trị: tên, địa chỉ, Đổi cửa hàng trong `apps/web/tests/unit/shop/storeSwitcher.test.tsx`

## Phase 2: User Story 2 - Tạo shop (P1)

- [x] T006 Test thẻ ngành, lỗi từng ô, trùng địa chỉ, địa chỉ dành riêng, chưa có shop
- [x] T007 Form tạo với thẻ ngành và lỗi tại ô

## Phase 3: User Story 3 - Tiếp tục sau đăng nhập (P2)

- [x] T008 Test toàn bộ `App`: hết phiên lúc tạo, đăng nhập lại, đổi tài khoản, tải lại trang trong `apps/web/tests/unit/shop/storeStudioSession.test.tsx`
- [x] T009 Giữ nội dung form theo tài khoản và tab
- [x] T010 Test và quay lại đúng màn hình quản trị, lý do bị đăng xuất, đường về danh sách
- [x] T011 Địa chỉ sai và bản nháp không thuộc tài khoản

## Phase 4: Hoàn tất

- [x] T016 Test và đóng mọi shop mở bằng cùng lần đăng nhập khi đăng xuất, trong `storeSwitcher.test.tsx`, `storeStudioSession.test.tsx`, `store.ts` (tìm ra khi rà lại)
- [x] T012 Cố tình làm sai từng quy tắc mới và kiểm test bắt được
- [x] T013 Xem trên trình duyệt ở 1280 và 375, chỉ dùng bàn phím
- [x] T014 Toàn bộ test web, API, typecheck, build, kiểm liên kết tài liệu
- [x] T015 Cập nhật tài liệu sống, `CHANGELOG.md`, todo T11 và trạng thái spec
