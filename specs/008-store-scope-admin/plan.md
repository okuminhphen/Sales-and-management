# Implementation Plan: Khu quản trị theo shop

**Branch**: `feat/store-scope-admin` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

API nhận bộ route hiện có dưới `/api/v1/stores/{storeId}`, sau một cổng chỉ cho người điều hành shop đi qua. Web mở khu quản trị ở
`/stores/{storeId}/admin` bằng đúng cơ chế địa chỉ của trang mua hàng. `/admin` giữ nguyên. Không đổi schema.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, React 19

**Primary Dependencies**: Express, React Router 6, Redux Toolkit, axios

**Storage**: PostgreSQL 17. `sessionStorage` của trình duyệt

**Testing**: Vitest với API và PostgreSQL thật cho hai shop, Testing Library cho web. Thử tay trên trình duyệt với hai shop

**Target Platform**: Container Linux, trình duyệt

**Project Type**: `apps/api`, `apps/web` trong monorepo

**Performance Goals**: Quyền được phân giải một lần cho mỗi yêu cầu, như trước

**Constraints**: Web cũ chạy với API mới. `/admin` của web mới chạy với API cũ

**Scale/Scope**: Khoảng 5 file API, 12 file web

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. Shop lấy từ địa chỉ, quyền phân giải trong shop đó |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không đổi luồng tiền và kho |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Chỉ lớp HTTP biết đường dẫn |
| V. An toàn theo mặc định | Đạt | Đạt. Cổng đóng với mọi route, kể cả route thêm sau này |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/modules/stores/interfaces/http/       cổng và hồ sơ của shop đang quản lý
apps/api/src/modules/identity-access/              điều kiện là người điều hành, dùng lại quyền đã phân giải
apps/api/src/routes/api-v2.ts                      gắn bộ route dưới /stores/:storeId
apps/web/src/config/shop.ts                        shop của địa chỉ quản trị
apps/web/src/providers/                            tên shop đang quản lý
apps/web/src/layouts/AdminLayout.tsx               phiên và vai trò
apps/web/src/pages/StoreStudio/                    liên kết tới khu quản trị
```

**Structure Decision**: Không có `data-model.md` vì schema giữ nguyên. Địa chỉ và khóa lưu trữ nằm trong [hợp đồng](contracts/admin-address.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
