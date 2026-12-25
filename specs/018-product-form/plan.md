# Implementation Plan: Chủ shop đăng sản phẩm theo ngành và nhập tồn

**Branch**: `feat/product-form` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Thay form sản phẩm theo cỡ bằng một form dựng từ hồ sơ hàng của máy chủ. Lưu cả sản phẩm trong một lần gọi, nhập tồn ngay tại dòng SKU, tìm và lọc danh sách ở máy chủ. API không đổi.

## Technical Context

**Language/Version**: TypeScript strict, React 19

**Primary Dependencies**: Axios client và primitive giao diện có sẵn. Không thêm thư viện

**Storage**: `sessionStorage` giữ nội dung chưa lưu, tách theo shop và tài khoản

**Testing**: Vitest và Testing Library, kiểm tay với API và PostgreSQL thật

**Project Type**: `apps/web` trong monorepo

**Constraints**: Hợp đồng [product-api](../016-product-options/contracts/product-api.md). Trang mua hàng giữ nguyên cho tới T13b

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Nội dung chưa lưu có khóa riêng theo shop và tài khoản |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Nhập tồn gửi kèm khóa chống trùng |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Luật của form nằm ngoài component |
| V. An toàn theo mặc định | Đạt | Đạt. Máy chủ vẫn kiểm quyền, web chỉ ẩn nút |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Project Structure

```text
apps/web/src/services/storeProductService.ts         gọi API và đọc lỗi
apps/web/src/utils/unsavedForm.ts                    giữ nội dung chưa lưu của một form
apps/web/src/components/ManageProducts/
  productForm.ts                                     luật của form, không phụ thuộc React
  useProductEditor.ts                                tải, lưu, ảnh, tồn
  ProductEditor.tsx, ProductFields.tsx, ProductChoices.tsx, ProductPictures.tsx, StockDialog.tsx
  ProductList.tsx, Products.tsx                      danh sách và địa chỉ màn hình
apps/web/tests/unit/products/                        luật của form, màn hình, tồn kho
apps/web/tests/unit/ui/designTokens.test.ts          token đang dùng phải được khai báo
```

**Structure Decision**: Không có `contracts/`, `data-model.md` vì API và dữ liệu giữ nguyên từ spec 016.

## Lựa chọn

| Việc | Chọn | Lý do |
| --- | --- | --- |
| Rời màn hình khi chưa lưu | Giữ nội dung trong tab, mở lại thì báo | Hỏi trước không cứu được khi hết phiên hoặc tải lại trang |
| Lỗi 409 khi người khác đã lưu | Giữ nội dung, chủ shop tự bấm tải bản mới | Tự gộp có thể ghi đè giá hoặc SKU |
| Ảnh | Gửi sau khi sản phẩm đã lưu | API nhận ảnh riêng. Ảnh lỗi thì chỉ gửi lại ảnh |
| Giá | Gõ `490.000` hoặc `12,5` | Đúng cách viết của người Việt, máy chủ nhận số chuẩn |

## Complexity Tracking

Không có ngoại lệ.
