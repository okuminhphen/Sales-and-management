# Hướng dẫn triển khai

Cập nhật: 2026-12-22. Đánh số và gắn tag: [quy trình release](../process/release.md). Biến môi trường: [cấu hình](configuration.md).

| File | Dùng để |
| --- | --- |
| `infra/compose.infrastructure.yml` | PostgreSQL, Redis, Qdrant, RabbitMQ cho local/staging |
| `compose.yml` | Dựng ba ứng dụng để rehearsal |
| `compose.production.yml` | Chạy ba image đã phát hành, không gồm PostgreSQL và Redis |
| `.github/workflows/release-images.yml` | Đẩy image API, Web và AI lên GHCR khi có tag `v*` |

## Monorepo không đồng nghĩa monolith

Một repository và một lệnh local không biến hệ thống thành một ứng dụng duy nhất. Release
gồm ba image độc lập:

| Image | Runtime | Phạm vi truy cập |
| --- | --- | --- |
| `sales-web` | React static assets qua Nginx/CDN | public |
| `sales-api` | Node.js REST + Socket.IO | qua reverse proxy |
| `sales-ai` | FastAPI chat/recommendation | private, chỉ API gọi |

PostgreSQL, Redis, Qdrant và RabbitMQ là hạ tầng riêng. `compose.yml` chỉ giúp rehearsal nhiều
container.

## Topology khuyến nghị

- Web là immutable static assets sau CDN/Nginx.
- API là stateless container; file upload phải lưu Cloudinary/object storage.
- AI deploy độc lập để scale CPU/RAM và release không ảnh hưởng API.
- Production dùng managed PostgreSQL/Redis có backup, replication, TLS và monitoring. Khi bật
  semantic search hoặc worker, dùng Qdrant/RabbitMQ managed hoặc cluster riêng; không public
  các cổng này ra Internet.
- Reverse proxy `/api`, `/uploads`, `/socket.io` về API để giữ same-origin.

## Rehearsal local

```powershell
Copy-Item .env.example .env
npm run infra:up
$env:V2_MIGRATIONS_ENABLED='true'
$env:V2_MIGRATIONS_TARGET_DATABASE='sale_and_managements_db'
npm run db:migrate --workspace @sales/api
npm run db:seed --workspace @sales/api
npm run rehearsal:up
```

`infra/compose.infrastructure.yml` tạo network `sales-infrastructure`; `compose.yml` cho ba
app tham gia network này. Web chạy cổng 3000, API 8080, AI chỉ expose nội bộ. API có runtime
gate và sẽ không khởi động nếu Database V2 chưa đủ 58 bảng, migration checksum sai hoặc còn
schema ngoài allowlist.

## Production trên một VPS

CI publish ba image lên GHCR với Git SHA/tag immutable. Copy file env mẫu và lưu giá trị
thật bằng secret store của server:

```powershell
Copy-Item .env.production.example .env.production
docker compose --env-file .env.production -f compose.production.yml config
docker compose --env-file .env.production -f compose.production.yml pull
docker compose --env-file .env.production -f compose.production.yml up -d
```

Đặt Caddy/Nginx/Traefik trước `${WEB_BIND_ADDRESS}:${WEB_PORT}` để cấp TLS. Deploy riêng
một thành phần:

```powershell
docker compose --env-file .env.production -f compose.production.yml pull api
docker compose --env-file .env.production -f compose.production.yml up -d --no-deps api
```

Thay `api` bằng `web` hoặc `ai-service`. Database migration là release job one-off, không
chạy tự động khi API startup. Image API phải chạy `node dist/database/v2/migrate.js up` bằng
job có credential riêng trước khi rollout API phụ thuộc schema mới.

Ví dụ job dùng chính image/credential của service API; target phải khớp `DATABASE_NAME`:

