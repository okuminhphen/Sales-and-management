# Quickstart: Kiểm chứng T08a

Dựng PostgreSQL tạm và biến môi trường theo [quickstart của T07c](../001-store-scope-orders/quickstart.md#1-postgresql-tạm).
Lệnh chạy từ `apps/api`.

## 1. Test hai shop

```bash
npx vitest run tests/integration/storeScopeEvents.test.ts
```

## 2. Không hỏng phần cũ

```bash
npm run typecheck
npx vitest run tests/unit
npx vitest run tests/integration --no-file-parallelism
```

## 3. Gửi qua RabbitMQ thật

Chạy RabbitMQ tạm, tạo hàng đợi `ai.catalog-indexer` gắn với `catalog.product.*` rồi chạy worker `run-outbox-publisher-v2.ts`.
Tin trong hàng đợi phải có `storeId`. Sự kiện `commerce.order.*` phải còn `attempts = 0`.
