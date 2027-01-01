# Kiến trúc hệ thống

Ngày cập nhật: 2026-12-17. Chi tiết từng phần: [backend](backend.md), [frontend](frontend.md), [AI service](ai-service.md).

## Tổng quan

HappyShop là modular monorepo nhưng có ba deployable độc lập: Web React, API
Express/Socket.IO và AI FastAPI. PostgreSQL là source of truth nghiệp vụ; Redis phục vụ rate
limit/cache/realtime; RabbitMQ vận chuyển sự kiện catalog đã commit; Qdrant là read-model
vector có thể dựng lại từ PostgreSQL.

```text
Browser/CDN
  └─ Web React
      ├─ REST + Socket.IO ──> API Express ──> Database V2/PostgreSQL
      │                              ├──────> Redis
      │                              └──────> RabbitMQ ──> AI index worker ──> Qdrant
      └─ chat/recommendation ─> API BFF ───> AI FastAPI ──> Gemini/Qdrant/PostgreSQL
```

Browser không gọi FastAPI, Gemini, PostgreSQL hoặc Qdrant trực tiếp. API là trust boundary:
validate DTO, xác thực/ủy quyền bằng trạng thái đọc lại từ Database V2, rate limit, gắn
`X-Request-ID`, áp timeout và chuẩn hóa lỗi upstream.

## Database V2 là runtime duy nhất

Runtime đã cutover sang Database V2 revision 11: 58 bảng nghiệp vụ, 168 khóa ngoại và bảng
metadata `database_v2_migrations`. `main.ts` tạo đúng một `V2Persistence`; startup gate
fail-closed nếu checksum migration, danh sách bảng hoặc metadata không khớp. Không còn
legacy migration, model registry, dual-write, compatibility view hoặc `sync({ alter: true })`.

- ID database dùng `BIGINT` và serialize qua HTTP dưới dạng chuỗi khi có thể vượt giới hạn
  an toàn của JavaScript.
- Tiền dùng `DECIMAL(19,4)`; không tính tiền bằng floating point.
- Order, payment và inventory mutation dùng transaction, row lock, idempotency/outbox phù hợp.
- Migration là release job riêng; API startup chỉ kiểm tra, không tự thay schema.

Chi tiết schema và lệnh vận hành: [Database V2](../database-v2/README.md). Lý do cutover:
[ADR-0002](../adr/0002-database-v2-fresh-cutover.md).

## Phân bổ mã nguồn

```text
apps/
  api/src/
    modules/<capability>/
      application/       use case, port và transaction orchestration
      domain/             (chưa có module nào dùng; xem backend.md về lộ trình)
      interfaces/http/    route, DTO, controller/handler
      persistence/        Sequelize repository cho V2
    database/v2/          registry typed, migration, seed, runtime gate
    routes/               composition root V2 theo capability
    workers/              process nền độc lập
    config/               parse/validate cấu hình runtime
    middlewares/          HTTP cross-cutting concerns
    infrastructure/       adapter provider bên ngoài
  web/src/                React UI, service, state và contract parser
  ai-service/app/
    main.py               composition root và lifecycle
    api/                  FastAPI routes, chat DTO, request logging middleware
    application/          use case, ports và product mapper
      contracts/          validation, chat result, intent, answer, evidence, state, tool inputs
    domain/               Product/UserSignal; không HTTP serialization
    infrastructure/       PostgreSQL, Qdrant, Gemini adapters
    scripts/              catalog sync và RabbitMQ consumer entry points
infra/                    PostgreSQL, Redis, Qdrant, RabbitMQ cho local/staging
```

Không ép mọi module phải có đủ folder rỗng. Capability phức tạp dùng các layer trên; module
provider nhỏ có thể phẳng, miễn dependency vẫn hướng vào domain/application. Route chỉ ghép
middleware/validation/handler; DTO Zod `.strict()` chặn field ngoài; luật nghiệp vụ không đặt
trong route.

AI service được sắp xếp lại ngày 2026-10-25 theo AG01-R; chi tiết và thứ tự đọc ở
[README AI service](../../apps/ai-service/README.md). Registry shared-fixture schemas nằm
trong tests, không trong domain. HTTP/OpenAPI và các JSON Schema AG01 giữ nguyên.

## Pattern và nguyên tắc

- **SRP:** bootstrap, transport, use case, persistence và worker có vòng đời riêng.
- **DIP/Ports and Adapters:** application phụ thuộc port; provider/ORM là adapter thay thế được.
- **Composition root:** `routes/api-v2.ts` và `main.ts` là nơi wiring dependency, không service locator.
- **Factory/DI:** app/router/use case nhận dependency để unit/integration test không cần listen port.
- **Transactional outbox:** sự kiện chỉ được publish sau khi mutation PostgreSQL commit.
- **Fail closed:** schema sai, access context không hợp lệ hoặc dependency bắt buộc thiếu thì từ chối chạy/thao tác.
- **Observability:** log JSON + request ID; không log body, token, OTP, mật khẩu hoặc API key.

## Ranh giới deploy và scale

Web, API, AI HTTP, outbox publisher, inventory-expiry worker, payment-reconciliation worker và AI catalog indexer là các
process độc lập. Có thể chạy chung bằng Compose để rehearsal, nhưng production scale/release
từng process. Staff realtime handoff chỉ được bật khi policy/authorization tương ứng hoàn tất;
không nới quyền bằng room membership hoặc payload do client tự khai.

## Technical debt còn lại

1. Frontend còn component/page lớn và cấu trúc chưa theo feature; nên chuyển dần sang
   `features/<feature>/{api,components,hooks,schema,types}` ([frontend](frontend.md)).
2. Cần bổ sung tracing, metrics, dashboard/SLO và alert ngoài structured log hiện có.
3. Google OAuth V2 và staff Socket handoff còn là capability follow-up; không được giả lập bằng
   đường legacy đã xóa.
4. Trước production với dữ liệu thật phải có backup, rehearsal migration, capacity test và
   runbook rollback; kết quả fresh local không thay thế các bước này.

## Trạng thái kỹ thuật

- Source ứng dụng đã chuyển sang TypeScript/TSX hoặc Python; không còn source JS.
- API đã cutover hoàn toàn sang Database V2 typed; HTTP boundary dùng Zod DTO strict.
- FastAPI strict với Mypy và có test bằng dependency injection.
- Frontend không còn `@ts-nocheck`/`any`; còn một số component lớn (ví dụ `Register.tsx`) và
  cấu trúc thư mục chưa theo feature. Xem [kiến trúc frontend](frontend.md).
- Các UI chưa có policy V2 an toàn (quản trị account/customer, staff chat, xóa branch) đã
  được ẩn; không còn trình bày nút gọi endpoint 404. API [quản lý mã giảm giá](../../specs/040-shop-vouchers/spec.md) yêu cầu quyền theo shop hoặc nền tảng.
- Widget chatbot đã là TSX typed, có trạng thái loading/error và giữ kết quả sản phẩm theo
  từng lượt trả lời; phần màn hình lớn còn lại cần tách dần theo feature.
- Database V2 đã chuẩn hóa BIGINT/DECIMAL/FK/index; migration dữ liệu production vẫn cần
  initiative, backup và rehearsal riêng.