```powershell
$database = 'sale_and_managements_db' # phải giống DATABASE_NAME trong secret/env production
docker compose --env-file .env.production -f compose.production.yml run --rm `
  -e V2_MIGRATIONS_ENABLED=true `
  -e V2_MIGRATIONS_TARGET_DATABASE=$database `
  api node dist/database/v2/migrate.js up
```

Secret manager/CI nên inject target trực tiếp; không ghi cờ migration vào cấu hình API chạy
thường xuyên. Seed super-admin là bootstrap có kiểm soát, không phải job chạy mỗi release.

## Managed platform

- Publish `apps/web/dist` lên CDN/static hosting hoặc chạy web image.
- Chạy API và AI thành hai service; chỉ public API, AI ở private network.
- Dùng managed PostgreSQL/Redis và edge routing cho `/api`, `/socket.io`.
- Pipeline nên trigger theo path để thay đổi web không redeploy AI.

## Thứ tự release

1. Backup PostgreSQL và kiểm thử restore; rehearsal forward migration V2 trên bản sao production.
   Fresh local cutover không thay thế audit hoặc migration dữ liệu thật.
2. Chạy typecheck, unit/integration test và build trong CI.
3. Chạy backward-compatible migration V2 bằng job riêng; xác nhận checksum và zero pending.
4. Deploy API, AI, rồi web; kiểm tra `/health/live` sau từng bước. API đi trước vì AI từ chối lời gọi thiếu `storeId`,
   còn AI bản cũ bỏ qua tham số này. Lần đầu lên bản có T08b, chạy `sales-ai-sync-catalog` sau khi deploy AI.
   Lần đầu lên bản có T08c, tên phòng Socket.IO đổi: khi hai bản API chạy cùng lúc, tin chat không chuyển trực tiếp giữa hai bản.
   Tin vẫn được lưu và hiện khi khung chat nối lại.
   Lần đầu lên bản có T09a cũng deploy API trước web, vì trang `/s/{slug}` cần `GET /shops/{slug}`. Đường dẫn cũ không đổi.
   Bản có T09c cũng vậy, vì khu quản trị theo shop cần `GET /stores/{storeId}`. `/admin` không đổi.
5. Smoke test login, catalog, cart, checkout, điều chuyển kho, chat, reconnect WebSocket và payment callback.
6. Theo dõi error rate, latency, DB pool, Redis memory, socket connections và provider failures.

Zero-downtime schema dùng expand/migrate/contract: thêm field tương thích, deploy code,
backfill, rồi xóa field cũ trong release sau.

## Checklist bảo mật và scale

- HTTPS; cookie `Secure`, `HttpOnly`, `SameSite`; xoay vòng JWT secret mạnh.
- Secret nằm trong secret manager, không nằm trong image hoặc Git.
- Cấu hình `PAYMENT_WEBHOOK_SECRET`; webhook không chữ ký phải bị từ chối.
- CORS theo allowlist; xác thực Socket.IO handshake và room membership.
- Redis adapter cho nhiều API replica; sticky session nếu còn long-polling.
- Redis phải khả dụng cho rate limit chat hiện tại; đặt `CHAT_RATE_LIMIT_MAX` và
  `CHAT_RATE_LIMIT_WINDOW_SECONDS` theo lưu lượng thực tế. Thêm rate limit riêng cho auth,
  payment và idempotency key cho order/payment callback.
- Chuyển tiếp `X-Request-ID` từ reverse proxy. Thu thập JSON log của `sales-api` và
  `sales-ai-service`; không index request body, token hoặc API key.
- CPU/RAM limits, autoscaling, distributed trace, metrics và alert.
- Nâng Multer/Cloudinary adapter theo một thay đổi được kiểm thử riêng trước production.

## Rollback

- Image luôn pin SHA/tag để quay về bản trước.
- Rollback app trước nếu migration còn backward-compatible.
- Không tự động down-migration dữ liệu production; khôi phục backup chỉ theo runbook đã rehearsal.
- Sau rollback phải chạy smoke test và ghi incident timeline.
