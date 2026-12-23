# Tasks: Đánh giá, yêu thích, hội thoại và thông báo tách theo từng shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts](contracts/repository-ports.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `src/` và `tests/` nằm trong `apps/api/`.

## Phase 1: User Story 1 - Thông báo và hội thoại (P1) 🎯 MVP

- [x] T001 [US1] Viết test đỏ cho thông báo của một tài khoản ở hai shop trong `tests/integration/storeScopeEngagement.test.ts`
- [x] T002 [US1] Viết test đỏ cho mở hội thoại, gửi tin, đọc lịch sử và xin gặp nhân viên ở hai shop trong cùng file
- [x] T003 [US1] Lọc theo shop trong `src/modules/communication-ai/{application/notification-v2.service.ts,persistence/notification-v2.repository.ts}`
- [x] T004 [US1] Lọc và ghi shop trong `src/modules/communication-ai/{application,persistence}/conversation-*.ts`

**Checkpoint**: Test US1 xanh

## Phase 2: User Story 2 - Đánh giá (P1)

- [x] T005 [US2] Viết test đỏ cho đánh giá, danh sách công khai và đánh giá của mình trong `tests/integration/storeScopeEngagement.test.ts`
- [x] T006 [US2] Lọc và ghi shop trong `src/modules/review/{application,persistence}/*.ts`
- [x] T007 [US2] Nối shop vào route công khai trong `src/modules/review/interfaces/http/*.ts` và `src/routes/catalog-commerce-v2.ts`, kiểm trường hợp tra shop lỗi

## Phase 3: User Story 3 - Yêu thích và lượt xem (P2)

- [x] T008 [US3] Viết test đỏ cho lượt xem, yêu thích và danh sách ở hai shop trong `tests/integration/storeScopeEngagement.test.ts`
- [x] T009 [US3] Lọc và ghi shop trong `src/modules/communication-ai/{application,persistence}/{behavior,favorites}-v2.*.ts`

## Phase 4: Polish

- [x] T010 Đổi test cũ theo chữ ký mới, không giảm điều kiện kiểm
- [x] T011 Chạy `quickstart.md` mục 2: typecheck, unit, integration
- [x] T012 Chạy `quickstart.md` mục 3 và ghi kết quả vào `research.md` mục R5
- [x] T013 [P] Cập nhật `docs/platform/todo.md`, `docs/architecture/backend.md`, `docs/adr/0003-multi-store-platform.md`, `docs/quality/security.md`, `docs/specs/{engagement,conversation}.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- Trong mỗi story, test đỏ trước rồi mới sửa code.
- Ba story không dùng chung file nguồn. Chúng dùng chung một file test nên viết lần lượt.
