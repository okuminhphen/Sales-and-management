# Tasks: Khách tìm và mua đúng SKU

**Input**: [spec.md](spec.md), [plan.md](plan.md), hợp đồng [shop-api](contracts/shop-api.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `web/` là `apps/web/src/`, `api/` là `apps/api/`.

## Phase 1: API

- [x] T001 [US2] Test rồi viết `q`, sắp xếp theo tên và `GET /catalog/filters` trong `api/tests/integration/storeProducts.test.ts`
- [x] T002 [US1] Chi tiết theo `id`, `POST /cart/add` theo SKU, giỏ và đơn trả `choices`

## Phase 2: Tìm và lọc (US2)

- [x] T003 [US2] `web/services/shopProductService.ts` và luật địa chỉ trang trong `web/components/ProductsPage/productQuery.ts`
- [x] T004 [US2] Danh sách và bộ lọc chạy ở máy chủ, giữ quay lại đúng vị trí. Tham số bị từ chối thì bỏ khỏi địa chỉ

## Phase 3: Chọn và mua (US1, US3) 🎯 MVP

- [x] T005 [US1] Luật chọn SKU trong `web/components/ProductDetails/skuChoice.ts`, phân biệt hết hàng và không có
- [x] T006 [US3] Thông số và bảng số đo trên trang chi tiết, đánh giá tách riêng thành `ProductReviews.tsx`
- [x] T007 [US1] Giỏ, thanh toán và đơn hiện lựa chọn. Giỏ khách lưu từ bản cũ vẫn gộp được
- [x] T008 Trang chủ và số sản phẩm ở tổng quan đọc API mới. Bỏ `productSlice` và cách tải cả danh mục

## Phase 4: Polish

- [x] T009 Đi từ danh sách tới đơn trên trình duyệt với API thật, đủ bốn hồ sơ
- [x] T010 Kiểm bàn phím và 360, 768, 1440 px
- [x] T011 [P] Hợp đồng 016, `docs/api/endpoints.md`, `docs/specs/`, `docs/architecture/frontend.md`, `docs/platform/todo.md`, `CHANGELOG.md`

## Dependencies & Execution Order

- T003 cần T001. T004 cần T003. T005–T008 cần T002. T009 cần tất cả.
