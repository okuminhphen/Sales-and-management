# Chiến lược kiểm thử

Cập nhật: 2026-12-17.

## Kim tự tháp hiện tại

| Lớp | Công cụ | Vị trí | Số lượng (17/12/2026) | Chạy |
| --- | --- | --- | --- | --- |
| Unit API | Vitest | `apps/api/tests/unit` | 100 file / 558 test | `npm run test:unit --workspace @sales/api` |
| Integration API (PostgreSQL, Redis thật, DB `_test`) | Vitest + Supertest | `apps/api/tests/integration` | 71 file | `npm run test:integration --workspace @sales/api` (CI có container) |
| Unit/component Web | Vitest + Testing Library + jsdom | `apps/web/tests/unit` | 130 file / 595 test | `npm test --workspace @sales/web` |
| AI | Pytest, Ruff, Mypy strict | `apps/ai-service/tests` | gồm contract + kiến trúc | `pytest`, `ruff check .`, `mypy app` |
| Schema DB | Node test | `scripts/database-v2` | — | `npm run test:db:v2` |
| Đánh giá chatbot | Bộ case | `knowledge/chatbot/eval/cases.jsonl` | — | thủ công/bán tự động |

## Nguyên tắc

1. **Service test bằng fake port**, không cần DB: mọi nhánh `kind` (thành công, `forbidden`,
   `invalid_*`, `*_unavailable`) phải có test.
2. **Integration test cho mọi luồng có khóa/transaction**: checkout đồng thời, IPN lặp, xác nhận
   đơn, giữ/nhả hàng, phiếu chuyển. Test race bằng nhiều request song song.
3. **Phân quyền** luôn có test âm: sai chi nhánh, sai chủ sở hữu, thiếu permission.
4. **Contract test** giữa API ↔ Web (`*-v2.contract.ts` parser) và API ↔ AI
   (`contracts/chatbot-agent.v1.json`, `tests/test_agent_contracts.py`).
5. Không gọi dịch vụ ngoài thật trong test: dùng `EMAIL_PROVIDER=test`, fake gateway VNPay/GHN.
6. Bug fix bắt đầu bằng một test tái hiện lỗi.

## Cổng CI (`.github/workflows/ci.yml`)

Node: `npm ci` → `typecheck` → `test` → `build`; integration API với PostgreSQL/Redis tạm;
Python: `ruff` → `mypy` → `pytest`. PR chỉ merge khi xanh.

## Khoảng trống

| Thiếu | Đề xuất |
| --- | --- |
| E2E trình duyệt cho luồng mua hàng | Playwright: đăng ký → thêm giỏ → checkout → VNPay sandbox mock → xem đơn |
| Đo coverage | Bật `vitest --coverage`, đặt ngưỡng cho `application/` (≥ 80%) |
| Test hiệu năng | k6 cho `/product/read`, `/order/create` đồng thời, `/bot/chat` |
| Test web flaky khi chạy song song với API test (quan sát 17/12) | Chạy workspace tuần tự trong CI hoặc tăng timeout test nặng |
