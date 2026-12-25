# Implementation Plan: Danh sách đơn và sản phẩm mở nhanh ở shop lớn

**Branch**: `feat/list-indexes` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Migration 0011 thay bốn index của `orders` và `products` bằng bốn index có đúng điều kiện và thứ tự của từng danh sách. Schema lên revision 8. Câu gợi ý sản phẩm
của AI service nêu thêm shop để dùng được index mới. HTTP, sự kiện và giao diện giữ nguyên.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, Python 3.12 cho AI service

**Primary Dependencies**: Sequelize, Umzug, `pg`

**Storage**: PostgreSQL 17, schema revision 8 (migration 0011)

**Testing**: Vitest với PostgreSQL thật. Đo đọc và ghi trên 500.000 đơn. Nâng cấp thử một database revision 7 có dữ liệu

**Target Platform**: Container Linux

**Project Type**: `apps/api`, `apps/ai-service` trong monorepo

**Performance Goals**: Trang đầu và trang 100 dưới 5 ms ở shop 300.000 đơn. Lượng ghi tăng không quá 10%

**Constraints**: Không sửa migration đã duyệt. API cũ không chạy được với schema mới, vì cổng khởi động đòi đúng danh sách migration

**Scale/Scope**: 1 migration, 4 index, 1 câu truy vấn, 3 file test

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Mọi index mở đầu bằng `store_id` |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không đổi luồng tiền và kho |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt. Migration chạy trong một giao dịch, lỗi thì hoàn lại |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/database/v2/migrations/0011-shop-list-indexes.ts   thay bốn index
apps/api/tests/integration/storeListIndexes.test.ts             kế hoạch của từng danh sách
apps/api/tests/integration/databaseV2FullSchema.test.ts         DBML khớp index thật
apps/ai-service/app/infrastructure/postgres_repository.py       câu gợi ý nêu thêm shop
docs/database-v2/                                               DBML và hai manifest
```

**Structure Decision**: Không có `contracts/` vì HTTP và event giữ nguyên. Index cũ và mới nằm trong [data-model.md](data-model.md), số đo nằm trong [research.md](research.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
