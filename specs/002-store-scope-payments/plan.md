# Implementation Plan: Thanh toán, trả hàng và giao hàng tách theo từng shop

**Branch**: `feat/store-scope-payments` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Truyền `StoreScope` vào repository mở thanh toán, đọc trạng thái, nhập lại hàng trả và tạo phiếu giao.
Callback VNPay không có shop, nên lấy shop từ khoản thanh toán đã ký. Không đổi schema, HTTP hay giao diện.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24 (tối thiểu 22)

**Primary Dependencies**: Express, Sequelize, `pg`, Zod

**Storage**: PostgreSQL 17, schema revision 5 (migration 0008)

**Testing**: Vitest, Supertest, PostgreSQL thật trên database `_test`

**Target Platform**: API chạy trong container Linux, phát triển trên Windows

**Project Type**: Web service trong monorepo (`apps/api`)

**Performance Goals**: Không thêm truy vấn

**Constraints**: Giữ nguyên HTTP contract, thứ tự khóa đơn rồi thanh toán, và mã trả lời IPN

**Scale/Scope**: 8 file nguồn trong `payment`, `commerce`, `inventory-transfer`

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. Callback lấy shop từ khoản đã ký, không từ nội dung gửi về |
| II. Test viết trước | Đạt | Đạt. Test hai shop chạy đỏ trước khi sửa |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Giữ transaction và thứ tự khóa. Mã gửi hãng vẫn toàn hệ thống |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Không thêm tầng |
| V. An toàn theo mặc định | Đạt | Đạt. Lỗi hạ tầng vẫn trả `*_unavailable` |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/modules/
├── payment/{application,persistence}/              mở thanh toán, callback, trạng thái
├── commerce/{application,persistence}/delivery-shipment-v2.*.ts
└── inventory-transfer/persistence/inventory-return-restock-v2.repository.ts
apps/api/tests/
├── integration/storeScopePayments.test.ts          test hai shop mới
├── integration/support/testShop.ts                 phần dựng shop dùng chung với T07c
└── {unit,integration}/                             test cũ đổi theo chữ ký
```

**Structure Decision**: Giữ cấu trúc module hiện có. Phần dựng shop có hàng chuyển từ test T07c sang file dùng chung.

## Complexity Tracking

Không có vi phạm cần giải trình.
