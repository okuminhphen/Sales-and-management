# Implementation Plan: Chọn, chuyển và tạo shop trên web

**Branch**: `feat/store-switcher` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Danh sách cửa hàng mở khu quản trị bằng phiên đang có, sau khi máy chủ xác nhận quyền ở shop đó. Đầu trang quản trị hiện tên, địa chỉ và Đổi cửa hàng. Form tạo shop dùng
thẻ ngành, báo lỗi tại từng ô và giữ nội dung qua lần đăng nhập lại. Lệnh gán chủ HappyShop cấp thêm vai trò khách.

## Technical Context

**Language/Version**: TypeScript strict, React 19, Node.js 24

**Primary Dependencies**: React Router 6, Redux Toolkit, Axios. Không thêm thư viện

**Storage**: `sessionStorage` của trình duyệt. Không đổi schema

**Testing**: Vitest, Testing Library với toàn bộ `App` cho luồng nhiều trang. PostgreSQL thật cho lệnh gán chủ và cho giả định của R1

**Target Platform**: Trình duyệt hiện đại, từ 320px

**Project Type**: `apps/web`, một thay đổi nhỏ ở `apps/api`

**Performance Goals**: Mở shop thêm một lượt đọc trước khi chuyển trang

**Constraints**: Không route API mới. Phiên không được kéo dài. Cờ Studio tắt thì không có gì mới hiện ra, trừ địa chỉ shop ở đầu trang quản trị

**Scale/Scope**: Khoảng 15 file nguồn web, 1 file API

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Phiên ghi dưới khóa của đúng shop, máy chủ xác nhận trước |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không đụng |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt |
| V. An toàn theo mặc định | Đạt | Đạt. Không token mới, không nới quyền, không lộ shop không thuộc tài khoản |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/web/src/config/shop.ts                       địa chỉ và khóa phiên của khu quản trị từng shop
apps/web/src/services/storeStudio.ts              mở shop, đọc lại danh sách, lỗi theo ô
apps/web/src/utils/storeCreateRecovery.ts         nội dung form chưa gửi xong
apps/web/src/utils/adminReturnPath.ts             màn hình quay lại sau đăng nhập quản trị
apps/web/src/pages/StoreStudio/PortfolioPage.tsx  tải trang, danh sách cửa hàng
apps/web/src/pages/StoreStudio/CreateStore.tsx    trợ lý, thẻ ngành, form tạo
apps/web/src/pages/StoreStudio/DraftEditor.tsx    bản nháp không thuộc tài khoản
apps/web/src/components/AdminTopNavbar/           tên, địa chỉ, Đổi cửa hàng
apps/web/src/layouts/AdminLayout.tsx, apps/web/src/pages/AdminLoginPage/   quay lại đúng màn hình
apps/web/src/store/store.ts                       đăng xuất một nơi, đóng cả lần đăng nhập
apps/web/src/providers/ShopProvider.tsx           địa chỉ của shop, trang không tìm thấy
apps/api/src/database/v2/claim-store.ts           vai trò khách cho chủ HappyShop
```

**Structure Decision**: Khóa lưu trữ, địa chỉ và cách xử lý câu trả lời nằm trong [contracts/browser-session.md](contracts/browser-session.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
