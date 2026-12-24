# Tasks: Trang mua hàng theo shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts](contracts/shop-address.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`, `web/` là `apps/web/`, `ai/` là `apps/ai-service/`.

## Phase 1: User Story 1 - Đúng shop của địa chỉ (P1) 🎯 MVP

- [x] T001 [US1] Viết test đỏ cho API với hai shop trong `api/tests/integration/storeScopeWeb.test.ts`
- [x] T002 [US1] Tìm shop đang mở và middleware đường dẫn trong `api/src/modules/stores/`, gắn route trong `api/src/routes/api-v2.ts`
- [x] T003 [US1] Hàm lấy shop và lớp xác thực dùng shop của `request` trong các route công khai và `v2-auth.middleware.ts`
- [x] T004 [US1] Trang quay về sau VNPay trong `api/src/routes/payment-v2.ts`
- [x] T005 [US1] Viết test đỏ cho web trong `web/tests/unit/shop/`
- [x] T006 [US1] Shop của địa chỉ, `basename`, đường dẫn API, Socket.IO và trang không tìm thấy trong `web/src/`

## Phase 2: User Story 2 - Một tài khoản, nhiều shop (P1)

- [x] T007 [US2] Viết test đỏ cho đăng nhập lần đầu, sai mật khẩu, hồ sơ bị ngừng và đăng nhập cùng lúc trong `api/tests/integration/storeScopeWeb.test.ts`
- [x] T008 [US2] Tạo hồ sơ ở lần đăng nhập đầu trong `customer-auth-v2.service.ts` và repository
- [x] T009 [US2] Tách khóa phiên và giỏ theo shop trong `web/src/`, test trước

## Phase 3: User Story 3 - Tên của shop (P2)

- [x] T010 [US3] Test rồi thay tên và nội dung HappyShop trên trang mua hàng của shop khác trong `web/src/`
- [x] T011 [US3] Test rồi đưa tên shop vào lời dẫn trợ lý trong `ai/app/`

## Phase 4: Polish

- [x] T012 Chạy `quickstart.md` trên trình duyệt với hai shop, cố tình làm sai để chắc test bắt được
- [x] T013 [P] Cập nhật API conventions, kiến trúc, spec, bảo mật, triển khai, ADR 0003, `docs/platform/todo.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- US1 trước, vì US2 và US3 cần biết shop của trang.
- T005 và T006 chỉ cần hợp đồng ở [contracts](contracts/shop-address.md).
