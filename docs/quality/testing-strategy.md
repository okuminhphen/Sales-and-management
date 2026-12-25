# Chiến lược kiểm thử

Cập nhật: 2026-12-26. Số lượng test xem trong lần chạy CI gần nhất.

## Kim tự tháp hiện tại

| Lớp | Công cụ | Vị trí | Chạy |
| --- | --- | --- | --- |
| Unit API | Vitest | `apps/api/tests/unit` | `npm run test:unit --workspace @sales/api` |
| Integration API (PostgreSQL, Redis thật, DB `_test`) | Vitest + Supertest | `apps/api/tests/integration` | `npm run test:integration --workspace @sales/api` (CI có container) |
| Unit/component Web | Vitest + Testing Library + jsdom | `apps/web/tests/unit` | `npm test --workspace @sales/web` |
| AI | Pytest, Ruff, Mypy strict | `apps/ai-service/tests` | `pytest`, `ruff check .`, `mypy app`. Test đọc PostgreSQL chạy trong job `infrastructure-integration` |
| Schema DB | Node test | `scripts/database-v2` | `npm run test:db:v2` |
| Trang giới thiệu | Node test + jsdom | `scripts/landing` | `npm run test:landing` |
| Script chạy máy cá nhân | Node test | `scripts/local-dev` | `npm run test:local:launcher`. Hai test cần PowerShell bị bỏ qua trên Linux |
| Thử tải | Node, không cần cài thêm | `apps/api/tests/load` | chạy tay, xem dưới |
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

Node: `npm ci` → `docs:check` → `typecheck` → test landing, schema, script máy cá nhân → `test` → `build`; integration API với PostgreSQL/Redis tạm;
Python: `ruff` → `mypy` → `pytest`. PR chỉ merge khi xanh.

## Thử tải

Chỉ dùng database có tên kết thúc bằng `_load`. Bộ dữ liệu có 200 shop và 200.000 đơn, một shop giữ một phần tư số đơn.

```powershell
$env:DATABASE_NAME = 'shop_load'; $env:V2_MIGRATIONS_TARGET_DATABASE = 'shop_load'; $env:V2_MIGRATIONS_ENABLED = 'true'
npm run db:migrate --workspace @sales/api
npm run db:seed --workspace @sales/api
npx tsx apps/api/tests/load/fill.ts
```

Chạy API bản build với cùng biến môi trường, rồi mở cửa sổ khác:

```powershell
$env:DATABASE_NAME = 'shop_load'; $env:LOAD_API_URL = 'http://127.0.0.1:8080'
npx tsx apps/api/tests/load/run.ts
```

Lệnh báo `NOT PASSED` khi có lỗi 5xx hoặc p95 của một trang quá 300 ms. Đổi số người và thời gian bằng `LOAD_PEOPLE`, `LOAD_SECONDS`.
Chạy lại khi thêm truy vấn đọc `orders`, `payments` hoặc `products`. [Kết quả gần nhất](../platform/evidence/acceptance-2026-12-26.md#thử-tải).

## Khoảng trống

| Thiếu | Đề xuất |
| --- | --- |
| E2E trình duyệt cho luồng mua hàng | Playwright: đăng ký → thêm giỏ → checkout → VNPay sandbox mock → xem đơn |
| Đo coverage | Bật `vitest --coverage`, đặt ngưỡng cho `application/` (≥ 80%) |
| Thử tải trên máy chủ thật | Chạy lại bộ dưới đây khi có máy chủ, thêm `/bot/chat` |
| Shop sai ở câu có nêu shop | Test hai shop bắt phần lớn. Việc bỏ thử từng điều kiện vẫn chạy tay |
