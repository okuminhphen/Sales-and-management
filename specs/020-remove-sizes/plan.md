# Implementation Plan: Bỏ dữ liệu và API theo cỡ

**Branch**: `feat/remove-sizes` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Xóa đường ghi và đọc sản phẩm kiểu cũ, đổi ba màn hình kho sang `choices`, rồi bỏ cột và bảng cỡ bằng migration 0015.

## Technical Context

**Language/Version**: TypeScript strict, Node.js 24, React 19, Python 3.12

**Primary Dependencies**: Không thêm thư viện

**Storage**: PostgreSQL 17, schema revision 12

**Testing**: Vitest và pytest trên PostgreSQL thật, Testing Library cho web

**Project Type**: `apps/api`, `apps/web` và `apps/ai-service` trong monorepo

**Constraints**: Dừng API, worker và AI service khi chạy migration. Mỗi câu SQL nêu shop

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Bớt một bảng dùng chung giữa các shop |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Giá ở tồn kho theo SKU |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Lựa chọn

| Việc | Chọn | Lý do |
| --- | --- | --- |
| API cũ | Bỏ thẳng | Web là nơi gọi duy nhất và đã chuyển hết |
| Tên trường | `productVariantId`, `cartItemId` | `productSizeId` trỏ tới SKU, `cartProductSizeId` trỏ tới dòng giỏ. Tên cũ nói sai |
| Dữ liệu cũ | Kiểm trước khi xóa trong cùng transaction | Migration 0013 đã chép cỡ sang lựa chọn. Kiểm lại rẻ hơn mất dữ liệu |

## Project Structure

```text
apps/api/src/database/v2/migrations/0015-drop-sizes.ts          kiểm rồi bỏ cột và bảng
apps/api/src/modules/catalog/persistence/product-events.ts      phiên bản và sự kiện của sản phẩm
apps/api/src/modules/inventory-transfer/persistence/            tồn, yêu cầu và phiếu trả lựa chọn
apps/web/src/pages/{InventoryPage,StockRequest*,TransferReceiptPage}/   hiện lựa chọn
```

**Structure Decision**: Hợp đồng ở [contracts/stock-api.md](contracts/stock-api.md).

## Complexity Tracking

Không có ngoại lệ.
