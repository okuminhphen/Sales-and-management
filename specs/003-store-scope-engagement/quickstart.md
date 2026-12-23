# Quickstart: Kiểm chứng T07e

Dựng PostgreSQL tạm và biến môi trường theo [quickstart của T07c](../001-store-scope-orders/quickstart.md#1-postgresql-tạm).
Lệnh chạy từ `apps/api`.

## 1. Test hai shop

```bash
npx vitest run tests/integration/storeScopeEngagement.test.ts
```

## 2. Không hỏng phần cũ

```bash
npm run typecheck
npx vitest run tests/unit
npx vitest run tests/integration --no-file-parallelism
```

## 3. Kiểm từng chỗ gắn shop

Trên một bản sao mã nguồn, lần lượt vô hiệu từng `store_id = ?` và đổi từng giá trị shop thành `"1"` (`happyshop`), rồi chạy lại bước 1. Test phải đỏ.
Chỗ nào vẫn xanh thì siết test hoặc ghi lý do vào [research R5](research.md).
