# Tasks: Kết nối realtime trong một shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts](contracts/socket.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`, `web/` là `apps/web/`.

## Phase 1: User Story 1 - Đúng shop (P1) 🎯 MVP

- [x] T001 [US1] Viết test đỏ cho một tài khoản ở hai shop trong `api/tests/integration/storeScopeRealtime.test.ts`
- [x] T002 [US1] Gắn shop vào kết nối, phòng, truy vấn và hàm phát tin trong `api/src/socket-v2.ts` và `conversation-message-v2.service.ts`

## Phase 2: User Story 2 - Ngắt khi mất quyền (P1)

- [x] T003 [US2] Viết test đỏ cho khóa tài khoản, ngừng hồ sơ, nghỉ việc, đổi chủ, hết phiên và database lỗi trong cùng file test
- [x] T004 [US2] Kiểm định kỳ và ngắt trong `api/src/socket-v2.ts`

## Phase 3: User Story 3 - Web (P2)

- [x] T005 [US3] Viết test đỏ trong `web/tests/unit/chatServerDisconnect.test.tsx`
- [x] T006 [US3] Nối lại hoặc báo cho khách trong `web/src/components/ChatRealTime/ChatRealTime.tsx`

## Phase 4: Polish

- [x] T007 Chạy `quickstart.md`, thử hai API replica với Redis, cố tình làm sai để chắc test bắt được
- [x] T008 [P] Cập nhật API conventions, spec hội thoại, bảo mật, kiến trúc, runbook, triển khai, ADR 0003, `docs/platform/todo.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- US1 trước, vì US2 so sánh quyền đã gắn vào kết nối.
- US3 chỉ cần hợp đồng ở [contracts](contracts/socket.md).
