# Implementation Plan: Khách hàng và đơn hàng tách theo từng shop

**Branch**: `feat/store-scope-orders` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Truyền `StoreScope` vào mọi hàm repository của khách hàng, giỏ, voucher, đơn và giữ hàng cho đơn, theo cách T07a và T07b đã làm.
Service truyền access context, vì context được phân giải cho đúng một shop. Địa chỉ công khai không có shop dùng resolver của `happyshop`.
Worker hết hạn quét mọi shop, nhưng mỗi lần nhả chạy trong phạm vi shop của lượt giữ đó. Không đổi schema, HTTP hay giao diện.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24 (tối thiểu 22)

**Primary Dependencies**: Express, Sequelize, `pg`, Zod

**Storage**: PostgreSQL 17, schema revision 5 (migration 0008)

**Testing**: Vitest, Supertest, PostgreSQL thật trên database `_test`

**Target Platform**: API và worker chạy trong container Linux, phát triển trên Windows

**Project Type**: Web service trong monorepo (`apps/api`)

**Performance Goals**: Không thêm truy vấn cho mỗi request có đăng nhập. Mọi điều kiện mới dùng được chỉ mục `(store_id, …)` hoặc khóa chính

**Constraints**: Giữ nguyên HTTP contract, thứ tự khóa và cách thử lại khi deadlock

**Scale/Scope**: Khoảng 25 file nguồn trong `commerce`, `identity-access`, `inventory-transfer` và 4 file ghép route

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. Client không khai shop, shop khác trả như không tồn tại |
| II. Test viết trước | Đạt | Đạt. Test hai shop viết và chạy đỏ trước khi sửa repository |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Giữ nguyên transaction và thứ tự khóa |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. `StoreScope` là kiểu của application, không thêm tầng |
| V. An toàn theo mặc định | Đạt | Đạt. Không xác định được shop trả 503 |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

### Documentation (this feature)

```text
specs/001-store-scope-orders/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/repository-ports.md
├── quickstart.md
├── tasks.md
└── checklists/requirements.md
```

### Source Code (repository root)

```text
apps/api/src/
├── modules/commerce/{application,persistence,interfaces/http}/     giỏ, voucher, đơn
├── modules/identity-access/{application,persistence,interfaces/http}/  đăng ký, đăng nhập, hồ sơ khách
├── modules/inventory-transfer/{application,persistence}/           giữ hàng cho đơn, hết hạn
├── modules/stores/                                                 StoreScope, resolver happyshop (dùng lại)
└── routes/{order-v2,catalog-commerce-v2,identity-v2}.ts            ghép phụ thuộc
apps/api/tests/
├── integration/storeScopeOrders.test.ts                            test hai shop mới
└── {unit,integration}/                                             test cũ đổi theo chữ ký
```

**Structure Decision**: Giữ cấu trúc module hiện có. Chỉ thêm một file test.

## Complexity Tracking

Không có vi phạm cần giải trình.
