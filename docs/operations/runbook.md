# Runbook vận hành

Cập nhật: 2026-12-26. Phân mức và phối hợp: [xử lý sự cố](incident-response.md). Triển khai: [deployment.md](deployment.md). Kiến trúc: [overview](../architecture/overview.md).

## Process và health check

| Process | Health / dấu hiệu sống | Ghi chú |
| --- | --- | --- |
| Web (Nginx) | `GET /` 200 | Static + proxy `/api` |
| API | `GET /health/live` | Fail-closed khi schema DB sai revision |
| AI | `GET /health/live` (cổng 8000, private) | Chạy được không cần Gemini (TF-IDF) |
| Outbox publisher | log `outbox.v2.broker_ready`, `outbox.v2.event_published` | Cần RabbitMQ. Chỉ gửi `catalog.product.*`; `commerce.order.*` nằm lại với `attempts = 0` là đúng |
| Reservation expiry | log `inventory_reservation.expiry_worker_started`, `inventory_reservation.hold_expired` | Bắt buộc chạy, nếu không hàng giữ không được nhả. Một process phục vụ mọi shop |
| Payment reconciliation | log `payment.reconciliation_worker_started`, `payment.reconciliation_asked` | Bắt buộc chạy khi có shop nhận VNPay, nếu không đơn khách bỏ dở giữ hàng mãi. Chạy hai process cũng an toàn |
| AI catalog indexer | log `catalog.event.consumer_started` | Profile `ai-indexing`. Một process phục vụ mọi shop |

## Studio, ảnh và trợ lý

Cấu hình hai biến Actions `VITE_STORE_STUDIO_ENABLED` và `VITE_STORE_ASSISTANT_ENABLED` khi build web. Cả hai mặc định `false`. Dựng lại image nếu thay đổi. Bật `V2_STORE_STUDIO_ENABLED` ở API cho Studio. Chỉ bật `STORE_ASSISTANT_ENABLED` và profile `store-assistant` khi đã cấu hình AI theo [hướng dẫn](configuration.md). Nếu AI không khởi động, kiểm danh mục và đặt đơn riêng. Chat có thể trả 502. API vẫn xóa phiên hết hạn khi khởi động và mỗi phút sau lần quét trước, kể cả khi trợ lý tắt.

Giới hạn của mỗi tệp ảnh là 5 MiB. Đặt proxy ngoài cho phép thân yêu cầu ít nhất 6 MiB ở `/api/` để còn chỗ cho multipart. Kiểm 2 MiB, 5 MiB và 5 MiB + 1 byte qua cả proxy ngoài. Ca cuối cần lỗi `PHOTO_TOO_LARGE` của API.

Khi cho phép tải ảnh, chạy thêm một worker dọn ảnh với cùng database và tài khoản Cloudinary của API. Kiểm đúng môi trường trước khi chạy vì worker xóa tệp thật.

```bash
docker compose --env-file .env.production -f compose.production.yml --profile media-cleanup up -d media-cleanup
docker compose --env-file .env.production -f compose.production.yml --profile media-cleanup logs --tail 50 media-cleanup
```

Theo dõi số job `catalog.shop.media_%` chưa có `published_at` trong `outbox_events`. Ảnh bỏ dở chờ 5 phút. Khi nhà cung cấp lỗi, kiểm `last_error` và `attempts`. Worker thử lại sau khi khóa hết hạn, sau 20 lần lỗi của ảnh shop thì chờ một giờ giữa các lần thử.

## Tra log theo request

Mọi log là JSON có `requestId`. Lấy `X-Request-ID` từ response/lỗi phía người dùng rồi lọc log
API và AI theo giá trị đó. Lỗi dependency bị chuyển thành `*_unavailable` có log
`application.dependency_failed` kèm `scope` (ví dụ `commerce.order-checkout`).

## Cảnh báo cho người trực

Cho bộ lập lịch của máy chủ chạy lệnh này mỗi 5 phút. Lệnh chỉ đọc database, không cần worker nào, nên vẫn báo được khi worker đã chết.

```bash
docker compose --env-file .env.production -f compose.production.yml exec -T api npm run --silent ops:check:prod
```

Chạy từ thư mục phát hành. Kiểm tra `docker compose --env-file .env.production -f compose.production.yml ps api` đúng project đang phục vụ. Nếu triển khai với `-p`, dùng cùng tên project ở cả hai lệnh. Ở máy phát triển dùng `npm run ops:check --workspace @sales/api`.

| Mã kết thúc | Nghĩa | Việc của bộ lập lịch |
| --- | --- | --- |
| 0 | Bình thường | Không làm gì |
| 1 | Log `operations.attention_needed` nêu tên và số trường hợp | Báo người trực |
| 2 | Không đọc được database | Báo người trực, mức SEV1 |

