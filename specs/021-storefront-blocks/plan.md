# Implementation Plan: Trang cửa hàng dựng từ khối

**Branch**: `feat/storefront-blocks` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

API trả trang phiên bản 2 cùng hồ sơ shop. Web đưa trang vào `ShopProvider`, đặt màu và chữ bằng token, rồi dựng trang chủ từ một bảng khối.

## Technical Context

**Language/Version**: TypeScript strict, Node.js 24, React 19

**Primary Dependencies**: Không thêm thư viện

**Storage**: PostgreSQL 17, không đổi schema

**Testing**: Vitest trên PostgreSQL thật, Testing Library cho web

**Project Type**: `apps/api`, `apps/web`

**Constraints**: Mỗi khối tự tải dữ liệu, lỗi của một khối không ảnh hưởng khối khác

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Mã trong khối được truy vấn trong shop của trang |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Cấu hình không chứa giá và tồn |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt. Không có HTML tùy ý hay địa chỉ web ngoài shop |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Lựa chọn

| Việc | Chọn | Lý do |
| --- | --- | --- |
| Nơi đổi v1 sang v2 | API khi đọc | Web chỉ cần biết một phiên bản. Revision cũ giữ nguyên, đúng quy tắc bất biến |
| Màu của shop | Ghi đè token ở `<html>` | Hộp thoại và thông báo nằm ngoài cây trang vẫn đúng màu |
| Ảnh hero khi chưa chọn | Banner đang bật, rồi ảnh hàng mới | Màn hình Banner đã có, chủ shop đổi ảnh được ngay |
| Bộ lọc không khai | Không hiện trong bộ lọc, vẫn hiện ở "đang dùng" | Link đã chia sẻ không gây kết quả khó hiểu |

## Project Structure

```text
apps/api/src/modules/stores/application/storefront-page.ts      đọc bản lưu thành trang phiên bản 2
apps/web/src/services/storefrontPage.ts                         kiểu dữ liệu của trang
apps/web/src/components/storefront/blocks/                      bảng khối và từng khối
apps/web/src/styles/_themes.scss                                bốn bảng màu, hai cặp chữ
```

**Structure Decision**: Hợp đồng ở [contracts/shop-page.md](contracts/shop-page.md).

## Complexity Tracking

Không có ngoại lệ.
