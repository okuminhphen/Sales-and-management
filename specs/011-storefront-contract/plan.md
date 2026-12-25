# Implementation Plan: Chốt biểu mẫu hàng và cấu hình trang cho bốn giải pháp

**Branch**: `feat/storefront-contract` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Khai báo 18 loại hàng thành dữ liệu trong module `catalog` và một bộ kiểm chung sinh từ khai báo đó. Module `stores` có cấu hình trang phiên bản 2, 12 bố cục
dựng sẵn và quy tắc chuyển từ phiên bản 1. Dữ liệu mẫu nằm trong `contracts/` để API kiểm bằng Zod và AI service kiểm bằng Pydantic ở T19.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24

**Primary Dependencies**: Zod đang có. Không thêm thư viện

**Storage**: Không đổi. Phiên bản 1 trong `storefront_revisions` giữ nguyên

**Testing**: Vitest đọc file mẫu trong `contracts/`, không cần database

**Target Platform**: `apps/api`

**Project Type**: Monorepo

**Performance Goals**: Bộ kiểm dựng một lần khi nạp module, dùng lại cho mọi yêu cầu

**Constraints**: Studio M1a đang nhận phiên bản 1 phải chạy như cũ

**Scale/Scope**: 5 file mã nguồn mới, 2 file mẫu, 2 file test

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Chưa đọc ghi dữ liệu. Kiểm mã thuộc đúng shop được ghi rõ là việc của T14 |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Giá là chuỗi thập phân, cấu hình trang không chứa giá hay tồn |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Chỉ thêm code ở `application`, `stores` dùng khai báo của `catalog` |
| V. An toàn theo mặc định | Đạt | Đạt. Từ chối trường lạ, HTML và đường dẫn tự nhập |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/shared/contracts/plain-text.ts              quy tắc chữ thuần dùng chung
apps/api/src/modules/catalog/application/product-profiles.ts   18 loại hàng, thông tin, lựa chọn, bộ lọc
apps/api/src/modules/catalog/application/product-spec.ts       bộ kiểm sản phẩm khi lưu nháp và khi mở bán
apps/api/src/modules/stores/application/storefront-config.ts   cấu hình trang phiên bản 2
apps/api/src/modules/stores/application/storefront-presets.ts  12 bố cục và chuyển từ phiên bản 1
contracts/catalog-product.v1.json                        bốn shop mẫu và các sản phẩm sai
contracts/storefront-config.v2.json                      mẫu đúng, mẫu sai cho từng khối và ca chuyển phiên bản
```

**Structure Decision**: Không có `data-model.md` vì schema giữ nguyên. Hai hợp đồng nằm ở [hàng hóa](contracts/product-profiles.md) và [cấu hình trang](contracts/storefront-config.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
