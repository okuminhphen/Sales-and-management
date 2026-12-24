# Quickstart: Kiểm chứng T08b

Dựng PostgreSQL tạm và biến môi trường theo [quickstart của T07c](../001-store-scope-orders/quickstart.md#1-postgresql-tạm), rồi chạy migration.

## 1. AI service

Từ `apps/ai-service`, đã cài `pip install -e ".[dev]"`:

```bash
ruff check .
mypy app
pytest
RUN_DATABASE_V2_TESTS=true pytest tests/test_store_scope_integration.py tests/test_postgres_repository_integration.py
```

## 2. API

Từ `apps/api`:

```bash
npm run typecheck
npx vitest run tests/unit
npx vitest run tests/integration/chatbotRoutes.test.ts tests/integration/recommendationProxyRoutes.test.ts
```

## 3. Qdrant và RabbitMQ thật

Đặt `QDRANT_TEST_URL` và `RABBITMQ_TEST_URL` tới container tạm rồi chạy `pytest tests/test_catalog_index_infrastructure.py`.
Test tự tạo và xóa collection, hàng đợi có tên ngẫu nhiên.
