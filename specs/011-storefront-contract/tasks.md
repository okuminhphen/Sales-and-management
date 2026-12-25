# Tasks: Chốt biểu mẫu hàng và cấu hình trang cho bốn giải pháp

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [hàng hóa](contracts/product-profiles.md), [cấu hình trang](contracts/storefront-config.md), [quickstart.md](quickstart.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

Đường dẫn rút gọn: `api/` là `apps/api/`.

## Phase 1: Hàng hóa (US1) 🎯 MVP

- [x] T001 [US1] Viết bốn shop mẫu và các sản phẩm sai trong `contracts/catalog-product.v1.json`
- [x] T002 [US1] Viết test đỏ trong `api/tests/unit/productSpec.test.ts`
- [x] T003 [US1] Khai báo 18 loại hàng trong `api/src/modules/catalog/application/product-profiles.ts`
- [x] T004 [US1] Bộ kiểm nháp và mở bán trong `api/src/modules/catalog/application/product-spec.ts`

## Phase 2: Cấu hình trang (US2, US3)

- [x] T005 [US2] [US3] Viết mẫu đúng và sai cho từng khối trong `contracts/storefront-config.v2.json`
- [x] T006 [US2] [US3] Viết test đỏ trong `api/tests/unit/storefrontConfig.test.ts`
- [x] T007 [US2] Cấu hình phiên bản 2 trong `api/src/modules/stores/application/storefront-config.ts`
- [x] T008 [US2] [US3] 12 bố cục và chuyển từ phiên bản 1 trong `api/src/modules/stores/application/storefront-presets.ts`

## Phase 3: Polish

- [x] T009 Cố tình làm sai từng quy tắc để chắc test bắt được, chạy toàn bộ test API, typecheck và build
- [x] T010 [P] Cập nhật spec nền tảng, kiến trúc, `docs/platform/todo.md`, chiến lược kiểm thử, `CHANGELOG.md`

## Dependencies & Execution Order

- Phase 2 cần T003, vì bộ lọc và khối so sánh lấy từ khai báo loại hàng.
