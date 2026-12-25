# Implementation Plan: Sản phẩm có lựa chọn theo ngành, giá theo SKU và điểm nhận có tồn

**Branch**: `feat/product-options` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Migration 0013 thêm ba bảng lựa chọn, giá theo SKU, loại hàng, thuộc tính, phiên bản sản phẩm và cờ nhận hàng của chi nhánh. Schema lên revision 10.
Mọi nơi đọc cỡ chuyển sang đọc lựa chọn. API mới đọc và lưu cả sản phẩm một lần, kiểm bằng hồ sơ 18 loại hàng đã có.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24

**Primary Dependencies**: Express, Zod, Sequelize, `pg`

**Storage**: PostgreSQL 17, schema revision 10 (migration 0013)

**Testing**: Vitest với PostgreSQL thật, qua HTTP cho C1, C2, C3, C4 và C6

**Target Platform**: Container Linux

**Project Type**: `apps/api` trong monorepo

**Performance Goals**: Xem SC-003

**Constraints**: Web cũ vẫn chạy với API cũ. Không sửa migration đã duyệt

**Scale/Scope**: 1 migration, 3 bảng, 8 endpoint, tối đa 100 SKU mỗi sản phẩm

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Khóa ngoại của bảng mới gồm shop, sản phẩm và lựa chọn |
| II. Test viết trước | Đạt | Đạt. Mười hai chỗ cố tình làm sai đều bị test bắt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Một quy tắc giá cho giỏ, thanh toán và danh sách |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt. Kho không nhận khách trừ khi chủ shop bật |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Project Structure

```text
apps/api/src/database/v2/migrations/0013-product-options.ts               bảng mới, chuyển cỡ thành lựa chọn
apps/api/src/modules/catalog/application/store-product.contract.ts        đọc form, bộ lọc và danh sách
apps/api/src/modules/catalog/application/variant-choices.ts               mã, nhãn và cách hiện một giá trị
apps/api/src/modules/catalog/persistence/store-product.repository.ts      đọc và lưu sản phẩm cho người quản lý
apps/api/src/modules/catalog/persistence/shop-products.repository.ts      danh sách và chi tiết cho khách
apps/api/src/modules/catalog/interfaces/http/store-product.routes.ts      route
apps/api/src/modules/inventory-transfer/interfaces/http/stock-adjustment.routes.ts  nhập và sửa tồn
apps/api/src/shared/http/data-endpoint.ts                                 khung trả lời data và error
apps/api/tests/integration/storeProducts.test.ts                          nghiệm thu qua HTTP
```

**Structure Decision**: Hợp đồng HTTP ở [contracts/product-api.md](contracts/product-api.md), bảng ở [data-model.md](data-model.md), lý do ở [research.md](research.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
