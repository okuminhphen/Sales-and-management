# Implementation Plan: Lệnh ghi nào cũng phải nêu shop

**Branch**: `feat/store-scope-required` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

Migration 0009 bỏ giá trị mặc định của `store_id` ở 42 bảng, schema lên revision 6. `shopScope()` bỏ `defaultValue`, và kiểu của lệnh tạo bản ghi
buộc có `storeId`. Mã chạy thật đã truyền shop từ T07 và T08, nên phần lớn thay đổi nằm ở dữ liệu thử.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, Python cho test của AI service

**Primary Dependencies**: Sequelize, Umzug, `pg`

**Storage**: PostgreSQL 17, schema revision 6 (migration 0009)

**Testing**: Vitest và pytest với PostgreSQL thật. Nâng cấp thử một database revision 5 có dữ liệu hai shop

**Target Platform**: Container Linux

**Project Type**: `apps/api`, `apps/ai-service` trong monorepo

**Performance Goals**: Migration chỉ sửa danh mục hệ thống của PostgreSQL, không ghi lại bảng

**Constraints**: Không sửa migration đã duyệt. API cũ không chạy được với schema mới, vì cổng khởi động đòi đúng danh sách migration

**Scale/Scope**: 1 migration, 7 file nguồn, khoảng 40 file test

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. DB từ chối lệnh ghi thiếu shop |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không đổi luồng tiền và kho |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt. Quên shop thì lỗi, không đoán |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/database/v2/migrations/0009-store-scope-required.ts   bỏ mặc định
apps/api/src/database/v2/persistence.ts                            shopScope()
apps/api/src/modules/*/persistence/*.models.ts, *.model-types.ts   kiểu của lệnh tạo bản ghi
docs/database-v2/                                                  DBML và hai manifest
apps/api/tests/, apps/ai-service/tests/                            dữ liệu thử nêu shop
```

**Structure Decision**: Không có `contracts/` vì HTTP và event giữ nguyên. Thay đổi về dữ liệu nằm trong [data-model.md](data-model.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
