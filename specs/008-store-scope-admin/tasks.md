# Tasks: Khu quản trị theo shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts](contracts/admin-address.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`, `web/` là `apps/web/`.

## Phase 1: API (US1, US2, US3) 🎯 MVP

- [x] T001 [US3] Viết test đỏ cho cổng với route giả trong `api/tests/unit/storeAdminRouter.test.ts`
- [x] T002 [US1] [US2] [US3] Viết test đỏ với hai shop nháp trong `api/tests/integration/storeScopeAdmin.test.ts`
- [x] T003 [US3] Cổng và `GET /stores/:storeId` trong `api/src/modules/stores/`, gắn vào `api/src/routes/api-v2.ts`
- [x] T004 [US2] Dùng lại quyền đã phân giải trong `v2-auth.middleware.ts`, test trước trong `v2AuthMiddleware.test.ts`

## Phase 2: Web (US1, US2)

- [x] T005 [US1] Viết test đỏ cho địa chỉ, khóa phiên và màn hình trong `web/tests/unit/shop/`
- [x] T006 [US1] Địa chỉ `/stores/{storeId}`, đường dẫn API và khóa theo shop trong `web/src/`
- [x] T007 [US1] Tên shop ở đầu trang, thanh bên, tiêu đề và trang đăng nhập
- [x] T008 [US2] Vai trò chưa có màn hình, phiên hết hạn và lỗi mạng trong `AdminLayout.tsx`
- [x] T009 [US1] Liên kết từ danh sách cửa hàng trong `StoreStudio.tsx`

## Phase 3: Polish

- [x] T010 Chạy `quickstart.md` trên trình duyệt với hai shop, cố tình làm sai để chắc test bắt được
- [x] T011 [P] Cập nhật API conventions, endpoints, kiến trúc, spec, bảo mật, ADR 0003, `docs/platform/todo.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- Phase 1 trước, vì web cần cổng và hồ sơ của shop.
- T005 chỉ cần hợp đồng ở [contracts](contracts/admin-address.md).
