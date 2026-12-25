# Kiến trúc đích · Nhiều shop, bốn giải pháp và agent dựng trang

Cập nhật 2026-12-19 · Thiết kế đích · [ADR-0003](../adr/0003-multi-store-platform.md) · [Nền tảng V2](../architecture/overview.md) · [Database](database.md)

Đã có [Studio M1a](studio-m1a.md) cho chủ shop tạo và sửa nháp với lựa chọn bật riêng. Agent thiết kế, phân quyền theo chi nhánh của nhiều shop và public checkout chưa chuyển sang kiến trúc đích.

## 1. Trang giới thiệu và hệ thống bán hàng

[Landing page tĩnh](../../apps/landing/index.html) có mã và cách phát hành riêng trong [apps/landing](../../apps/landing/README.md). Host giới thiệu dùng origin độc lập với Web React và API. Tài nguyên đặt cục bộ, không truy vấn dữ liệu shop, không cần đăng nhập. Nếu hệ thống chính dừng, khách vẫn đọc được nội dung, xem bốn giải pháp và trải nghiệm Studio mô phỏng. Đăng ký, tạo shop thật, đơn và thanh toán thật cần dịch vụ chính hoạt động. Đặt trên cùng máy hoặc cùng proxy duy nhất vẫn có rủi ro dừng đồng thời. Chưa triển khai hosting bên ngoài.

Trong hệ thống thật, giải pháp `general` dùng trang chủ tổng hợp với vùng chọn danh mục. Bộ lọc và thuộc tính lấy từ hồ sơ từng danh mục, giao dịch dùng cùng shop và SKU. Các giải pháp chuyên ngành và tổng hợp phải vượt [ma trận kế thừa](specs/online-retail.md), gồm VNPay tách theo shop.

Dùng một mã nguồn Web React 19/Vite, một backend Express/TypeScript tổ chức theo module, một dịch vụ FastAPI Python 3.12 và worker triển khai riêng. PostgreSQL 17 giữ dữ liệu nghiệp vụ. Redis hỗ trợ cache, hạn mức, realtime. RabbitMQ nhận event đã commit qua outbox. Qdrant là chỉ mục có thể dựng lại. Shop mới thêm dữ liệu cấu hình và quyền, không cần nhân bản ứng dụng.

```mermaid
flowchart LR
  Visitor["Người tìm hiểu"] --> Static["Landing + demo tĩnh · host riêng"]
  Static -.->|Liên kết mở ứng dụng thật| Seller
  Seller["Chủ shop · /studio"] --> Web["React · editor và preview"]
  Buyer["Khách · /s/:slug"] --> Web
  Ops["Vận hành · /platform"] --> Web
  Web -->|HTTP + Socket.IO| API["Express · định tuyến shop và phân quyền"]
  API --> Stores["Shop, quyền và xuất bản"]
  API --> Catalog["Ngành, sản phẩm và tồn"]
  API --> Commerce["Giỏ, đơn và tiền"]
  API --> Builder["Điều phối thiết kế"]
  Stores & Catalog & Commerce & Builder --> SQL[("PostgreSQL + outbox")]
  API --> Cache[("Redis")]
  SQL --> Publisher["Outbox publisher"]
  Publisher --> MQ["RabbitMQ"]
  MQ --> Worker["Worker thiết kế · Node"]
  Worker --> SQL
  Worker -->|Yêu cầu giới hạn| Designer["FastAPI · agent thiết kế"]
  API -->|Tiếp nhận mô tả| Designer
  API -->|Chat khách mua| Advisor["FastAPI · tư vấn sản phẩm"]
  MQ --> Indexer["Worker chỉ mục"]
  Indexer --> Vector[("Qdrant theo shop")]
  Advisor --> Vector
  Advisor -->|Đọc theo shop| SQL
```

## 2. Phần phải đổi trong repo

| Điểm nối hiện tại | Thay đổi đích |
| --- | --- |
| [AppRoutes](../../apps/web/src/routes/AppRoutes.tsx), layouts và Redux | Host giới thiệu tách riêng. Trên host ứng dụng, `/start` khởi tạo, `/studio/:storeId` thiết kế, `/stores/:storeId/admin` quản trị bán hàng, `/s/:slug/*` storefront, `/platform` vận hành. `/s/:slug/*` (T09a) và `/stores/:storeId/admin` (T09c) đã có: [ShopProvider](../../apps/web/src/providers/ShopProvider.tsx) tạo ngữ cảnh theo URL, đổi shop là tải lại trang nên trạng thái và request cũ bị bỏ. |
| [API composition](../../apps/api/src/routes/api-v2.ts), [access context](../../apps/api/src/modules/identity-access/application/access-context.ts) | Thêm modules `stores`, `storefront`, `store-builder`. Mở rộng identity-access cho scope store và branch, tải customer/employee theo shop. Kiểm quyền ở use case và repository. |
| [Catalog](../../apps/api/src/modules/catalog/persistence/shop-products.repository.ts), [checkout](../../apps/api/src/modules/commerce/persistence/order-checkout-v2.repository.ts) | Thay JOIN sizes, đọc giá hiệu lực và lựa chọn, kiểm mọi khóa theo shop. Cùng port định giá cho listing, quote, checkout và báo cáo. |
| [Gộp giỏ khách](../../apps/web/src/services/guestCartMerge.ts) và [Socket.IO](../../apps/api/src/socket-v2.ts) | Chuyển từ product + size sang variantId. Giỏ khách, phiên (T09a) và phòng realtime (T08c) đã theo shop. |
| [AI tư vấn](../../apps/ai-service/app/infrastructure/postgres_repository.py) và [contract AG01](../ai/ag01-contracts.md) | Tách phạm vi mọi truy vấn và chỉ mục. Tạo contract thiết kế riêng. Không đưa agent dựng shop vào `/bot/chat`. |
| [Runtime DB](../../apps/api/src/database/v2/runtime.ts), [seed](../../apps/api/src/database/v2/seed.ts) | Cập nhật theo từng revision. Bỏ cơ chế cấp mọi permission mới cho SUPER_ADMIN khi chuyển sang quyền nền tảng. Mọi mapping cũ được duyệt tường minh. |

