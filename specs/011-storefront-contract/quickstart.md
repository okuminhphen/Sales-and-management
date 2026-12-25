# Quickstart: kiểm chứng hợp đồng

Không cần database, Redis hay trình duyệt.

```powershell
npm run test --workspace @sales/api -- tests/unit/productSpec.test.ts tests/unit/storefrontConfig.test.ts tests/unit/storeStudio.test.ts
npm run typecheck --workspace @sales/api
```

Kết quả mong đợi: mọi mẫu đúng được nhận, mọi mẫu sai bị từ chối đúng vị trí, 18 loại hàng và mọi loại khối đều có mẫu.

## Thêm một loại hàng

1. Thêm loại vào [product-profiles.ts](../../apps/api/src/modules/catalog/application/product-profiles.ts).
2. Thêm một sản phẩm vào shop mẫu trong [catalog-product.v1.json](../../contracts/catalog-product.v1.json). Thiếu bước này thì test đỏ.
3. Cập nhật bảng ở [industry-catalog](../../docs/platform/specs/industry-catalog.md).
