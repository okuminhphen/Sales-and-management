# Quickstart: Kiểm chứng T07c

Cần Docker và `npm ci`. Lệnh bash chạy từ `apps/api`. Database phải có hậu tố `_test`.

## 1. PostgreSQL tạm

```bash
docker run -d --name t07c-pg -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -e POSTGRES_DB=t07c_test \
  -p 127.0.0.1:55432:5432 --tmpfs /var/lib/postgresql/data postgres:17
export NODE_ENV=test RUN_DATABASE_V2_TESTS=true V2_MIGRATIONS_ENABLED=true V2_STORE_STUDIO_ENABLED=true
export DATABASE_HOST=127.0.0.1 DATABASE_PORT=55432 DATABASE_USER=app DATABASE_PASSWORD=app
export DATABASE_NAME=t07c_test V2_MIGRATIONS_TARGET_DATABASE=t07c_test
```

`SUPER_ADMIN_EMAIL` và `SUPER_ADMIN_PASSWORD` cần giá trị thử bất kỳ, như trong `.github/workflows/ci.yml`.

## 2. Test hai shop

```bash
npx vitest run tests/integration/storeScopeOrders.test.ts
```

Kết quả mong đợi: mọi test đạt. Các test này bao [SC-001 đến SC-003](spec.md#success-criteria-mandatory).

## 3. Không hỏng phần cũ

```bash
npm run typecheck
npx vitest run tests/unit
npx vitest run tests/integration --no-file-parallelism
```

Kết quả mong đợi: không lỗi. Bốn test cần Redis bị bỏ qua khi không bật `RUN_INFRASTRUCTURE_TESTS`.

## 4. Kiểm từng điều kiện lọc

Trên một bản sao mã nguồn, bỏ lần lượt từng `store_id = ?` mới thêm rồi chạy lại bước 2. Test phải đỏ.
Điều kiện nào vẫn xanh thì siết test hoặc ghi lý do vào [research R6](research.md).

## 5. Dọn

```bash
docker rm -f t07c-pg
```
