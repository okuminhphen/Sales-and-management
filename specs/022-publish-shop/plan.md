# Implementation Plan: Soạn trang và mở bán

**Branch**: `feat/publish-shop` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

API nháp chuyển sang cấu hình phiên bản 2, thêm mở bán, ngừng bán, khôi phục và danh sách việc cần làm. Màn hình soạn sửa từng khối và xem thử bằng chính trang mua hàng thật.

## Technical Context

**Language/Version**: TypeScript strict, Node.js 24, React 19

**Primary Dependencies**: Không thêm thư viện

**Storage**: PostgreSQL 17, không đổi schema. Các bảng của migration 0007 đã đủ

**Testing**: Vitest trên PostgreSQL thật, Testing Library cho web, xem bằng trình duyệt với API thật

**Project Type**: `apps/api`, `apps/web`

**Constraints**: API và web triển khai cùng lúc, vì nháp không còn nhận phiên bản 1

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Mã trong trang được kiểm trong shop trước khi lưu |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Mở bán chỉ đọc tồn, không giữ hàng |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt. Khung xem thử chỉ nhận tin từ cùng nguồn |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Lựa chọn

| Việc | Chọn | Lý do |
| --- | --- | --- |
| Gộp T14 và T15 | Một nhánh | API nháp đổi dạng cấu hình, tách ra thì màn hình soạn hỏng ở giữa |
| Xem thử | Khung chứa trang mua hàng thật | Cùng một mã với trang khách thấy. Khổ điện thoại đúng vì quy tắc màn hình tính theo khung |
| Dữ liệu chưa lưu trong khung | `postMessage` cùng nguồn | Xem ngay khi gõ, không tạo bản lưu cho mỗi lần thử |
| Hai người mua và chủ shop tranh nhau | Khóa hàng `storefronts`, so phiên bản | Đã dùng cho lưu nháp |
| Khôi phục bản có mã đã xóa | Vẫn tạo nháp, báo việc cần sửa | Không mất phần còn dùng được |
| Tạm ngưng | Gỡ luôn trang đang mở | Khôi phục không tự mở lại, đúng BR-5 của [quyền theo shop](../../docs/platform/specs/store-access.md) |

## Project Structure

```text
apps/api/src/modules/stores/application/studio.contract.ts          lệnh và lỗi
apps/api/src/modules/stores/application/storefront-references.ts    mã nhóm và sản phẩm trong một trang
apps/api/src/modules/stores/persistence/studio.repository.ts        nháp, mở bán, khôi phục
apps/api/src/modules/stores/interfaces/http/platform.routes.ts      tạm ngưng và khôi phục shop
apps/web/src/pages/StoreStudio/                                     soạn khối, việc cần làm, lịch sử
apps/web/src/config/shop.ts                                         địa chỉ xem thử
```

**Structure Decision**: Hợp đồng ở [contracts/storefront-http.md](contracts/storefront-http.md).

## Complexity Tracking

Không có ngoại lệ.
