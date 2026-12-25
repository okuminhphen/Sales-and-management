# Chiến lược kiểm thử

Cập nhật: 2026-12-22. Số lượng test xem trong lần chạy CI gần nhất.

## Kim tự tháp hiện tại

| Lớp | Công cụ | Vị trí | Chạy |
| --- | --- | --- | --- |
| Unit API | Vitest | `apps/api/tests/unit` | `npm run test:unit --workspace @sales/api` |
| Integration API (PostgreSQL, Redis thật, DB `_test`) | Vitest + Supertest | `apps/api/tests/integration` | `npm run test:integration --workspace @sales/api` (CI có container) |
| Unit/component Web | Vitest + Testing Library + jsdom | `apps/web/tests/unit` | `npm test --workspace @sales/web` |
| AI | Pytest, Ruff, Mypy strict | `apps/ai-service/tests` | `pytest`, `ruff check .`, `mypy app`. Test đọc PostgreSQL chạy trong job `infrastructure-integration` |
| Schema DB | Node test | `scripts/database-v2` | `npm run test:db:v2` |
| Đánh giá chatbot | Bộ case | `knowledge/chatbot/eval/cases.jsonl` | thủ công/bán tự động |
| Liên kết tài liệu | Script Node | `scripts/docs` | `npm run docs:check` |

## Nguyên tắc

1. **Service test bằng fake port**, không cần DB: mọi nhánh `kind` (thành công, `forbidden`,
   `invalid_*`, `*_unavailable`) phải có test.
2. **Integration test cho mọi luồng có khóa/transaction**: checkout đồng thời, IPN lặp, xác nhận
   đơn, giữ/nhả hàng, phiếu chuyển. Test race bằng nhiều request song song.
3. **Phân quyền** luôn có test âm: sai chi nhánh, sai chủ sở hữu, thiếu permission.
4. **Contract test** giữa API ↔ Web (`*-v2.contract.ts` parser) và API ↔ AI
   (`contracts/chatbot-agent.v1.json`, `tests/test_agent_contracts.py`). Loại hàng và khối trang mới phải có mẫu trong
   `contracts/catalog-product.v1.json` và `contracts/storefront-config.v2.json`, thiếu thì test đỏ.
5. Không gọi dịch vụ ngoài thật trong test: dùng `EMAIL_PROVIDER=test`, fake gateway VNPay/GHN.
6. Bug fix bắt đầu bằng một test tái hiện lỗi.
7. **Tách shop** có test chạy hai shop trùng mã, trùng khóa (`storeScope*.test.ts`, `test_store_scope*.py`). Bỏ thử từng điều kiện `store_id`
   thì test phải đỏ. Cách làm ở [quickstart T07c](../../specs/001-store-scope-orders/quickstart.md).
8. **Câu SQL nêu shop**: `shopScope.setup.ts` chạy cùng mọi test tích hợp và làm đỏ test khi ứng dụng gửi một câu quên shop.
   Nó chỉ thấy câu mà test chạy qua, nên câu mới phải có test chạm tới.

## Cổng CI (`.github/workflows/ci.yml`)

Node: `npm ci` → `docs:check` → `typecheck` → `test` → `build`; integration API với PostgreSQL/Redis tạm;
Python: `ruff` → `mypy` → `pytest`. PR chỉ merge khi xanh.

## Khoảng trống

| Thiếu | Đề xuất |
| --- | --- |
| E2E trình duyệt cho luồng mua hàng | Playwright: đăng ký → thêm giỏ → checkout → VNPay sandbox mock → xem đơn |
| Đo coverage | Bật `vitest --coverage`, đặt ngưỡng cho `application/` (≥ 80%) |
| Test hiệu năng | k6 cho `/product/read`, `/order/create` đồng thời, `/bot/chat` |
| Shop sai ở câu có nêu shop | Test hai shop bắt phần lớn. Việc bỏ thử từng điều kiện vẫn chạy tay |
