# Implementation Plan: Khách tìm và mua đúng SKU

**Branch**: `feat/shop-by-sku` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Trang chủ, danh sách, chi tiết và giỏ của khách đọc API theo SKU. Máy chủ lo tìm, lọc và chia trang. API thêm bộ lọc của nhóm hàng, tìm không dấu và thêm hàng vào giỏ bằng mã SKU.

## Technical Context

**Language/Version**: TypeScript strict, Node.js 24, React 19

**Primary Dependencies**: Không thêm thư viện

**Storage**: PostgreSQL 17, schema revision 11. Không có migration

**Testing**: Vitest, PostgreSQL thật cho API, Testing Library cho web

**Project Type**: `apps/api` và `apps/web` trong monorepo

**Constraints**: Mỗi câu SQL nêu shop. Trang khách không nhận mã SKU hoặc số tồn từng chi nhánh

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt, có test hai shop |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Giá vẫn do máy chủ tính lúc đặt |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt. Bộ lọc lạ bị từ chối |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Lựa chọn

| Việc | Chọn | Lý do |
| --- | --- | --- |
| Địa chỉ chi tiết | Theo `id` | Mọi liên kết đang có dùng `id`, và `id` không đổi khi sửa tên |
| Tìm không dấu | Chuẩn hóa Unicode trong SQL | Không cần extension, chạy như nhau trên mọi bản PostgreSQL |
| Trạng thái danh sách | Nằm trong địa chỉ trang | Chia sẻ được, quay lại được, không cần Redux |
| Tên lựa chọn | Gửi `choices` có nhãn | Giỏ và đơn hiện đúng cho mọi ngành, kể cả hàng không có lựa chọn |

## Project Structure

```text
apps/api/src/modules/catalog/persistence/shop-products.repository.ts   danh sách, chi tiết, bộ lọc
apps/api/src/shared/persistence/plain-search.ts                        tìm không dấu
apps/web/src/services/shopProductService.ts                            gọi và kiểm dữ liệu trả về
apps/web/src/components/ProductsPage/                                  danh sách và bộ lọc
apps/web/src/components/ProductDetails/                                chọn SKU, thông số, đánh giá
```

**Structure Decision**: Hợp đồng ở [contracts/shop-api.md](contracts/shop-api.md). Không có `data-model.md` vì bảng giữ nguyên.

## Complexity Tracking

Không có ngoại lệ.