Nếu chính lệnh không chạy được, chẳng hạn container API đã dừng, bộ lập lịch cũng phải báo.

| Tên trong log | Nghĩa | Xử lý |
| --- | --- | --- |
| `payments_unclear_for_an_hour` | Khoản VNPay chưa rõ kết quả quá một giờ | Kiểm tra worker đối soát, rồi xem giao dịch ở trang merchant. Không sửa tay bảng `payments` |
| `cancelled_orders_holding_money_for_a_day` | Đơn đã hủy mà shop còn giữ tiền quá một ngày | Nhắc chủ shop hoàn tiền trong mục Đơn hàng |
| `holds_past_their_end` | Giữ quá hạn 10 phút chưa được nhả, chưa thấy khoản thanh toán cản trở | Kiểm tra trạng thái đơn, hoàn tiền và log worker hết hạn trước khi khởi động lại |
| `holds_protected_by_payment` | Quá 10 phút, đã thu tiền hoặc thanh toán chưa rõ kết quả, kể cả lỗi VNPay chưa có chứng cứ cuối cùng | Kiểm đối soát, bàn giao hoặc hoàn tiền. Không tự nhả tồn |
| `design_sessions_past_retention` | Phiên trợ lý còn trong cơ sở dữ liệu sau hạn hơn 5 phút | Kiểm API và log `store_assistant.retention`, khôi phục kết nối DB và kiểm lại sau lần quét kế tiếp |
| `stock_below_active_holds` | Tồn ít hơn số đang giữ | Ngừng bán SKU đó, đối soát `inventory_movements` |
| `holds_of_cancelled_orders`, `vouchers_held_by_cancelled_orders` | Đơn đã hủy còn giữ hàng hoặc voucher | Lỗi phần mềm. Ghi issue, sửa bằng script có người thứ hai đọc |
| `refunds_over_the_payment` | Hoàn nhiều hơn đã thu | SEV1. Dừng hoàn tiền và đối soát với VNPay |
| `pickup_orders_at_a_warehouse` | Đơn chờ nhận ở nơi không đón khách | Liên hệ chủ shop để đổi điểm nhận |

Câu truy vấn: [`open_exceptions.sql`](../sql/open_exceptions.sql). Log chỉ có số đếm, không có dữ liệu khách.

## Tắt riêng một phần

**Dịch vụ AI.** Dừng container `ai-service` và `store-assistant`. Khách vẫn xem hàng, đặt đơn và thanh toán. Chat báo tạm thời không trả lời được.
Trợ lý dựng cửa hàng tắt bằng `STORE_ASSISTANT_ENABLED=false`, chủ shop vẫn sửa trang bằng tay.

**Một shop.** Quản trị nền tảng gọi API sau. Chưa có màn hình cho việc này.

```http
POST /api/v1/platform/stores/{storeId}/suspend
Idempotency-Key: <mã mới>

{ "reason": "policy" }
```

Khách không vào mua được ở shop đó, chủ shop vẫn xem được đơn cũ, tiền đang về vẫn được ghi nhận. Mở lại bằng `/resume` với
`{ "reason": "owner_request" }`. Shop khác không bị ảnh hưởng.

**Trang giới thiệu.** Đặt ở nơi lưu trữ tĩnh và tên miền riêng theo [hướng dẫn](../../apps/landing/README.md), để vẫn mở được khi hệ thống bán hàng dừng.

Cả ba cách đã thử ngày 2026-12-26, [biên bản](../platform/evidence/acceptance-2026-12-26.md).

## Sự cố thường gặp

