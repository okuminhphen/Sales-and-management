# Implementation Plan: Tạo shop có sẵn danh mục theo ngành

**Branch**: `feat/store-create` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Migration 0010 thêm biểu mẫu hàng cho danh mục và cho nhóm gợi ý, schema lên revision 7. Lệnh tạo shop ghi thêm danh mục trong cùng giao dịch và trả địa chỉ.
Danh sách shop có thêm shop đang làm nhân viên kèm vai trò. Studio hiện vai trò và chỉ cho chủ shop mở bản nháp.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, React 19

**Primary Dependencies**: Express, Sequelize, Umzug, Zod

**Storage**: PostgreSQL 17, schema revision 7 (migration 0010)

**Testing**: Vitest với PostgreSQL thật, Testing Library cho Studio. Thử nâng cấp một database revision 6 có danh mục ở hai shop

**Target Platform**: Container Linux

**Project Type**: `apps/api`, `apps/web` trong monorepo

**Performance Goals**: Tạo shop thêm một lệnh ghi. Danh sách shop vẫn là một truy vấn

**Constraints**: Không sửa migration đã duyệt. `GET /industries` và nháp phiên bản 1 giữ nguyên

**Scale/Scope**: 1 migration, 6 file nguồn, khoảng 25 file test thêm cột vào dữ liệu thử

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Danh mục mang mã shop vừa tạo, có test hai shop |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không tạo tồn kho, không đụng tiền |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Module `stores` gọi hàm ghi của `catalog`, không tự ghi bảng danh mục |
| V. An toàn theo mặc định | Đạt | Đạt. Danh sách không cấp quyền, cổng quản trị vẫn kiểm |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/database/v2/migrations/0010-category-profile.ts          cột và manifest
apps/api/src/modules/catalog/persistence/catalog.models.ts            cột trong model
apps/api/src/modules/catalog/persistence/catalog-category-command-v2.repository.ts   danh mục ban đầu, biểu mẫu của nhóm tự thêm
apps/api/src/modules/stores/application/studio.contract.ts            manifest có biểu mẫu
apps/api/src/modules/stores/persistence/studio.repository.ts          tạo shop, danh sách shop
apps/web/src/pages/StoreStudio/, apps/web/src/services/storeStudio.ts vai trò trên Studio
docs/database-v2/                                                     DBML và hai manifest
```

**Structure Decision**: Hợp đồng HTTP nằm trong [contracts/stores-http.md](contracts/stores-http.md), thay đổi dữ liệu trong [data-model.md](data-model.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