Bên trong API, route dựng middleware và DTO, application điều phối transaction, persistence thực hiện truy vấn. Các module gọi port ứng dụng thay cho import controller của nhau. `stores` khởi tạo bằng một use case phối hợp các port tạo cấu hình ban đầu. Renderer chỉ đọc cấu hình đã chuẩn hóa. Checkout không phụ thuộc vào tên template hay kết quả AI.

## 3. Phân giải shop và giao tiếp

1. Request public dùng slug trong đường dẫn, admin dùng storeId, webhook dùng merchant_reference có định tuyến đã lưu và xác minh chữ ký trước khi ghi. Không lấy shop từ body, token tự khai hay giá trị mặc định khi thiếu. `GET /me/stores`, tạo shop và tiếp nhận mô tả là thao tác cấp tài khoản.
2. Đọc trạng thái shop, account và quyền mới nhất, kiểm sở hữu đối tượng và chi nhánh. Tài nguyên ngoài phạm vi trả 404, đã trong shop mà thiếu quyền thao tác trả 403. Tiếp tục dùng Bearer và kiểm tra tài khoản từ DB. Không tự thay cơ chế đăng nhập trong dự án này.
3. Bắt buộc truyền scope vào repository, kể cả count, export, khóa dòng, thống kê, tác vụ bù trừ và event. Không chỉ lọc ở UI. Ví dụ chữ ký TypeScript dự kiến theo [kiến trúc API](../architecture/backend.md).

```ts
type StoreScope = Readonly<{ storeId: string; accountId: string }>;
type FindOrder = (scope: StoreScope, orderId: string) => Promise<OrderView | null>;
```

4. Dùng `/api/v1`, envelope `{data}` hoặc `{error:{code,message,requestId}}`, Zod strict, ID và tiền dạng chuỗi, UTC, `X-Request-ID` theo [quy ước](../api/conventions.md). Lệnh tạo/ghi chống trùng nhận `Idempotency-Key` tối đa 120 ký tự, riêng checkout giữ `checkoutKey`. Khóa kèm actor, shop, hành động và hash canonical. Cùng khóa khác đầu vào trả 409. Intake chỉ đề xuất, không có hiệu ứng nghiệp vụ.
5. Cache trang theo `store:{id}:live:{revisionId}`, chỉ cache khung. Kiểm trạng thái và con trỏ live trước mỗi lần phục vụ, không cache chung preview, hồ sơ, quyền hay giá. Làm mất hiệu lực cache khi publish/suspend. Join room `store:{id}:order:{orderId}` sau khi kiểm quyền, ngắt khi mất quyền. Bỏ phản hồi hoặc event cũ nếu scope khác với tab đang mở.
6. Event gồm `eventId, storeId, eventType, aggregateId, occurredAt, schemaVersion`, dữ liệu tối thiểu. Consumer kiểm lại shop của đối tượng, xử lý lặp an toàn, ghi mã lỗi và đưa sự kiện thiếu phạm vi vào hàng cách ly. Không gán ngầm event thiếu storeId cho HappyShop.

## 4. Agent thiết kế

```mermaid
sequenceDiagram
  actor Owner as Chủ shop
  participant UI as Studio
  participant API as Express
  participant DB as PostgreSQL
  participant W as Worker
  participant AI as FastAPI
  Owner->>UI: Mô tả nhu cầu
  UI->>API: Tiếp nhận mô tả
  API->>AI: Gợi ý ngành, tên, địa chỉ
  AI-->>API: Thông tin đề xuất
  API-->>UI: Chờ xác nhận thông tin
  Owner->>UI: Xác nhận hoặc dùng shop có sẵn
  UI->>API: Mở phiên, yêu cầu phương án
  API->>DB: Phiên, lượt queued
  API-->>UI: 202 và runId
  W->>DB: Claim lượt, đọc dữ liệu đúng shop
  W->>AI: Brief, khối, tài nguyên và ngân sách
  AI-->>W: Cấu hình có cấu trúc
  W->>DB: Kiểm lại quyền, lease và lưu bộ hợp lệ
  UI->>API: Đọc trạng thái và xem phương án
  API-->>UI: Ba phương án hoặc bản chỉnh
  Owner->>UI: Dùng bản này
  UI->>API: Apply kèm version
  API->>DB: Ghi revision nháp
  Owner->>UI: Duyệt và bấm Xuất bản
  UI->>API: Publish revision đã chọn
  API->>DB: Đổi live và ghi outbox
```

