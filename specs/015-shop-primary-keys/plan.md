# Implementation Plan: Mỗi bản ghi của shop được nhận diện cùng với shop

**Branch**: `feat/shop-primary-keys` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Migration 0012 đổi khóa chính của 44 bảng thuộc shop sang dạng mở đầu bằng `store_id`. Schema lên revision 9. Model Sequelize của các bảng này có thêm shop trong khóa.
HTTP, sự kiện và giao diện giữ nguyên. Lý do nằm ở [ADR-0005](../../docs/adr/0005-shop-primary-keys.md).

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24

**Primary Dependencies**: Sequelize, Umzug, `pg`

**Storage**: PostgreSQL 17, schema revision 9 (migration 0012)

**Testing**: Vitest với PostgreSQL thật. Đo khóa cũ và khóa mới trên hai bản sao của cùng dữ liệu 500.000 đơn

**Target Platform**: Container Linux

**Project Type**: `apps/api` trong monorepo

**Performance Goals**: Đọc và ghi không chậm hơn khóa cũ

**Constraints**: Không sửa migration đã duyệt. API cũ không chạy được với schema mới, vì cổng khởi động đòi đúng danh sách migration

**Scale/Scope**: 1 migration, 44 bảng, 44 model, 1 câu truy vấn, 4 file test

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt, chặt hơn. Lưu một bản ghi luôn kèm shop |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không đổi luồng tiền và kho |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt. Migration chạy trong một giao dịch, lỗi thì hoàn lại |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Có ADR và mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/database/v2/migrations/0012-shop-primary-keys.ts        đổi khóa, dựng lại khóa ngoại
apps/api/src/database/v2/persistence.ts                              shopKey() cho mọi model thuộc shop
apps/api/src/modules/*/persistence/*.models.ts                       dùng shopKey()
apps/api/src/modules/commerce/persistence/voucher-claim-v2.repository.ts  tìm chi nhánh của voucher có nêu shop
apps/api/tests/integration/multiStoreSchema.test.ts                  dạng khóa, số duy nhất, không index thừa
apps/api/tests/integration/databaseV2FullSchema.test.ts              DBML khớp khóa thật
apps/api/tests/unit/databaseV2ShopScope.test.ts                      điều kiện lưu của từng model
docs/database-v2/, docs/platform/target-schema.dbml                  DBML và hai manifest
```

**Structure Decision**: Không có `contracts/` vì HTTP và event giữ nguyên. Khóa cũ và mới nằm trong [data-model.md](data-model.md), số đo nằm trong [research.md](research.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
