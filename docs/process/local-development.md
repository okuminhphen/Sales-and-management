# Chạy và phát triển trên máy cá nhân

Cập nhật ngày 2026-12-27. Người mới đọc [onboarding](onboarding.md) trước. Xem thêm [cấu hình](../operations/configuration.md).

## Yêu cầu môi trường

- Node.js 22 trở lên và npm
- Python 3.12 trở lên
- Docker Desktop/Engine có Docker Compose
- Git

## Cài đặt và chạy

```powershell
Copy-Item .env.example .env
npm ci
npm run infra:up

cd apps/ai-service
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
cd ../..
```

Khởi tạo Database V2 local sau khi hạ tầng đã sẵn sàng. Runner kiểm tra manifest/checksum,
chỉ áp migration còn thiếu và seed có thể chạy lại an toàn. API không tự migrate khi startup;
nó fail-closed nếu schema không đúng revision đã build. Production vẫn cần backup, audit dữ
liệu và migration job được review theo [Database](../database.md).

```powershell
$env:V2_MIGRATIONS_ENABLED='true'
$env:V2_MIGRATIONS_TARGET_DATABASE='sale_and_managements_db'
npm run db:migrate --workspace @sales/api
npm run db:migrate:status --workspace @sales/api
npm run db:seed --workspace @sales/api
```