- **Hợp đồng riêng** cho lệnh của agent ở [store-builder.v1.json](../../contracts/store-builder.v1.json). Phần cấu hình trang và sản phẩm mẫu đã có ở [storefront-config.v2.json](../../contracts/storefront-config.v2.json) và [catalog-product.v1.json](../../contracts/catalog-product.v1.json), kiểm bằng Zod. Cấu hình trang và lệnh của agent còn được Pydantic kiểm ở dịch vụ AI. FastAPI nhận lệnh nội bộ `/internal/store-builder/intake` và `/internal/store-builder/propose`. Dùng xác thực dịch vụ, deadline và request ID. Kết quả chỉ quay lại worker hoặc API. Không nối trình duyệt trực tiếp tới AI.
- **Quyết định của agent** gồm nhận diện nhu cầu, hỏi khi mơ hồ, xếp hạng ba cách bố trí tương thích, đề xuất nội dung và thay đổi đúng vùng. Mỗi yêu cầu có dữ liệu giới hạn do API chuẩn bị. Renderer chỉ nhận cấu hình hợp lệ từ registry, không thực thi code tự sinh. Mô hình đặt sau port để chạy test giả lập và tắt độc lập.
- **Xử lý nền** lấy việc thẳng từ bảng `design_runs` bằng `FOR UPDATE SKIP LOCKED`, không qua RabbitMQ. Mỗi shop chỉ có một lượt và lượt cần trạng thái, hạn chót, khóa thuê ngay trong DB, nên thêm một hàng đợi chỉ thêm chỗ lệch. Worker kiểm lại owner và shop rồi lấy lease trước khi gọi AI ngoài transaction. Không đưa toàn bộ lịch sử người mua sang AI thiết kế. Worker kiểm DTO, kiểm bằng quy tắc nghiệp vụ, chỉ ghi khi phiên và lease còn hiệu lực. Nếu worker chết, tác vụ rà soát đánh dấu failed khi hết deadline, giải phóng hạn mức đồng thời. Không gọi mô hình lại với yêu cầu có kết quả chưa rõ. UI đọc trạng thái với khoảng chờ tăng dần và dừng khi kết thúc.
- **Nhật ký** gồm loại lượt, mã phiên giả danh, phiên bản hợp đồng, độ trễ, kết quả, lượng token đã biết. Báo riêng timeout chưa rõ chi phí. Không log mô tả thô, token bí mật hoặc cấu hình nháp. Xem [giới hạn và cơ chế dự phòng](specs/store-builder.md).
- **Chat mua hàng** cần storeId từ API xác thực nội bộ, filter trước truy hồi ở Qdrant, khóa riêng tập TF-IDF và đọc lại sản phẩm từ PostgreSQL cùng shop. Mỗi vector ghi `store_id`, mọi lệnh tìm và xóa đều lọc theo shop. Cô lập lịch sử, cache, recommendation và đồng bộ xóa. Nếu chưa đảm bảo phạm vi, đóng cả đường gọi cũ, worker index cũ và fallback dùng chung trước khi cho phép shop thứ hai.

## 5. Chuyển tiếp và vận hành

- Giữ `/` cũ trên host ứng dụng trong giai đoạn thử kín. Phát hành landing riêng và chuyển link nội bộ theo từng đợt. URL cũ như `/product/:id` chỉ redirect khi sản phẩm thuộc shop di trú đã xác minh. Đường admin cũ phải kiểm quyền lại. Tách giỏ cũ sang `happyshop` sau khi xác minh từng variant, giữ yêu cầu xác nhận cho mục không ánh xạ được.
- Kiểm kê route không có scope. Chỉ adapter đã ràng buộc cố định shop cũ mới được tồn tại tạm. Đóng route không có cách xác định phạm vi an toàn trước khi mở đa shop. Giữ callback thanh toán cũ cho tới khi đối soát xong. Không bật hai đường ghi khác nhau cho cùng nghiệp vụ.
- Cờ bật riêng cho đăng ký shop, agent, phát hành công khai, checkout và kênh ngoài. Khi AI lỗi, tắt riêng chức năng tạo phương án. Khi một shop lỗi, cô lập theo shop. Khi lỗi phạm vi, dừng luồng liên quan trên toàn hệ thống rồi kiểm toán trước khi mở lại.
- Theo dõi p95, tỷ lệ 403/404 bất thường, độ trễ outbox, queue AI trễ, phiên áp dụng lỗi, thanh toán chưa rõ, hold quá hạn và tồn bị lệch. Dùng log có request ID và định danh nội bộ tối thiểu. Tránh đưa ID shop không giới hạn vào nhãn metric.
