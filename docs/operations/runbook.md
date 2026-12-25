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

## Tra log theo request

Mọi log là JSON có `requestId`. Lấy `X-Request-ID` từ response/lỗi phía người dùng rồi lọc log
API và AI theo giá trị đó. Lỗi dependency bị chuyển thành `*_unavailable` có log
`application.dependency_failed` kèm `scope` (ví dụ `commerce.order-checkout`).

## Sự cố thường gặp

| Triệu chứng | Kiểm tra | Xử lý |
| --- | --- | --- |
| API không khởi động, báo schema | `npm run db:migrate:status --workspace @sales/api` | Chạy migration job đã review; **không** reset DB production |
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
| Chat chậm/timeout | `AI_SERVICE_TIMEOUT_MS`, quota Gemini | Giảm `RAG_PRODUCT_LIMIT`; bot vẫn chạy fallback |
| Form địa chỉ lỗi 502 | Log `address.directory`; `GHN_TOKEN`, `GHN_BASE_URL` | Sửa cấu hình GHN; cache 12 giờ giúp giảm ảnh hưởng |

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
- [ ] Ba worker và indexer đã deploy cùng phiên bản API.
- [ ] Kiểm tra [checklist bảo mật](../quality/security.md#checklist-release).