Cửa hàng `happyshop` cần một tài khoản chủ riêng, xem [Gán chủ cho `happyshop`](../database.md#gán-chủ-cho-happyshop).

Sau khi gán chủ, nếu muốn xem trang bán hàng có sẵn sản phẩm, giữ
`V2_MIGRATIONS_TARGET_DATABASE` trùng với `DATABASE_NAME` và chạy trên máy cá nhân

```powershell
npm run db:seed:demo --workspace @sales/api
```

Lệnh thêm 12 món vào bốn nhóm và nhập tồn tại hai điểm nhận hàng mẫu của `happyshop`.
Đặt `FRONTEND_URL` đúng địa chỉ web trước khi nạp vì mỗi ảnh được lưu bằng URL đầy đủ.
Nếu bị ngắt, chạy lại để hoàn tất các món còn thiếu. Lệnh không cộng thêm tồn cho món đã nhập.

Chạy từng ứng dụng ở ba terminal:

Trước khi chạy API/AI trực tiếp trên máy, dùng `npm run db:check` để kiểm tra
PostgreSQL theo `.env`. `DATABASE_PORT` phải là cổng Docker publish ra host; cấu hình local
mặc định là `5432`. Các service trong Docker network dùng `postgres:5432`.
Nếu máy đã có PostgreSQL cài trực tiếp (ví dụ Windows service) chiếm `5432`, đặt
`DATABASE_PORT=5434` (hoặc cổng trống khác) trong `.env`; Redis đổi tương tự bằng `REDIS_PORT`
kèm `REDIS_URL`.
Launcher cũng kiểm tra kết nối này trước khi mở ứng dụng.

```powershell
npm run dev:web
npm run dev:api
cd apps/ai-service; .venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Trên Windows, thay cho các lệnh chạy riêng, mở PowerShell ở gốc dự án và chạy
`.\start-local.cmd`. Bộ khởi động kiểm tra cấu hình, gọi `infra:up` rồi chạy Web, API,
AI, outbox và tiến trình nhả tồn quá hạn.

Trợ lý dựng shop mặc định tắt. Để bật, đặt `STORE_ASSISTANT_ENABLED`, `V2_STORE_STUDIO_ENABLED`,
`VITE_STORE_STUDIO_ENABLED` và `VITE_STORE_ASSISTANT_ENABLED` thành `true` trong `.env` ở gốc dự án.
Điền `AI_INTERNAL_TOKEN` và `GEMINI_API_KEY` trước khi khởi động. Không đưa hai giá trị này vào
biến `VITE_*`. Nếu thiếu cấu hình, bộ khởi động báo tên biến cần bổ sung trước khi mở dịch vụ.
Nếu worker tương ứng đang chạy trong Compose, bộ khởi động dừng để tránh chạy trùng.

Khi bật trợ lý, cùng lệnh trên mở thêm `StoreAssistant` và chờ `store_assistant.worker_started`
trong `.local-runtime/StoreAssistant.stdout.log`. Không cần mở thêm terminal. Bộ khởi động
kiểm tra HTTP của ba ứng dụng và chờ từng worker báo sẵn sàng với `LOG_LEVEL=info`.
Log từng dịch vụ nằm tại `.local-runtime/<Service>.stdout.log` và `.stderr.log`.

Dùng `stop-local.cmd` để dừng đúng các process do launcher tạo, có guard PID/start-time;
Docker và dữ liệu trong named volume vẫn được giữ.
Khi muốn dừng cả PostgreSQL, Redis, Qdrant và RabbitMQ, chạy `stop-infrastructure.cmd`;
script này cũng không xóa volume. Launcher không tự migrate, reset, seed database hoặc
cài dependency. Đây chỉ là tiện ích local, không thay đổi topology deploy độc lập.

- Web: `http://localhost:3000`
- API health: `http://localhost:8080/health/live`
- FastAPI/OpenAPI: `http://localhost:8000/docs`

Frontend đọc cấu hình build-time từ file `.env` ở root monorepo. Google OAuth hiện được
đóng fail-closed kể cả khi máy còn `VITE_GOOGLE_CLIENT_ID`: Database V2 chưa có provider
subject bất biến để liên kết account an toàn. Đăng nhập email/mật khẩu và đăng ký OTP vẫn
hoạt động. Chỉ bật lại Google sau một schema revision + account-linking spec riêng.

`venv` chỉ cần tạo và cài package lần đầu (hoặc sau khi đổi dependency). Khi chạy lại,
gọi trực tiếp Python trong `.venv` như lệnh trên; không bắt buộc activate môi trường.

Có thể rehearsal toàn bộ container bằng `npm run rehearsal:up` sau khi network hạ tầng
được tạo bởi `npm run infra:up`. Một lệnh Compose chỉ là tiện ích local, không có nghĩa
ba ứng dụng bị gộp thành một tiến trình khi deploy.

Khi đã đặt `GEMINI_API_KEY`, chạy một lần để index catalog hiện hữu và bật worker đồng bộ:

```powershell
cd apps/ai-service
.venv\Scripts\sales-ai-sync-catalog.exe
cd ../..
npm run rehearsal:up -- --profile ai-indexing
```

Worker API `outbox:publish:v2` phát event PostgreSQL đã commit sang RabbitMQ; `ai-catalog-indexer`
nhận event, đọc lại sản phẩm trong shop của event rồi upsert/delete vector Qdrant. Hai worker là process deploy độc lập, không chạy
trong request HTTP. Qdrant chỉ là read-model: PostgreSQL vẫn là nguồn dữ liệu chuẩn.

Khi không dùng launcher/Compose, chạy thêm hai terminal worker dưới đây. Cần cả outbox
publisher và expiry worker để event được phát và reservation chưa thanh toán quá hạn
được nhả an toàn. Không chạy thêm host worker khi Compose đã quản lý cùng worker.

```powershell
# Terminal outbox
$env:V2_OUTBOX_PUBLISHER_ENABLED='true'
npm run outbox:publish:v2 --workspace @sales/api

# Terminal expiry riêng
$env:V2_INVENTORY_RESERVATION_EXPIRY_ENABLED='true'
npm run inventory-reservation:expire --workspace @sales/api

# Terminal đối soát VNPay, chỉ khi thử thanh toán VNPay
$env:PAYMENT_RECONCILE_ENABLED='true'
npm run payment:reconcile --workspace @sales/api

# Chỉ khi chạy thủ công và đã bật trợ lý trong .env trước khi mở Web, API và AI
npm run store-assistant:work --workspace @sales/api
```

Muốn chạy trợ lý bằng Compose, bật hồ sơ `store-assistant`. Local/production Compose đều
chạy các worker bằng compiled JS của image API, với flag
enable tường minh. Production worker chỉ cần cấu hình PostgreSQL, `NODE_ENV`/`LOG_LEVEL` và
RabbitMQ đối với outbox; không cần JWT, email hay reCAPTCHA. Chỉ worker đối soát cần khóa thanh toán và địa chỉ API của VNPay. API HTTP vẫn
giữ các guard production riêng. `outbox.v2.broker_ready` và
`inventory_reservation.expiry_worker_started` cho biết startup; theo dõi thêm
`outbox.v2.event_published`, `inventory_reservation.hold_expired` và log retry/error
để biết tiến độ. Broker readiness không tự chứng minh mọi event đã có consumer binding.

## Dọn ảnh và đối soát trên Windows

Sau khi launcher báo sẵn sàng, mở PowerShell riêng ở gốc repo cho từng worker cần thử. Dùng database và thông tin nhà cung cấp dành riêng cho thử nghiệm. Chỉ chạy một cách cho mỗi worker.

- Với Cloudinary thử nghiệm đã cấu hình đủ ba biến `CLOUDINARY_*`, chạy hai dòng sau. Worker có quyền xóa ảnh hết tham chiếu.

```powershell
$env:BANNER_MEDIA_CLEANUP_ENABLED = "true"
npm.cmd run banner-media:cleanup --workspace @sales/api
```

- Để diễn tập VNPay, kiểm tra `PAYMENT_CONFIG_KEY` trùng với API và `VNP_API_URL` trỏ sandbox rồi chạy hai dòng sau.

```powershell
$env:PAYMENT_RECONCILE_ENABLED = "true"
npm.cmd run payment:reconcile --workspace @sales/api
```

Dừng bằng Ctrl+C. Nếu chạy cả ứng dụng bằng Compose, dùng `docker compose --profile media-cleanup up -d media-cleanup` cho ảnh và `docker compose up -d payment-reconciliation` cho đối soát. Xem [cảnh báo](../operations/runbook.md#cảnh-báo-cho-người-trực).

## Hạ tầng local

`npm run infra:up` khởi động bốn hạ tầng độc lập. Hiện API/AI đã dùng PostgreSQL và Redis;
Qdrant và RabbitMQ được dùng bởi luồng index catalog bất đồng bộ. API ghi transactional
outbox trong cùng transaction với cập nhật catalog; publisher phát `catalog.product.*`, còn
worker AI index vào Qdrant. Khi không cấu hình Gemini, AI vẫn chạy với TF-IDF fallback và
profile `ai-indexing` không cần bật.

| Service | Cổng localhost | Vai trò |
| --- | --- | --- |
| PostgreSQL | `5432` (`DATABASE_PORT`) | Nguồn dữ liệu nghiệp vụ chuẩn |
| Redis | `6379` (`REDIS_PORT`) | Cache, rate limit, Socket.IO adapter |
| Qdrant | `6333` HTTP/dashboard, `6334` gRPC | Vector search cho embedding sản phẩm |
| RabbitMQ | `5672` AMQP, `15672` management UI | Queue cho đồng bộ embedding/retry tác vụ nền |

Cả bốn service chỉ bind vào `127.0.0.1`. Qdrant và RabbitMQ yêu cầu credential từ `.env`; tất cả có named volume
để giữ dữ liệu local. Qdrant có endpoint liveness `http://localhost:6333/healthz` và dashboard
`http://localhost:6333/dashboard`; RabbitMQ management UI ở `http://localhost:15672`.

## Kiểm tra trước khi đẩy code

```powershell
npm run typecheck
npm test
npm run build

cd apps/ai-service
ruff check .
mypy app
pytest
```

CI chạy Node typecheck/test/build, Python Ruff/Mypy/Pytest và integration test với PostgreSQL,
Redis bằng container tạm. Hai integration test infrastructure tự bỏ qua ở local nếu chưa
bật `RUN_INFRASTRUCTURE_TESTS=true`.

Integration test cần một database có hậu tố `_test`, xem [cách bật](../database.md#integration-test).
