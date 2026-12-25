# Tasks: Trang cửa hàng dựng từ khối

**Input**: [spec.md](spec.md), [plan.md](plan.md), hợp đồng [shop-page](contracts/shop-page.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `web/` là `apps/web/src/`, `api/` là `apps/api/`.

## Phase 1: Dữ liệu trang

- [x] T001 [US1] `GET /shops/:slug` trả trang đang mở, đổi phiên bản 1 khi đọc, test trong `api/tests/integration/storeScopeWeb.test.ts`
- [x] T002 [US1] Danh sách nhận `id` và trả `specs`, test trong `api/tests/integration/storeProducts.test.ts`

## Phase 2: Trang chủ (US1, US3)

- [x] T003 [US1] Test rồi viết bảng khối `web/components/storefront/blocks/BlockPage.tsx` với hero, tìm kiếm, nhóm hàng, sản phẩm, tìm nhanh, câu chuyện
- [x] T004 [US1] `web/styles/_themes.scss` và test tương phản `apps/web/tests/unit/ui/themes.test.ts`
- [x] T005 [US3] Khối trống tự ẩn, khối lỗi có nút tải lại riêng

## Phase 3: Danh sách và chi tiết (US2)

- [x] T006 [US2] `web/components/storefront/ProductGrid/`, thứ tự bộ lọc theo `listing.facets`, hai kiểu chi tiết

## Phase 4: Polish

- [x] T007 Xem ở 360, 768, 1280 và 1440 px, dùng thử bằng bàn phím với API và PostgreSQL thật, tài liệu

## Dependencies & Execution Order

- T003 cần T001 và T002. T006 cần T002.