| Triệu chứng | Kiểm tra | Xử lý |
| --- | --- | --- |
| API không khởi động, báo schema | `npm run db:migrate:status --workspace @sales/api` | Chạy migration job đã review; **không** reset DB production |
| `/renew` hoặc `/admin/renew` trả 401 | Đối chiếu shop, trạng thái tài khoản, quyền, đổi mật khẩu, đăng xuất và giờ máy chủ. Kiểm tra hai hạn 2 giờ từ lần cấp và 12 giờ từ đăng nhập. | Đăng nhập lại tại shop bị từ chối. JWT cũ thiếu `sid` không gia hạn được. Không yêu cầu người dùng gửi JWT hay mật khẩu. |
| Gia hạn trả 503 hoặc 429 | Tra `requestId`, `rate_limit.redis_unavailable`, `rate_limit.failed` và `application.dependency_failed` với phạm vi `identity-access.renew` hoặc `identity-access.store-scope`. | 503 thì kiểm tra Redis và PostgreSQL. 429 thì chờ `Retry-After` (10 lần/phút/phiên). Giữ nguyên form. Nếu thấy lỗi `identity-access.logout`, Redis có thể đã không lưu thu hồi dù đăng xuất trả 200. |
| Đăng nhập trả 503 `RATE_LIMIT_UNAVAILABLE` | Redis | Khôi phục Redis (rate limit auth fail-closed có chủ đích) |
| Khách trả tiền VNPay nhưng đơn chưa cập nhật | Log `/vnpay/ipn` theo `vnp_TxnRef`, bảng `payment_events` | Kiểm tra IPN URL cấu hình ở cổng VNPay, firewall. Worker đối soát tự hỏi VNPay từ phút thứ 17. IPN idempotent nên cũng có thể yêu cầu VNPay gửi lại |
| IPN trả `99`, log có `payment.vnpay-payment-callback` | `PAYMENT_CONFIG_KEY` có còn khóa đã mã hóa cấu hình của khoản đó không | Đặt lại khóa cũ vào danh sách rồi khởi động lại. VNPay tự gửi lại IPN |
| Shop mất lựa chọn VNPay, log có `payment.shop-merchant` | Như trên | Như trên, hoặc chủ shop kết nối lại |
| Log `application.dependency_failed` với `payment.reconcile` | VNPay có trả lời không, `VNP_API_URL`, `PAYMENT_CONFIG_KEY` có còn khóa của shop đó không | Sửa cấu hình rồi khởi động lại worker. Khoản chưa rõ được giữ nguyên và hỏi lại |
| Khoản VNPay `pending` quá một giờ | Log worker đối soát. Trạng thái `07` (nghi gian lận) hoặc sai số tiền không được tự quyết | Xem giao dịch ở trang merchant của VNPay. Không sửa tay bảng `payments` |
| Tồn kho bị "kẹt" ở trạng thái giữ | Worker expiry có chạy không; `inventory_reservations` `active` quá hạn | Bật worker `V2_INVENTORY_RESERVATION_EXPIRY_ENABLED=true` |
| Bot trả lời không có sản phẩm mới | Outbox publisher, RabbitMQ queue, indexer | Chạy lại `sales-ai-sync-catalog` để dựng lại Qdrant từ PostgreSQL |
| Log `outbox.v2.publish_retry_scheduled` lặp lại | Queue `ai.catalog-indexer` có tồn tại không; cột `attempts`, `last_error` của `outbox_events` | Chạy AI catalog indexer một lần để tạo queue, rồi `sales-ai-sync-catalog` để bù sự kiện đã thử đủ 20 lần |
| Log `catalog.event.quarantined` | Queue `ai.catalog-indexer.quarantine`, header `x-quarantine-reason` | Sửa nơi phát nếu sai định dạng, chạy `sales-ai-sync-catalog` để bù, rồi xóa tin đã xem. Sự kiện phát trước T08a thiếu `storeId` nên vào đây là đúng |
| Log `catalog.event.retry` lặp lại | Trường `error` trong log: PostgreSQL, Qdrant hoặc Gemini | Khôi phục dịch vụ đó. Sự kiện tự chạy lại sau mỗi 5 giây |
| Mọi chat và gợi ý trả 502 sau khi cập nhật | Log AI có `422` thiếu `storeId` không | AI mới đang nhận lời gọi từ API cũ. Triển khai API |
| Khách báo khung hỗ trợ bị ngắt | Log API `socket.ended`, trường `reason` | `session_expired`: đăng nhập lại. `access_changed`: vai trò, hồ sơ hoặc trạng thái tài khoản vừa đổi trong shop ở `storeId` |
| Log `socket.recheck_failed` hoặc `socket.authorization_unavailable` | PostgreSQL. `connections` là số kết nối chưa kiểm được | Khôi phục PostgreSQL. Kết nối cũ được giữ, lượt sau tự kiểm lại. Kết nối mới bị từ chối cho tới lúc đó |
| Chat chậm/timeout | Đối chiếu `duration_ms`, `recommendations.semantic.timeout`, `recommendations.semantic.unavailable` và quota Gemini. Kiểm tra kết nối IPv4/IPv6 và Qdrant. | Tìm theo ngữ nghĩa có tối đa 2,5 giây cho cả embedding và Qdrant, sau đó dùng TF-IDF. Gợi ý và chat có tổng hạn 9 giây mỗi yêu cầu, thấp hơn `AI_SERVICE_TIMEOUT_MS` mặc định 10 giây. Nếu model chat lỗi hoặc hết thời gian, API trả 502 và web giữ câu hỏi để thử lại. Worker lập chỉ mục không dùng hạn tìm kiếm này. |
| Chat trả 502 | Tìm `chat.model.unavailable` với `provider_http_code=404` và `provider_status=NOT_FOUND` trong log AI. | Đổi `GEMINI_MODEL` sang model mà khóa hiện tại được dùng, rồi khởi động lại dịch vụ AI. |
| Form địa chỉ lỗi 502 | Log `address.directory`; `GHN_TOKEN`, `GHN_BASE_URL` | Sửa cấu hình GHN; cache 12 giờ giúp giảm ảnh hưởng |

