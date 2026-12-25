# Contract: soạn trang và mở bán

Dưới `/api/v1/stores/:storeId/storefront`, chỉ chủ shop. Lệnh ghi cần header `Idempotency-Key` và `expectedVersion`. Mọi câu trả lời là `{ data }` hoặc `{ error: { code, message, details?, requestId } }`, không cache.

| Lệnh | Nhận | Trả |
| --- | --- | --- |
| `GET /` | | `StoreDraft` |
| `PUT /draft` | `{ expectedVersion, config }`, `config` là [phiên bản 2](../../011-storefront-contract/contracts/storefront-config.md) | `{ storeId, draftRevisionId, version }` |
| `POST /publish` | `{ expectedVersion, revisionId }` | `{ storeId, liveRevisionId, version, slug }` |
| `POST /unpublish` | `{ expectedVersion }` | `{ storeId, version }` |
| `POST /restore` | `{ expectedVersion, revisionId }` | `{ storeId, draftRevisionId, version }` |
| `GET /revisions/:id/preview` | | `{ revisionId, name, slug, page }` |

`StoreDraft`

```json
{
  "storeId": "7", "slug": "may-wear", "name": "Mây", "industryCode": "fashion", "status": "active",
  "version": "4", "draftRevisionId": "12", "liveRevisionId": "11",
  "config": { "schemaVersion": 2 },
  "arrangements": { "hero": {}, "categories": {}, "list": {} },
  "categories": ["Áo", "Quần"],
  "fields": [{ "code": "size", "label": "Cỡ" }],
  "kinds": [],
  "todo": [{ "code": "PICKUP_BRANCH", "path": [] }, { "code": "STOCKED_PRODUCT", "path": [] }, { "code": "MISSING_REFERENCE", "path": ["home", 2, "categoryId"] }],
  "history": [{ "revisionId": "12", "source": "manual", "createdAt": "2026-12-25T08:00:00.000Z" }]
}
```

- `todo` rỗng là mở bán được. `arrangements` là ba cách sắp xếp dựng sẵn của giải pháp, giữ màu và tiêu đề hiện tại. `history` có 20 bản mới nhất.
- `fields` và `kinds` là các trường lọc được và loại hàng so sánh được của giải pháp, để chọn cho bộ lọc, ô tìm nhanh và khối so sánh.
- `config` của bản lưu không còn đọc được là bố cục mặc định của giải pháp, kèm việc cần làm `UNREADABLE_PAGE`.

| Lỗi | Khi nào |
| --- | --- |
| 400 `INVALID_INPUT` | Sai dạng. `details` là danh sách `{ path, code }`, `path` là mảng như `["config", "home", 2, "categoryId"]`. Mã nhóm hoặc sản phẩm không thuộc shop có `code` là `not_in_shop` |
| 404 `STORE_NOT_FOUND`, `REVISION_NOT_FOUND` | Không phải shop của tài khoản, hoặc bản không thuộc shop |
| 403 `STORE_SUSPENDED`, `VERIFIED_ACCOUNT_REQUIRED` | Shop bị tạm ngưng, tài khoản chưa xác minh |
| 409 `STALE_DRAFT` | Phiên bản đã đổi, hoặc `revisionId` không còn là nháp mới nhất |
| 409 `NOT_READY` | Còn thiếu điều kiện. `details` như `todo` |
| 409 `OWN_PAGE` | HappyShop dùng trang riêng |
| 409 `IDEMPOTENCY_CONFLICT` | Cùng khóa, khác nội dung |

## Quản trị nền tảng

`POST /api/v1/platform/stores/:storeId/suspend` nhận `{ reason }`, một trong `policy`, `fraud`, `payment`, `owner_request`. `POST …/resume` nhận cùng thân. Cả hai cần `Idempotency-Key` và vai trò `SUPER_ADMIN`, trả `{ storeId, status, version }`. Tài khoản khác nhận 404 `NOT_FOUND`. Tạm ngưng gỡ luôn trang đang mở, nên khôi phục xong chủ shop phải mở bán lại.

Sự kiện outbox: `storefront.published`, `storefront.unpublished`, `store.suspended`, `store.resumed`. Payload `{ storeId, revisionId?, schemaVersion: 1 }`.

## Trang xem thử

`/stores/:storeId/preview`, `/products` và `/product/:id` bên dưới nó, mở trong khung của màn hình soạn. Trang gửi `{ type: "preview:ready" }` cho cửa sổ cha và nhận `{ type: "preview:page", page }`, chỉ từ cùng nguồn. Mọi lượt đọc đi qua `/api/v1/stores/:storeId` bằng phiên quản trị của tab.
