# Contract: trợ lý dựng cửa hàng

Dưới `/api/v1`, cần đăng nhập, không cache. Dạng trả lời và lỗi như [soạn trang](../../022-publish-shop/contracts/storefront-http.md). Phiên chỉ mở được bởi chủ shop đã tạo nó.

| Lệnh | Nhận | Trả |
| --- | --- | --- |
| `POST /store-intake` | `{ description }` tối đa 2.000 ký tự | `{ outcome: "suggestion", industryCode, name, reason }` hoặc `{ outcome: "question", question, choices: [{ label, industryCode }] }` |
| `POST /stores/:storeId/design-sessions` | `{ expectedVersion, description }`, có `Idempotency-Key` | 202 `{ sessionId, runId }` |
| `GET /stores/:storeId/design-sessions/:sessionId` | | `DesignSession` |
| `POST …/:sessionId/runs` | `{ kind: "options", description }` hoặc `{ kind: "refine", candidateId, instruction, locked }`, có `Idempotency-Key` | 202 `{ sessionId, runId }` |
| `POST …/:sessionId/runs/:runId/cancel` | | `DesignSession` |
| `POST …/:sessionId/discard` | | `{ sessionId, status }` |

```json
{
  "sessionId": "9", "status": "open", "baseVersion": "4", "expiresAt": "2027-01-01T08:00:00.000Z", "runsLeft": 7,
  "run": { "runId": "31", "kind": "options", "status": "succeeded", "errorCode": null, "question": null },
  "candidates": [{
    "candidateId": "231", "runId": "31", "parentId": null, "title": "Vừa căn hộ", "recommended": true,
    "reason": "Ưu tiên bề ngang vì khách ở căn hộ nhỏ.", "tradeoff": "Cần đo chiều rộng từng món.",
    "changed": [], "config": { "schemaVersion": 2 }
  }]
}
```

- `run` là lượt mới nhất, `status` là `queued`, `running`, `succeeded`, `failed` hoặc `cancelled`. `question` có chữ khi trợ lý cần hỏi lại thay vì sửa.
- `locked` là các phần giữ nguyên trong `palette`, `fontPair`, `home`, `listing`, `detail`. `changed` là các phần khác bản cha.
- `errorCode`: `TIMEOUT`, `ASSISTANT_UNAVAILABLE`, `INVALID_PROPOSAL`.

| Lỗi | Khi nào |
| --- | --- |
| 422 `UNSUPPORTED_INDUSTRY` | Mặt hàng ngoài bốn giải pháp |
| 409 `RUN_IN_PROGRESS` | Shop đang có một lượt chạy |
| 409 `STALE_DRAFT` | Nháp đã đổi so với `expectedVersion` |
| 409 `SESSION_CLOSED` | Phiên đã dùng hoặc đã bỏ |
| 404 `SESSION_NOT_FOUND`, `CANDIDATE_NOT_FOUND`, `RUN_NOT_FOUND` | Không thuộc shop, phiên hoặc tài khoản này, hoặc phiên quá 7 ngày |
| 429 `RATE_LIMITED`, `QUOTA_EXCEEDED` | Hết hạn mức, kèm `Retry-After` |
| 503 `ASSISTANT_UNAVAILABLE` | Trợ lý tắt hoặc dịch vụ AI không trả lời |

## Đường nội bộ của dịch vụ AI

`POST /internal/store-builder/intake` và `POST /internal/store-builder/propose`, header `X-Service-Token`. Sai khóa trả 401, chưa cấu hình khóa trả 503. Dạng dữ liệu nằm trong [mẫu dùng chung](../../../contracts/store-builder.v1.json).