## Dừng API

Khi nhận `SIGTERM`, API ngắt kết nối chat, chờ yêu cầu đang chạy tối đa 8 giây rồi thoát. Trình duyệt tự nối lại chat. Docker ngắt ngang sau 10 giây,
nên không đặt `stop_grace_period` ngắn hơn. Dừng gọn thì log có `server.shutdown_requested` rồi `server.stopped`.

## Diễn tập trước khi phát hành

```powershell
$env:PG_BIN = 'C:\Program Files\PostgreSQL\17\bin'
npm run db:rehearse --workspace @sales/api -- --out D:\backup
```

Máy chỉ có Docker thì đặt `PG_TOOLS_CONTAINER` bằng tên container PostgreSQL thay cho `PG_BIN`. Công cụ phải cùng phiên bản chính với server.

Lệnh chỉ đọc database trong `DATABASE_NAME`. Nó sao lưu vào thư mục đã chọn, phục hồi ra `<tên>_rehearsal`, so từng cột, nâng cấp bản sao
rồi so lại số tổng. Bản sao được xóa khi xong, thêm `--keep` nếu muốn xem. Tài khoản database cần quyền tạo database.

Đọc biên bản `.json` nằm cạnh file sao lưu:

| Mục | Phải thấy |
| --- | --- |
| `passed` | `true` |
| `restore.differences`, `upgrade.differences` | Rỗng. Có dòng nào thì không phát hành |
| `upgrade.rewritten` | Chỉ những bảng, cột mà migration trong `upgrade.migrations` cố ý đổi |
| `decisions` | Người phụ trách đã quyết định từng trường hợp khác 0. `open_orders` và `events_to_send` là việc đang làm dở, khác 0 là thường |
| `backup.seconds`, `restore.seconds`, `upgrade.seconds` | Thời gian dừng dự kiến là sao lưu cộng nâng cấp. Quay lại mất thêm thời gian phục hồi |

File sao lưu chứa dữ liệu khách hàng. Không để trong repository, không gửi qua chat.

## Rollback

1. Image được pin theo tag/SHA: deploy lại tag trước đó.
2. Migration database **chỉ tiến**. Nếu bản mới có migration, rollback app chỉ an toàn khi
   migration tương thích ngược; nếu không, khôi phục từ backup như dưới đây.
3. Viết postmortem theo [mẫu](incident-response.md#mẫu-postmortem).

API từ chối khởi động khi schema khác revision của nó, nên image cũ không chạy được trên database đã nâng cấp. Quay lại bằng bản sao lưu:

1. Dừng API và mọi worker. Giữ nguyên database hiện tại để đối soát, không ghi đè.
2. Tạo database mới và phục hồi:

   ```powershell
   createdb -h <host> -U <user> sales_before
   pg_restore --exit-on-error --single-transaction --no-owner -h <host> -U <user> -d sales_before <file>.dump
   ```

3. Trỏ `DATABASE_NAME` sang `sales_before`, deploy lại image cũ, kiểm tra `/health/live`.
4. Đơn và tiền phát sinh sau lúc sao lưu chỉ có ở database cũ. Đối soát và nhập lại có người duyệt trước khi mở bán.

Khi đã có đơn mới, ưu tiên sửa tiến bằng một migration khác. Đã thử cách này ngày 2026-12-26 giữa revision 16 và 17,
[biên bản](../platform/evidence/release-rehearsal-2026-12-26.md).

## Trước mỗi release

- [ ] CI xanh (typecheck, unit, integration, build, ruff, mypy, pytest).
- [ ] [Diễn tập](#diễn-tập-trước-khi-phát-hành) đạt trên bản sao dữ liệu thật.
- [ ] Biến môi trường production đủ (env schema tự chặn thiếu JWT/VNPay/reCAPTCHA/OTP).
- [ ] `ops:check` được lập lịch và kênh báo đã thử với mã 1 và 2.
- [ ] Ba worker và indexer đã deploy cùng phiên bản API.
- [ ] Kiểm tra [checklist bảo mật](../quality/security.md#checklist-release).
