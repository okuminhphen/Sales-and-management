# Implementation Plan: Đủ bốn giải pháp

**Branch**: `feat/four-solutions` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Thêm hai khối còn thiếu ở trang mua hàng, thông tin tự nhận hàng cho đồ cồng kềnh, và nhóm hàng cho khối tìm nhanh.

## Technical Context

**Language/Version**: TypeScript strict, Node.js 24, React 19

**Primary Dependencies**: Không thêm thư viện

**Storage**: PostgreSQL 17, không đổi schema

**Testing**: Vitest trên PostgreSQL thật, Testing Library, xem bằng trình duyệt với API thật

**Project Type**: `apps/api`, `apps/web`

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Nhóm của khối tìm nhanh được kiểm trong shop |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Chỉ đọc |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Lựa chọn

| Việc | Chọn | Lý do |
| --- | --- | --- |
| Lấy máy cùng loại | Thêm `productKind` vào `GET /products` | Danh sách đã có phân trang và chỉ trả hàng đang bán |
| Đọc hai máy | Hai lần `GET /products/:id` | Trả đủ thông số, không cần đường dẫn mới |
| Tìm nhanh ở shop tổng hợp | `categoryId`, bắt buộc với shop tổng hợp | Danh sách chung chỉ lọc nhóm, giá và tình trạng hàng (BR-7) |
| Khách tự chở | `selfTransport` ở khai báo loại hàng | Thêm loại cồng kềnh mới không sửa giao diện |

## Project Structure

```text
apps/api/src/modules/catalog/application/product-profiles.ts        khai báo loại hàng
apps/api/src/modules/stores/application/storefront-config.ts        khối tìm nhanh có nhóm
apps/web/src/components/storefront/blocks/CompareBlock.tsx          so sánh
apps/web/src/components/storefront/blocks/PickupBlock.tsx           điểm nhận
apps/web/src/components/ProductDetails/CollectNote.tsx              thông tin tự nhận hàng
```

**Structure Decision**: Hợp đồng khối ở [spec 011](../011-storefront-contract/contracts/storefront-config.md), hợp đồng sản phẩm ở [spec 019](../019-shop-by-sku/contracts/shop-api.md).

## Complexity Tracking

Không có ngoại lệ.
