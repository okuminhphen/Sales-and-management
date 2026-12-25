# Tasks: Chủ shop cấp quyền nhân viên

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts](contracts/staff-grants.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`, `web/` là `apps/web/`.

## Phase 1: API (US1, US2, US3) 🎯 MVP

- [x] T001 [US1] Viết test đỏ cho route và quy tắc với repository giả trong `api/tests/unit/staffGrants.test.ts`
- [x] T002 [US1] [US2] [US3] Viết test đỏ với hai shop trên PostgreSQL trong `api/tests/integration/staffGrants.test.ts`
- [x] T003 [US1] Viết test đỏ cho bộ quyền trong `api/tests/integration/databaseV2Seed.test.ts`, rồi sửa `api/src/database/v2/seed.ts`
- [x] T004 [US1] [US2] Đọc và thay quyền trong `api/src/modules/identity-access/`
- [x] T005 [US2] Xóa quyền khi gỡ hoặc đổi tài khoản
- [x] T006 [US3] Liên kết bằng email

## Phase 2: Web (US1, US2, US3)

- [x] T007 [US1] Viết test đỏ cho menu, đơn theo chi nhánh, hợp đồng và màn hình trong `web/tests/unit/`
- [x] T008 [US1] Menu và trang đầu cho nhân viên bán hàng và kho
- [x] T009 [US1] [US2] Chọn vai trò trong hồ sơ nhân viên
- [x] T010 [US3] Liên kết tài khoản bằng email

## Phase 3: Polish

- [x] T011 Chạy `quickstart.md` trên trình duyệt với hai shop, cố tình làm sai để chắc test bắt được
- [x] T012 [P] Cập nhật vai trò và phân quyền, endpoints, spec nền tảng, ADR 0003, `docs/platform/todo.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- Phase 1 trước, vì web cần hai route mới.
- T007 chỉ cần hợp đồng ở [contracts](contracts/staff-grants.md).
