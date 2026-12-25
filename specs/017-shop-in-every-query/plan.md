# Implementation Plan: Mỗi câu truy vấn nêu shop của dữ liệu

**Branch**: `feat/shop-in-every-query` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Thêm shop vào 217 câu của API và ba câu của AI service. Test tích hợp chặn câu mới còn thiếu. Migration 0014 bỏ 42 unique chỉ có `id` và đổi index của hàng đợi sự kiện. Schema lên revision 11.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, Python 3.12

**Primary Dependencies**: Sequelize, Umzug, SQLAlchemy. Không thêm thư viện

**Storage**: PostgreSQL 17, schema revision 11 (migration 0014)

**Testing**: Vitest và pytest với PostgreSQL thật

**Project Type**: `apps/api` và `apps/ai-service` trong monorepo

**Constraints**: Không sửa migration đã duyệt. Giữ hợp đồng HTTP và sự kiện

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt, có thêm kiểm tra tự động |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không đổi thứ tự khóa và giao dịch |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Worker truyền shop của sự kiện qua port |
| V. An toàn theo mặc định | Đạt | Đạt. Câu đọc mọi shop phải ghi lý do |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Project Structure

```text
apps/api/tests/integration/support/shopScopeOfSql.ts    tìm bảng chưa nêu shop trong một câu SQL
apps/api/tests/integration/support/shopScope.setup.ts   chạy cùng mọi test tích hợp, làm đỏ test
apps/api/tests/unit/shopScopeOfSql.test.ts              các dạng câu đúng và sai
apps/ai-service/tests/test_shop_in_every_statement.py   cùng quy tắc cho AI service
apps/api/src/modules/*/persistence/                     câu truy vấn nêu shop
apps/api/src/database/v2/migrations/0014-shop-in-every-query.ts
```

**Structure Decision**: Không có `contracts/` vì HTTP và sự kiện giữ nguyên. Lý do từng lựa chọn nằm trong [research.md](research.md).

## Complexity Tracking

Bộ đọc SQL trong test là mã mới. Nó chỉ nhận ra bảng, tên tắt và phép so sánh `store_id`, không phải bộ phân tích SQL đầy đủ. Cách này thay cho việc thêm một thư viện.
