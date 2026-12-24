# Implementation Plan: Trang mua hàng theo shop

**Branch**: `feat/store-scope-web` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

Web đọc shop từ `/s/{slug}` một lần khi tải trang và dùng nó làm `basename` của router, đường dẫn API, khóa lưu trữ và shop của Socket.IO.
API nhận cùng bộ route dưới `/api/v1/shops/{slug}`. Đường dẫn cũ ở cả hai phía vẫn là HappyShop. Không đổi schema.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, React 19, Python 3.12

**Primary Dependencies**: Express, React Router 6, Redux Toolkit, axios, Socket.IO, FastAPI

**Storage**: PostgreSQL 17. `sessionStorage` và `localStorage` của trình duyệt

**Testing**: Vitest với API và PostgreSQL thật cho hai shop, Testing Library cho web, pytest. Thử tay trên trình duyệt với hai shop

**Target Platform**: Container Linux, trình duyệt

**Project Type**: `apps/api`, `apps/web`, `apps/ai-service` trong monorepo

**Performance Goals**: Thêm một lượt đọc theo khóa duy nhất cho mỗi yêu cầu có tên shop. HappyShop không thêm lượt đọc nào

**Constraints**: Web cũ chạy với API mới. Ở địa chỉ gốc, web mới chạy với API cũ

**Scale/Scope**: Khoảng 15 file API, 25 file web, 5 file AI

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. Shop lấy từ đường dẫn, quyền phân giải trong shop đó |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không đổi luồng ghi đơn và tiền, chỉ đổi trang khách quay về |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Service vẫn nhận `StoreScope`, chỉ lớp HTTP biết đường dẫn |
| V. An toàn theo mặc định | Đạt | Đạt. Shop chưa xuất bản trả 404, không chuyển sang HappyShop |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/modules/stores/                       tìm shop đang mở, middleware đường dẫn, hồ sơ công khai
apps/api/src/routes/api-v2.ts                      gắn bộ route dưới /shops/:slug
apps/api/src/modules/identity-access/              quyền theo shop của đường dẫn, hồ sơ khách lần đầu
apps/api/src/routes/payment-v2.ts                  trang quay về sau VNPay
apps/ai-service/app/                               tên shop trong lời dẫn
apps/web/src/config/shop.ts                        shop của địa chỉ
apps/web/src/providers/ShopProvider.tsx            tên shop, trang không tìm thấy
apps/web/src/middlewares/axiosConfig.ts            đường dẫn API và phiên theo shop
```

**Structure Decision**: Không có `data-model.md` vì schema giữ nguyên. Khóa lưu trên trình duyệt nằm trong [hợp đồng](contracts/shop-address.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
