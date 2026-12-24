# Tasks: AI chỉ dùng dữ liệu của một shop

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts](contracts/ai-internal-http.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `ai/` là `apps/ai-service/`, `api/` là `apps/api/`.

## Phase 1: User Story 1 - Chat và gợi ý trong một shop (P1) 🎯 MVP

- [x] T001 [US1] Viết test đỏ cho hai shop trong `ai/tests/{test_store_scope,test_store_scope_integration,test_api}.py`
- [x] T002 [US1] Viết test đỏ cho API gửi shop trong `api/tests/integration/{chatbotRoutes,recommendationProxyRoutes}.test.ts`
- [x] T003 [US1] Bắt buộc `store_id` ở `ai/app/application/{ports,recommendations,chat}.py`, `ai/app/infrastructure/*`, `ai/app/api/routes.py`
- [x] T004 [US1] Xác định và gửi shop trong `api/src/modules/chatbot/` và `api/src/routes/api-v2.ts`

## Phase 2: User Story 2 - Hành vi khách theo shop (P1)

- [x] T005 [US2] Viết test đỏ một tài khoản ở hai shop trong `ai/tests/test_store_scope_integration.py`
- [x] T006 [US2] Lọc hồ sơ khách theo shop trong `ai/app/infrastructure/postgres_repository.py`

## Phase 3: User Story 3 - Chỉ mục (P1)

- [x] T007 [US3] Viết test đỏ cho thông báo trùng, muộn, hỏng, sai shop trong `ai/tests/test_catalog_index.py`
- [x] T008 [US3] Thêm `ai/app/application/catalog_index.py`, dùng trong `ai/app/scripts/{consume_catalog_events,sync_catalog}.py`
- [x] T009 [US3] Test với Qdrant và RabbitMQ thật trong `ai/tests/test_catalog_index_infrastructure.py`

## Phase 4: Polish

- [x] T010 Chạy hết `quickstart.md`, cố tình làm sai để chắc test bắt được
- [x] T011 [P] Cập nhật tài liệu kiến trúc AI, spec chatbot, endpoints, runbook, bảo mật, `docs/platform/todo.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- US1 trước, vì US2 và US3 dùng cùng repository và kho vector.
- US2 và US3 độc lập với nhau.
