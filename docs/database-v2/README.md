# Database V2

> **Engine: PostgreSQL 17 từ 2026-12-21** ([ADR-0004](../adr/0004-postgresql.md)). Các mục
> checkpoint Txx bên dưới ghi kết quả kiểm chứng trên MySQL 8.4 tại thời điểm đó và được giữ nguyên
> làm lịch sử. Lệnh và biến môi trường hiện hành dùng `DATABASE_*`.

Thư mục này là **nguồn sự thật được Git quản lý** cho hợp đồng schema Database V2 của
HappyShop. Artifact hiện tại là revision 21, gồm đúng **63 bảng nghiệp vụ** và **182 quan hệ**.
Bảng metadata do migration runner tạo ra không thuộc 63 bảng nghiệp vụ này. Revision 5 gắn mỗi bản ghi
vào một shop ([ADR-0003](../adr/0003-multi-store-platform.md)), revision 6 buộc mọi lệnh ghi nêu shop, revision 7 gắn hồ sơ hàng cho từng danh mục, revision 8 xếp lại index cho danh sách đơn và sản phẩm, revision 9 đưa shop vào khóa chính ([ADR-0005](../adr/0005-shop-primary-keys.md)), revision 10 thêm lựa chọn và giá theo SKU, revision 11 bỏ khóa riêng của `id` vì mọi câu truy vấn đã nêu shop, revision 12 bỏ bảng `sizes`, revision 13 thêm ba bảng của trợ lý dựng cửa hàng, revision 14 ghi cách trả tiền và hạn nhận hàng của đơn ([ADR-0006](../adr/0006-order-lifecycle.md)), revision 15 cho mỗi shop một tài khoản VNPay riêng ([ADR-0007](../adr/0007-shop-payment-secrets.md)), revision 16 ghi lúc hỏi lại VNPay của khoản chưa có kết quả, revision 17 thêm chỉ mục cho danh sách đơn cần xử lý và báo cáo bán hàng, revision 18 thêm chỉ mục cho đơn đã hủy, revision 19 thêm ảnh trang shop, revision 20 thêm [bộ đếm lượt theo ngày](../../specs/038-shop-visits/spec.md), revision 21 thêm mốc xử lý và chỉ mục [hộp thư của shop](../../specs/041-shop-inbox/spec.md). Các checkpoint bên dưới mô tả revision 4.

Trạng thái backend sau gỡ POS và sửa năm finding (2026-10-16): xem
[backend readiness validation](backend-readiness-validation.md) để biết kết quả
test, kiểm chứng worker, DB chính và các capability còn thiếu.

## Phạm vi và trạng thái

- [`target-schema.dbml`](./target-schema.dbml) mô tả schema đích đã được duyệt.
- [`migration-manifest.json`](./migration-manifest.json) khóa SHA-256 của từng migration V2
  theo nội dung nguồn TypeScript đã chuẩn hóa xuống dòng LF.
- DBML là hợp đồng thiết kế, **không phải SQL để chạy trực tiếp**.
- Baseline migration thực thi và kiểm chứng MySQL 8.4 được triển khai từng phần ở các task T04–T11.
- Runtime local đã cutover ngày 2026-09-28; V2 là persistence/schema duy nhất và source legacy
  đã bị xóa. Các mục theo Txx bên dưới là nhật ký checkpoint, không phải trạng thái runtime hiện tại.
- Cutover chỉ áp dụng cho database local mới, có guard rõ ràng; production/staging và backfill
  dữ liệu nằm ngoài initiative này.
- Trạng thái cuối chỉ có một schema và một write path; không duy trì dual-write hoặc view tương
  thích lâu dài.

Các file trong `.phunglm` lưu spec, review và lịch sử lập kế hoạch cho agent. Runtime, migration
và CI không được phụ thuộc vào `.phunglm`; mọi validation tự động phải đọc artifact trong thư mục
này.

## Quyết định kiến trúc

- [`ADR-0001`](../adr/0001-conversation-handoff-schema.md): hội thoại chung và cơ chế nhân viên
  tiếp quản chatbot.
- [`ADR-0002`](../adr/0002-database-v2-fresh-cutover.md): chiến lược fresh-database,
  compatibility-first cutover.

Kế hoạch triển khai chi tiết được theo dõi tại [`tasks/plan.md`](../../tasks/plan.md) và
[`tasks/todo.md`](../../tasks/todo.md). Tài liệu database tổng quan nằm tại
[`docs/database.md`](../database.md). Evidence cuối của cutover nằm tại
[`final-validation.md`](./final-validation.md).

## Quy ước cốt lõi

- PostgreSQL 17, `TIMESTAMPTZ` theo UTC, ENUM là `VARCHAR` + `CHECK`; so khớp hoa/thường theo ADR-0004.
- API, worker, migration và seed dùng chung connection factory với session
  timezone `+00:00`; Web chuyển thời gian sang múi giờ hiển thị. Không dùng
  session `+07:00` cùng câu ghi `UTC_TIMESTAMP()` vào cột `TIMESTAMP`.
- Tên bảng/cột dùng `snake_case`.
- ID entity dùng `BIGINT`; role/permission ID dùng `INTEGER`.
- Tiền dùng `DECIMAL(19,4)` và không đi qua JavaScript `Number`.
- API serialize `BIGINT` thành string; contract public hiện tại được giữ tương thích khi có thể.
- Public input vẫn cấm ID dạng `Number`. Adapter MySQL chỉ được phép đổi `Number` auto-increment
  sang string khi nó là safe integer; ID không an toàn phải fail-closed để không mất precision.

Không chỉnh trực tiếp schema đích mà không cập nhật revision, checksum/manifest, ADR liên quan và
các test bảo vệ schema.

## Kiểm tra trước khi chạy backend / triển khai

`npm run db:check` xác thực kết nối local bằng cấu hình môi trường và không ghi
dữ liệu. API startup kiểm tra đúng tên và checksum của toàn bộ migration, từ chối
migration thiếu/thừa/lạ/sai checksum, rồi kiểm tra đủ tập bảng V2. Startup không
tự chạy migration hay sửa schema.

Trước deployment, chạy validator artifact và các schema/persistence integration
tests trên database `_test` đã chuẩn bị (không dùng database ứng dụng):

```powershell
npm run db:v2:validate
npm run test:db:v2
$env:RUN_DATABASE_V2_TESTS='true'
$env:V2_MIGRATIONS_ENABLED='true'
$env:V2_MIGRATIONS_TARGET_DATABASE='sale_and_managements_db_test'
$env:DATABASE_NAME='sale_and_managements_db_test'
npm run test --workspace @sales/api -- tests/integration/databaseV2FullSchema.test.ts tests/integration/databaseV2FullPersistence.test.ts tests/integration/databaseV2RuntimeUtc.test.ts
```

Các override trên chỉ dùng trong terminal test; đóng terminal đó trước khi chạy
app chính. Full schema/persistence kiểm tra baseline migration, bảng/cột, bảng/cột
đích và delete/update policy của 167 FK, các CHECK được bật và quan hệ ORM tương ứng.
Kiểm tra metadata không thay thế rehearsal trên môi trường có dữ liệu.
Audit schema thật và lịch sử phát hiện lỗi: [audit-2026-10-15.md](audit-2026-10-15.md).
Các bản sửa sau audit và kết quả kiểm chứng: [runtime-hardening-validation.md](runtime-hardening-validation.md).

## Chạy migration V2 an toàn

V2 runner chỉ có `status` và `up`; không có lệnh `down`, reset hoặc drop. Runner cho integration
test mặc định chỉ chấp nhận database `_test`. CLI/release job còn yêu cầu target khớp chính xác
`DATABASE_NAME`, ngoài cờ enable, manifest/checksum và tên database hợp lệ. Vì vậy không thể
đổi riêng target để ghi nhầm sang database khác.

```powershell
$env:V2_MIGRATIONS_ENABLED = "true"
$env:V2_MIGRATIONS_TARGET_DATABASE = "sale_and_managements_db_test"
npm run db:v2:up --workspace @sales/api
npm run db:v2:status --workspace @sales/api
```

Đối với database local chính, đặt cả `DATABASE_NAME` và target là
`sale_and_managements_db`, rồi dùng alias mặc định `db:migrate`, `db:migrate:status` và
`db:seed`. Không bật các biến migration trong process API chạy thường xuyên.

Tạo database `_test` riêng và cấp quyền cho user API trước lần chạy đầu. Checksum DBML và từng file migration được kiểm tra trước khi kết nối
MySQL; checksum migration đã thực thi còn được đối chiếu với cột `checksum` trong
`database_v2_migrations`. Schema/migration chưa được review, hash lệch, thiếu target hoặc
target không phải `_test` đều bị chặn. Metadata cũ không có cột checksum sẽ bị từ chối;
runner không tự điền hash cho migration cũ vì không thể tự chứng minh nội dung đã từng chạy.
Chỉ nâng cấp metadata của DB `_test` cũ sau khi đã đối chiếu tên migration và hash nguồn,
hoặc tạo DB `_test` mới; không reset DB ứng dụng chính để xử lý trường hợp này.

## Seed dữ liệu nền V2

Sau baseline, seed V2 dùng cùng explicit target và cũng kích hoạt guard của migration. Target
integration phải có hậu tố `_test`; CLI/release target phải khớp `DATABASE_NAME`. Seed không có
reset/drop, chạy trong một transaction và có thể chạy lại an toàn:

```powershell
$env:V2_MIGRATIONS_ENABLED = "true"
$env:V2_MIGRATIONS_TARGET_DATABASE = "sale_and_managements_db_test"
npm run db:v2:seed --workspace @sales/api
```

Runner yêu cầu `SUPER_ADMIN_EMAIL` hợp lệ và `SUPER_ADMIN_PASSWORD` dài tối thiểu 12 ký tự.
Giá trị thật chỉ đặt trong `.env`/secret store, không commit. Nếu email đã tồn tại, seed không
đổi mật khẩu, trạng thái hay dữ liệu tài khoản hiện có; nó chỉ bảo đảm role `SUPER_ADMIN` global
của email cấu hình. Seed tạo/cập nhật 6 role chuẩn, permission catalog, ba payment method
`CASH`, `COD` và `VNPAY`; toàn bộ permission nền được gán cho `SUPER_ADMIN`. `CASH` chỉ
dành cho tiền đã thu tại quầy POS, không đồng nghĩa với `COD` (thu tiền khi giao hàng). `BRANCH_MANAGER`,
`SALES_STAFF` và `INVENTORY_STAFF` nhận đúng bộ quyền trong
[roles-and-permissions](../product/roles-and-permissions.md#quyền-nhân-viên-đang-có), quyền thừa bị gỡ. Các role khác không được cấp quyền ngầm.

## Cutover local có guard

Chỉ sau rehearsal đạt và khi database local được xác nhận không có dữ liệu cần giữ, dùng entrypoint
riêng dưới đây. Nó chỉ chấp nhận `NODE_ENV=development`, `DATABASE_NAME` và target cùng đúng literal
`sale_and_managements_db`, cùng chuỗi xác nhận chính xác. Mọi điều kiện—including manifest/checksum và
credential seed—được kiểm tra **trước** khi `DROP DATABASE` chạy. Không ghi biến xác nhận vào `.env`,
không dùng lệnh này cho staging/production và không thay thế bằng tên database khác.

```powershell
$env:V2_MIGRATIONS_ENABLED = "true"
$env:V2_MIGRATIONS_TARGET_DATABASE = "sale_and_managements_db"
$env:V2_LOCAL_CUTOVER_CONFIRM = "RESET sale_and_managements_db"
node apps/api/dist/database/v2/cutover-local.js
```

Lệnh xóa rồi tạo lại chính xác database local đã duyệt, chạy sáu migration V2 và seed một lần. Sau
đó phải kiểm tra `status`, seed idempotency và smoke Web/API/AI. Quy trình này đã hoàn tất cho
database local; lệnh vẫn được giữ làm công cụ reset có xác nhận, không dùng cho production.

## Convention persistence V2

- Model V2 thuộc module domain; registry chỉ đăng ký model trước rồi mới compose association,
  không chứa query hay business rule.
- Mỗi model khai báo `v2ModelOptions("table_name")`: tên bảng lowercase `snake_case`,
  `freezeTableName=true`, `timestamps=false`. Field audit phải map tường minh tới
  `created_at`/`updated_at`; không dùng tên Sequelize mặc định.
- Mọi command ghi nhiều aggregate dùng `inTransaction`; service domain quyết định lock order,
  isolation và invariant, không dồn logic này vào controller hoặc registry.
- Write path có thể dùng `retryV2Transaction` cho lỗi cạnh tranh nhất thời của MySQL
  (`ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`) với backoff hữu hạn. Không retry validation,
  unique/integrity error hoặc lỗi hạ tầng khác; các lỗi đó phải trả về kết quả nghiệp vụ hoặc lỗi
  rõ ràng ở use-case sở hữu chúng.
- Runtime chỉ import registry V2; source registry legacy đã bị xóa sau khi các module compatibility
  vượt integration test và primary smoke.

## Nhật ký capability T12–T43 (historical)

Các mục từ đây đến trước T44 ghi lại trạng thái tại thời điểm từng lát được xây dựng. Cụm từ
“chưa mount”, “runtime legacy” hoặc “đang triển khai” trong phần này là gate lịch sử, đã được
T44–T46 thay thế. Trạng thái hiện hành nằm ở phần đầu tài liệu và mục cutover cuối tài liệu.

## Authentication V2 — checkpoint lịch sử

Customer và backoffice password flow được tách thành application service, persistence adapter
và access-context reader. Password được so sánh qua một `PasswordHasher` port; cả credential
không tồn tại, inactive hoặc passwordless đều thực hiện bcrypt work tương đương để không tạo
timing oracle. Backoffice chỉ nhận context có role nội bộ từ database; `CUSTOMER` không thể dùng
role global để vào backoffice, và role nội bộ theo chi nhánh phải có employee profile active.

Kết quả đăng nhập hiện chỉ là core đã có unit test và MySQL `_test` integration test. HTTP route,
JWT middleware và frontend vẫn giữ compatibility legacy cho đến khi slice tương ứng hoàn chỉnh;
không bật riêng registry V2 trong runtime legacy.

Middleware V2 chỉ nhận `Authorization: Bearer <V2 JWT>`, verify issuer/audience và dùng
`account_id` đã ký để load lại `V2AccessContext` active từ database. `roleGrants`, `customerId`
và `employeeId` trong JWT không được dùng để cấp quyền; chúng chỉ là snapshot cho client. Token
thiếu/sai hoặc account inactive trả `401` chung, lỗi đọc context trả `503` chung và không có
token, claim hay database detail trong response/log.

Own-profile V2 dùng aggregate `Account` + `Customer` trong cùng transaction. Khách chỉ sửa được
`username`, `full_name`, `phone` từ DB-derived customer context; email không có trong patch vì
mọi thay đổi email phải mở challenge OTP mới. Xung đột username được trả bằng kết quả nghiệp vụ,
không lộ lỗi SQL; uniqueness phone chưa được thêm vì DBML revision 4 không khai báo ràng buộc đó.

Composition `routes/identity-v2.ts` hiện nối HTTP V2 riêng cho OTP, register, customer login,
backoffice login, logout và hồ sơ khách. OTP dùng Redis token gateway và email sender hiện có;
integration test dùng MemoryOtpStorage + fake sender, không gửi email thật. Đăng nhập cần Redis
để áp dụng rate limit, Redis lỗi trả 503 cho auth. JWT sống 15 phút, middleware đọc lại context
active từ MySQL ở mỗi request. Seed SUPER_ADMIN có email nhưng username null nên backoffice login
nhận email ở trường `username`. Cặp `accountId`/`customerId` trong response là chuỗi BIGINT;
Web cần đổi kiểu ở T38 trước khi mount runtime chính. Test HTTP với MySQL `_test` ở
`tests/integration/identityV2Http.test.ts`; endpoint V2 chưa mount trong app legacy.

Role/permission V2 có application service và MySQL repository riêng. Đọc danh mục cần
`role.read.global`; tạo/sửa/xóa role cần `role.manage.global` trên **grant global** — grant cấp
branch không bao giờ có thể quản trị RBAC toàn hệ thống. Role nền do seed (`CUSTOMER`, các role
nhân viên, `BRANCH_MANAGER`, `SUPER_ADMIN`) là bất biến qua API; thay đổi baseline phải đi qua
revision seed/migration được review. Role custom luôn tạo với permission không trùng lặp và mapping
được thay thế trong một transaction; role đã có `account_roles` không được xóa. HTTP V2 riêng đã
có `/role/read`, `/role/permissions`, `/role/create`, `/role/update/:roleId`,
`/role/delete/:roleId`. Role `CUSTOMER` không thể mang quyền quản trị toàn hệ thống kể cả khi
mapping permission bị cấu hình sai. Route chưa mount runtime legacy.

Employee V2 dùng `BIGINT` string và tiền `DECIMAL(19,4)` string xuyên suốt service. Nhân viên
được tạo/đọc/cập nhật/deactivate theo branch scope (`employee.*.branch`) hoặc global manager;
không có hard-delete. Mọi update/deactivate khóa row và đối chiếu lại branch đã được authorize
trong transaction để không bị TOCTOU khi sau này có employee transfer. `status`, account-linking
và chuyển branch không nhận từ patch thường vì chúng ảnh hưởng authorization/audit; các thao tác
đó có endpoint riêng. Directory theo branch phân trang stable bằng `code` (mặc định 20, tối đa
100) để không trả PII không giới hạn. HTTP V2 riêng có `/employee/read/:branchId`,
`/employee/create`, `/employee/update/:employeeId`, `/employee/delete/:employeeId` (deactivate),
`/employee/:employeeId/account` và `/employee/:employeeId/transfer`. Liên kết account chỉ cho
global HR manager, từ chối account đã có role nội bộ cần xét lại; thao tác không tự cấp role. Gỡ hoặc
đổi account thu hồi role của account cũ trong shop. Role của nhân viên đổi qua `/staff/:employeeId/grants`.
Chuyển branch thu hồi grant gắn với branch nguồn trong cùng transaction, không tự cấp grant mới.
Deactivation và transfer xóa manager pointer cũ nếu employee đang làm manager. Test MySQL có cả
trường hợp account trùng, manager sai branch và quyền cũ sau transfer; route chưa mount runtime.

Branch V2 hiện có core tạo/đọc/cập nhật với `BIGINT` string, mã branch bất biến và quyền ghi
chỉ từ grant global `branch.manage.global`; grant theo branch không thể tự tạo hay thay cấu hình
toàn hệ thống. Đọc directory loại trừ role `CUSTOMER` dù có mapping permission sai và luôn phân
trang deterministic theo `code` (mặc định 20, tối đa 100). Generic patch không nhận `code` hoặc
`manager_employee_id`; không có hard-delete và không tự tạo inventory cũ. Endpoint
`PUT /branch/:branchId/manager` chỉ nhận employee active thuộc chính branch đó hoặc `null` để bỏ
gán; manager pointer phục vụ nghiệp vụ/hiển thị, không tự cấp quyền. Core/HTTP có unit và
integration test MySQL `_test`; route chưa mount runtime legacy.

Catalog category V2 hiện có directory chỉ-đọc public, phân trang deterministic theo `code`
(mặc định 20, tối đa 100) và serialize `id`/`parent_id` BIGINT thành string. Đây tương thích với
catalog category legacy vốn public. Tạo, sửa, xoá hoặc đổi `parent_id` chưa được chuyển: schema
không có trạng thái visibility cho category và policy chống vòng trong cây category chưa được
duyệt.

Size directory V2 cũng chỉ-đọc public, phân trang deterministic theo `name`, rồi `id` (mặc định
20, tối đa 100) và serialize BIGINT thành string. Size là dữ liệu tham chiếu catalog, không phải
tồn kho: API này không suy diễn khả dụng của product variant hay số lượng theo chi nhánh. Tạo/sửa
size và product/variant đã có HTTP V2 riêng (T27), nhưng chưa cutover vào app chính.

Product directory/detail V2 chỉ đọc các product `active`, phân trang deterministic theo
`created_at DESC`, rồi `id DESC` (mặc định 20, tối đa 100). `base_price` DECIMAL được trả dưới
dạng chuỗi canonical, không qua JavaScript `number`; ID cũng luôn là string. Image JSON cũ được
lọc thành mảng `{ url }` chỉ chấp nhận URL `http/https`, không trả `publicId` hay JSON lỗi. Product
read không join `inventories`: khả dụng/tồn kho là dữ liệu theo `(branch, product_variant)` và sẽ
thuộc contract inventory riêng. Product/variant write và DTO/route compatibility đã có trong
composition V2 độc lập ở T27; Web chưa chuyển sang contract ID/DECIMAL mới.

Variant directory theo product cũng chỉ public read: chỉ parent product và variant `active`, trả
`variant id`, `size id`, `size name`, theo thứ tự `size.name`, rồi `variant.id`. Không trả SKU,
stock hay availability; product không tồn tại/draft/inactive đều cho cùng kết quả không tìm thấy.
Đây là lựa chọn variant để cart V2 tham chiếu đúng aggregate, không phải phép xác nhận giữ hàng.

Banner directory V2 chỉ public các banner `active`, phân trang deterministic theo `created_at DESC`,
rồi `id DESC` (20/100). JSON media được dùng chung helper với product: chỉ trả `{ url }` hợp lệ
`http/https`; URL đích chỉ giữ lại đường dẫn nội bộ bắt đầu bằng `/` hoặc `http/https`, không nhận
`//` hay protocol lạ. Core banner write hiện có metadata CRUD và vòng đời ảnh. Ảnh JPEG/PNG/WebP
được kiểm tra MIME, chữ ký file và giới hạn 5 MiB ở application service. Adapter Cloudinary thực
được nối qua composition V2; test dùng fake, **chưa kiểm chứng upload/delete thật**. Trước khi gọi
Cloudinary, service ghi một bản ghi giữ chỗ vào `outbox_events`; cập nhật ảnh, hoàn tất giữ chỗ và
ghi yêu cầu dọn ảnh cũ cùng transaction. Xóa banner cũng ghi yêu cầu dọn ảnh trong transaction.
Request multipart tạo/sửa banner lưu metadata và ảnh trong cùng transaction. Nếu DB trả lỗi
nhưng chưa rõ commit đã thành công hay chưa, service không xóa ngay ảnh mới; worker kiểm tra
tham chiếu DB trước khi dọn để tránh xóa ảnh đã commit thành công.
Worker độc lập xử lý ảnh mồ côi sau 5 phút, retry job lỗi tối đa 20 lần, chỉ xóa `publicId` thuộc
namespace `banners/` và kiểm tra ảnh còn được DB tham chiếu hay không. Bản ghi đã hết retry cần
được operator kiểm tra và xử lý thủ công; không tự xóa hay bỏ qua. Logger cleanup chỉ mang tính
chẩn đoán, không thay bản ghi durable trong DB.

```sql
SELECT id, event_type, aggregate_id, attempts, last_error, created_at
FROM outbox_events
WHERE published_at IS NULL
  AND event_type IN ('catalog.banner.media_cleanup_requested',
                     'catalog.banner.media_upload_reserved')
  AND attempts >= 20
ORDER BY created_at;
```

Worker **chưa tự chạy** vì V2 HTTP/auth chưa cutover. Sau khi xác nhận `DATABASE_NAME` thực sự là
schema V2 và cấu hình Cloudinary, bật `BANNER_MEDIA_CLEANUP_ENABLED=true`, rồi chạy riêng
`npm run banner-media:cleanup --workspace @sales/api` (local) hoặc
`npm run banner-media:cleanup:prod --workspace @sales/api` sau khi build. Không bật worker này trên
database legacy hoặc `_test` có dữ liệu không kiểm soát. Khi triển khai production, chạy worker
thành process/container riêng và chỉ một outbox consumer xử lý các event
`catalog.banner.media_*`; publisher nghiệp vụ khác không được nhận nhầm chúng. HTTP route V2 đã có
giới hạn 5 MiB ngay tại upload middleware, kiểm tra quyền trước khi đọc file và HTTP contract test;
chưa mount vào runtime legacy. Worker cần giám sát backlog/hết retry trước khi deploy production.

Cart read core V2 chỉ lấy customer từ access context đã kiểm tra với DB, query `carts`/`cart_items`
theo ownership, phân trang theo `cart_items.id` (20/100) và trả `base_price` hiện tại dưới dạng
DECIMAL string. Product/variant inactive vẫn xuất hiện trong giỏ với `catalogActive=false` để khách
nhìn thấy và xử lý. Đọc giỏ không tạo row mới, không xác nhận stock hoặc giữ hàng; checkout phải
kiểm tra lại giá và inventory trong transaction riêng.

Cart add core V2 nhận `productVariantId` BIGINT string và `quantity` nguyên dương từ request,
nhưng customer ID chỉ lấy từ access context DB-derived. Chỉ variant/product đang `active` mới
được thêm; một cart tái sử dụng cho mỗi customer và một dòng cho mỗi variant. Adapter ghi trong
transaction, dùng unique key của cart cùng `FOR UPDATE` trên cart để tuần tự hóa các lệnh thêm
đồng thời; tổng quantity không vượt giới hạn `INT` của schema. Thêm giỏ không đọc inventory,
không giữ hàng và không chốt giá. Cart remove core khóa cart theo `customer_id` trước,
rồi xóa item theo `(cart_id, cart_item.id)` trong cùng transaction; ID của người khác hoặc
ID không tồn tại cùng trả `item_not_found` và không tạo cart mới. Thứ tự khóa này giống
add/update và bước trừ cart của checkout, tránh deadlock do remove khóa item trước cart.
Cart update core thay quantity nguyên dương trong transaction sau khi khóa cart/item của customer.
Update cùng quantity vẫn thành công; item
không thuộc khách trả `item_not_found`, còn product/variant ngừng bán trả
`variant_unavailable` (người dùng vẫn có thể remove item đó). DTO/route compatibility và audit HTTP
đã có trong composition V2 riêng; chưa mount vào runtime legacy.

Review create core V2 nhận product ID dạng BIGINT string, rating nguyên từ 1 đến 5 và comment
đã trim dài 1–2000 ký tự; customer ID chỉ lấy từ access context DB-derived, không nhận từ body.
Repository dùng `uq_reviews_customer_product` để chặn trùng cả khi hai request gửi đồng thời;
duplicate được map thành `already_reviewed`, product không tồn tại thành `product_not_found`,
các lỗi hạ tầng trả kết quả chung không lộ SQL. Review không tự gắn `order_item_id` hoặc suy
diễn “đã mua” vì spec V2 chưa có policy verified-purchase. Review listing core V2 phân trang
(20 mặc định, tối đa 100), sắp theo `created_at DESC, id DESC`, trả rating/comment/createdAt
và username nếu account liên kết còn có username; không trả customer/account ID, email hoặc
full name. Product chưa có review trả trang rỗng. HTTP DTO/route compatibility đã có và được kiểm
chứng qua JWT ký thật + MySQL `_test`; chưa mount vào legacy app.

## HTTP catalog public V2 — T27 (chưa cutover)

`apps/api/src/routes/catalog-v2.ts` là composition độc lập trên Database V2, chưa mount vào
`routes/api.ts`. Nó cung cấp `GET /category/read` dưới `/api/v1` khi được mount.
Danh mục dùng `page`/`limit` (mặc định 1/20, tối đa 100), trả `pagination` riêng; ID luôn là string.
Từ revision 12, sản phẩm chỉ còn đọc và ghi qua hợp đồng [016](../../specs/016-product-options/contracts/product-api.md)
và [019](../../specs/019-shop-by-sku/contracts/shop-api.md). Category mutation
`POST /category/create`, `PUT /category/update/:categoryId`, `DELETE /category/delete/:categoryId`
yêu cầu JWT V2 và grant nội bộ `catalog.manage.global` từ DB. `code`/`slug` tự tạo một lần, giữ
ổn định khi đổi tên. Việc đổi cha khóa hierarchy trong transaction và từ chối cycle (409); xóa
category có child/product cũng trả 409. T39 phải cập nhật Web đọc contract mới trước khi router
này thay thế legacy. Availability theo branch là việc T29. Hai route recommendation
legacy phụ thuộc AI service/MySQL cũ sẽ chuyển cùng AI consumer tại T40. `/category/check`
legacy là handler rỗng và Web không gọi; chưa có contract nghiệp vụ để chuyển thành API V2.

Ảnh sản phẩm lưu riêng. `PUT /product/:productId/images` nhận 1–5 ảnh multipart field `images`, mỗi ảnh tối đa
5 MiB, chỉ JPEG/PNG/WebP có chữ ký file hợp lệ; `DELETE /product/:productId/images` xóa bộ ảnh
khỏi product. JWT V2 và quyền global được kiểm tra **trước** khi buffer. Upload dùng public ID
server-generated dưới `products/`, ghi reservation bền vững trước khi gọi provider, rồi thay
JSON ảnh + hoàn tất reservation + tạo cleanup intent cho ảnh cũ trong một transaction.
Worker media V2 đối chiếu reference ở cả banner và product trước khi xóa; DB rollback hoặc
mất xác nhận commit không làm xóa ảnh còn được tham chiếu. Test chỉ dùng fake provider, chưa
gọi Cloudinary thật. Mỗi thay đổi product và outbox event catalog commit cùng transaction.
Event payload V2 giữ giá dưới dạng string và có `status`; mọi variant mutation cũng tạo product
upsert event cùng transaction để consumer có thể rehydrate product. T40 phải cập nhật AI consumer để bỏ qua
draft/inactive và query schema V2 trước khi mount router runtime. Chưa dùng số tồn từ product.

Test MySQL thật chỉ dùng database `_test`:

```powershell
$env:RUN_DATABASE_V2_TESTS = "true"
$env:V2_MIGRATIONS_ENABLED = "true"
$env:V2_MIGRATIONS_TARGET_DATABASE = "sale_and_managements_db_test"
npm test --workspace @sales/api -- tests/integration/catalogV2Http.test.ts
```

## HTTP cart/review/banner V2 — T28

`apps/api/src/routes/catalog-commerce-v2.ts` là composition cho ba capability này: middleware
verify JWT V2, load quyền/ownership từ MySQL, rồi nối DTO/controller/service/repository. Mặc định
dùng adapter Cloudinary thật; test inject fake provider để không gửi file ra dịch vụ ngoài.
Router được mount trong test tại `/api/v1`. `routes/api.ts` hiện vẫn là legacy; chỉ nối router V2
khi auth/consumer và rehearsal/cutover đạt checkpoint, không mount cả hai write path cùng lúc.

| Route (sau `/api/v1`) | Quyền và contract |
| --- | --- |
| `GET /banner/read/active` | Public, chỉ `active`; `page`/`limit` 20 mặc định, tối đa 100 |
| `GET /banner/read` | Global `catalog.manage.global` từ role nội bộ, thấy đủ trạng thái |
| `POST /banner/create` | Global manager; `name`, `url`, `status`; file tùy chọn field `banner` |
| `PUT /banner/update/:bannerId` | Global manager; metadata, ảnh hoặc cả hai; không nhận patch rỗng |
| `DELETE /banner/delete/:bannerId` | Global manager; yêu cầu dọn ảnh cùng transaction xóa banner |
| `GET /cart/read/:userId` | JWT V2; chỉ giỏ của customer từ DB, ID trong URL không quyết định ownership |
| `PUT /cart/items/:variantId` | SKU đang bán trong shop; `quantity` là số muốn có, `from` là số khách đang thấy, giỏ đã đổi thì 409 |
| `DELETE /cart/delete/:cartItemId` | Chỉ customer sở hữu cart item |
| `POST /review/add` | Customer từ DB; unique customer/product, duplicate trả 409 |
| `GET /review/product/:productId` | Public; tên hiển thị/rating/comment, không trả account/customer ID |

Envelope `EM/EC/DT` và field `url`, `image.url`, `reviewText` được giữ. Entity ID trả string;
tiền trong cart là DECIMAL string. Banner create trả `DT.id`; update/delete trả `DT=null`.
Danh sách có `pagination`; Web phải đọc hết trang ở T39. `/banner/read` trước đây public nay được
bảo vệ: storefront phải dùng `/banner/read/active`. Branch manager chỉ có grant theo branch không
được sửa banner toàn hệ thống. `url` dài tối đa 1000 ký tự theo schema; JSON `image`, actor/role
và các field không thuộc DTO banner bị từ chối. HTTP 400 cho đầu vào sai, 401/403 cho auth/quyền,
404 cho không tồn tại, 413 cho file quá 5 MiB, 503 cho hạ tầng lỗi; không trả raw provider/SQL error.

Audit vận hành `v2_http.mutation_audit` dùng structured logger cho mutation cart/review/banner,
ghi action, account ID từ context đã verify, resource ID khi xác định được, request ID, status
và outcome. Không ghi body, token, comment, filename hoặc nội dung file. Đây là log best-effort
theo request, **không phải ledger audit giao dịch bền vững**; log failure không đảo kết quả DB.
Để production cần thu thập/retention log tập trung và xử lý dependency security debt đã ghi tại
`tasks/followups.md`. Bản ghi cleanup trong `outbox_events` là trạng thái retry bền vững riêng.

Chạy kiểm thử xuyên suốt T28 (không chạm DB chính, không gọi Cloudinary thật):

```powershell
$env:RUN_DATABASE_V2_TESTS = "true"
$env:V2_MIGRATIONS_ENABLED = "true"
$env:V2_MIGRATIONS_TARGET_DATABASE = "sale_and_managements_db_test"
npm test --workspace @sales/api -- tests/integration/databaseV2T28Http.test.ts
```

Suite kiểm tra create/replace/delete ảnh, transaction rollback, mất commit acknowledgement,
quyền DB thắng JWT hints, cart ownership, review uniqueness, tài khoản khóa và audit không chứa
request data nhạy cảm. Test này không thay thế smoke Web/AI/runtime chính tại T42–T44.

## Inventory V2 — T29 hoàn tất ở phạm vi primitives

`stock` trong `inventories` là số hàng vật lý bán được tại chi nhánh, **bao gồm** hàng đang giữ.
`reserved` là tổng reservation `active`, kể cả hold đã quá `expires_at` nhưng worker chưa chuyển
trạng thái. `available = stock - reserved`; read model chỉ để hiển thị. Checkout/điều chuyển phải
tính lại sau khi khóa inventory row. Test MySQL `_test` đã kiểm chứng công thức, idempotency và
hai request tranh đơn vị hàng cuối.

Core nội bộ hiện có: giữ hàng cho order item dựa trên branch/variant/quantity lấy từ DB, với
thứ tự khóa order → order item → inventory → reservation; manual stock adjustment kiểm tra grant
`inventory.manage.branch`, active holds, rồi ghi `inventory_movements` cùng transaction thay đổi
stock. Adjustment chỉ ghi `reference_type=manual_adjustment`; mutation từ order/transfer/return
phải có typed FK và flow riêng. Repository reservation có thể dùng transaction do checkout
truyền vào; MySQL test xác nhận rollback của outer transaction xóa hold. Đây chưa phải checkout
hoàn chỉnh: use-case tạo order + reservation T33 chưa được nối. Primitive `confirm` có thể
được gọi trong transaction đổi order sang `confirmed`: nó xóa expiry và giữ nguyên stock,
nhưng payment/COD policy phải được xác minh bởi use-case gọi nó. Primitive `release` chỉ nhả
hold khi order và fulfillment đều `cancelled` và mọi payment đã `failed`/`cancelled`; pending,
processing hoặc completed đều giữ hold để đối soát. Release không cộng stock vì chưa xuất kho.
Primitive `consume` yêu cầu fulfillment đã `shipping`/`fulfilled` và hold đã confirm; nó giảm
stock, chuyển hold `consumed` và ghi movement có FK `order_item_id` trong cùng transaction.
Caller T33/T35 vẫn phải kiểm tra payment/COD và đổi fulfillment trong transaction đó.
Expire worker V2 hiện chỉ xử lý hold order `active` đã hết hạn của đơn còn `pending` và
`unfulfilled`, khi mọi payment attempt (nếu có) đều `failed`/`cancelled`. `pending`,
`processing`, `completed`, đơn đã xác nhận hoặc hold đã confirm đều giữ nguyên để đối soát;
worker không đổi stock hay trạng thái order. Mỗi candidate được kiểm tra lại trong transaction
với thứ tự khóa order → payment → item → inventory → reservation; nhiều worker chạy cùng lúc
không được expire hai lần. Cursor trong bộ nhớ đi tiếp qua hold chưa an toàn, rồi quét lại sau
khi hết danh sách. Test MySQL `_test` đã xác minh các trạng thái payment và idempotency.
Worker chỉ chạy bằng process riêng `npm run inventory-reservation:expire --workspace @sales/api`
và yêu cầu đặt `V2_INVENTORY_RESERVATION_EXPIRY_ENABLED=true` rõ ràng **sau cutover**;
chưa được tự khởi động cùng API legacy. T34 phải kiểm tra hold dưới order lock trước khi tạo
hoặc xử lý payment muộn, không coi việc worker expire là bằng chứng thanh toán thất bại.

Primitive `reserveTransferItem` dành cho T31 giữ hàng tại branch cung cấp khi phiếu
điều chuyển đã được duyệt. Nó đối chiếu request (nếu có) và receipt theo chiều
requester/supplier, khóa request → receipt → item → inventory → reservation, tạo
hold confirmed không expiry và không giảm stock. Repository nhận transaction của
approval use-case; MySQL `_test` đã kiểm tra rollback, idempotency và cạnh tranh
đơn vị cuối. Dispatch mới là lúc giảm kho nguồn và ghi movement; nhận hàng đủ
điều kiện bán mới tăng kho đích. Việc nối state/HTTP thuộc T31.
Primitive dispatch nguồn đã có cho T31: sau khi use-case chủ quản chuyển
receipt sang `in_transit` trong cùng transaction, nó consume hold đã confirm,
giảm stock nguồn và ghi movement có FK `transfer_receipt_item_id`, actor và
idempotency key. Replay sau khi receipt hoàn tất không trừ kho lần hai; MySQL
`_test` đã kiểm tra rollback, key conflict và dispatch đồng thời. Chưa mount
route hoặc tự chuyển receipt.
Primitive nhận hàng tốt tăng stock đích đúng `received_quantity` và ghi
movement typed cho transfer item; kiểm tra movement dispatch nguồn, chỉ nhận
receipt đã `completed`, replay/dedup và rollback cùng transaction. Nhận một
phần do `lost_quantity`/`non_sellable_quantity` chỉ mở sau khi T31 lưu lịch sử
ghi nhận và duyệt độc lập có note; actor gọi primitive phải đúng người duyệt.
Hàng nhận bằng 0 không tạo movement có delta 0. Hủy/reject trước dispatch chỉ release
hold, không cộng kho. Return restock primitive chỉ cộng `restocked_quantity`
của item đã inspected/completed và có movement bàn giao gốc; hàng không bán
được không tự vào stock. T35 sở hữu eligibility/authorization và trạng thái
return trong cùng transaction. Các primitive này chưa mount runtime HTTP.

Trong các primitive giữ hàng, retry deadlock chỉ bao trùm transaction do repository
tự mở. Nếu checkout/approval cấp transaction, service trả lại lỗi deadlock/lock timeout
để use-case chủ quản rollback và retry **toàn bộ** giao dịch; không retry một thao tác
con trên transaction đã lỗi. Với cột MySQL `TIMESTAMP`, predicate hết hạn và thời điểm
ghi trong inventory slice dùng cùng múi giờ session (`CURRENT_TIMESTAMP`); đầu vào
expiry được lưu từ Unix epoch. Regression cho MySQL session `+07:00`/`-07:00`
đã đạt trên database `_test`.

`apps/api/src/routes/inventory-v2.ts` là router standalone cho `GET /inventory/:branchId` dưới
`/api/v1` khi mount. JWT V2 được kiểm tra, quyền hiện tại lấy từ MySQL: nhân viên chỉ xem branch
được cấp `inventory.read.branch`, global nội bộ có thể xem mọi branch, customer không được xem.
Response giữ `EM/EC/DT`, nhóm SKU theo sản phẩm, entity ID và giá là string; mỗi SKU
có `choices`, `price`, `stock`, `reserved`, `available`. Web hiện còn dùng `stock` như số lượng bán được nên T39 phải
chuyển sang `available`. Endpoint chưa phân trang để giữ contract cũ; cần đánh giá khi dữ liệu
chi nhánh lớn. Router chưa mount vào `routes/api.ts`, không thay thế runtime legacy trước cutover.

Kiểm chứng lát cắt T29 trên database test (không dùng database chính):

```powershell
$env:RUN_DATABASE_V2_TESTS = "true"
$env:V2_MIGRATIONS_ENABLED = "true"
$env:V2_MIGRATIONS_TARGET_DATABASE = "sale_and_managements_db_test"
npm test --workspace @sales/api -- tests/integration/databaseV2InventoryBalanceQuery.test.ts tests/integration/databaseV2InventoryReservation.test.ts tests/integration/databaseV2TransferReservation.test.ts tests/integration/databaseV2InventoryAdjustment.test.ts tests/integration/inventoryV2Http.test.ts
```

## Stock request V2 — T30 hoàn thành, chưa cutover

Primitive tạo yêu cầu đã dùng `stock_requests`, `stock_request_items` và
`stock_request_history` V2. Branch yêu cầu/nhận là `from_branch_id`, branch
cung cấp là `to_branch_id`; service lấy actor từ access context và kiểm tra
quyền theo branch yêu cầu. Một transaction tạo request, item và history; code
`RQ<ID>` sinh từ BIGINT ID đã insert, không dựa vào `COUNT(*)`. Tạo request
không giữ hay di chuyển kho và chưa mount vào runtime legacy. Query V2 phân
trang theo branch yêu cầu hoặc status `pending`, kiểm tra quyền DB-derived,
trả item/branch/history theo mapper tương thích Web cũ. Người tạo chỉ sửa/hủy
phiếu còn `pending` khi vẫn có quyền trên branch yêu cầu; hủy giữ lại row và
history `CANCELLED`, không hard-delete. Quyền global `stock_request.manage.branch`
duyệt/từ chối; duyệt tạo một `transfer_receipts` trạng thái `pending` liên
kết với phiếu, đảo chiều branch (nguồn là branch cung cấp), ghi cả hai history
trong một transaction. Hai lần duyệt đồng thời chỉ một lần thành công. T30
không giữ/xuất/nhận kho: transaction điều chuyển thuộc T31.

Router/DTO V2 giữ đường dẫn `/stock-requests*` và `/admin/stock-requests*`,
envelope `EM/EC/DT`, phân trang cho danh sách. HTTP từ chối ID dạng JS Number,
kiểm tra body strict và lấy actor từ V2 access context. Router còn **độc lập,
chưa mount**; T40 thực hiện cutover, T39 phải cập nhật Web để dùng BIGINT ID
dạng string và hiển thị trạng thái `cancelled` thay cho giả định hard-delete.
Test MySQL `_test` đã kiểm tra atomic create/update/approve/reject, rollback
khi variant sai, concurrent approve, auth scope và HTTP DTO.

## Transfer receipt V2 — T31 hoàn tất ở module độc lập

Lát cắt duyệt transfer đã nối primitive reserve của T29 trong outer transaction:
quyền global `transfer.manage.branch`, đối chiếu phiếu yêu cầu/chiều branch và
tổng quantity theo variant, khóa `stock_request → transfer_receipt → item →
inventory → reservation`. State `approved`, active hold và history cùng commit;
thiếu hàng ở bất kỳ item nào rollback cả state lẫn mọi hold. Duyệt chưa làm
giảm kho nguồn hay tăng kho đích. Dispatch kế tiếp chuyển `approved` sang
`in_transit`, consume hold và ghi movement giảm kho nguồn trong cùng transaction;
kho đích vẫn không đổi. Nếu item sau không dispatch được, toàn bộ debit/movement
item trước rollback. Hủy/từ chối chỉ áp dụng trước dispatch; khi đã duyệt thì
mọi hold được release cùng transaction với trạng thái và history, không cộng
physical stock vì chưa trừ. Phiếu đang vận chuyển phải qua nhận/đối soát, không
được dùng cancel/reject. Chưa mount runtime; việc chuyển route V2 vào runtime
thuộc T40 sau khi Web được cập nhật ở T39. Query/HTTP độc lập và integration
MySQL trên database `_test` đã được xác minh.

Lát cắt receipt không chênh lệch nhận danh sách quantity tường minh cho **mọi**
item; chỉ destination branch hoặc global có quyền mới hoàn tất. Trong cùng
transaction, state `completed`, `received_quantity`, movement tăng tồn đích
qua primitive T29 và history được commit. Không nhận đủ item, sai tổng hoặc
có mất/hỏng đều fail-closed; mất/hỏng phải qua luồng ghi nhận và duyệt hai
người ở lát cắt kế tiếp. Endpoint legacy `complete` không có body **không thể**
được xem là bằng chứng đã nhận đủ và chưa được mount sang V2.
Sau khi đã có `RECEIPT_RECORDED`, đường nhận đủ cũng bị khóa trong transaction:
payload mới không được ghi đè số lượng mất/hỏng để bỏ qua người duyệt độc lập.

Với chênh lệch, bước ghi nhận riêng yêu cầu quantity của toàn bộ item và note
bắt buộc. Một transaction lưu received/lost/non-sellable và history
`RECEIPT_RECORDED` với account người ghi; state vẫn `in_transit`, đích chưa tăng
stock. Row lock và history ngăn ghi nhận hai lần. Bước duyệt yêu cầu quyền
global `transfer.manage.branch`, note riêng và account khác người ghi. Dưới
row lock, T31 kiểm tra tổng từng item và bằng chứng dispatch nguồn, lưu
`DISCREPANCY_APPROVED`, chuyển `completed`, gọi primitive T29 cộng chỉ lượng
bán được ở đích và ghi `COMPLETED` trong cùng transaction. Item nhận bằng 0
được xác minh dispatch/hold nhưng không tạo movement 0 hoặc inventory đích.
Nếu credit thất bại, toàn bộ bước duyệt rollback; `RECEIPT_RECORDED` trước đó
vẫn còn để xử lý tiếp. Test MySQL `_test` đã kiểm tra phân tách hai actor,
duyệt đồng thời, mất toàn bộ và rollback khi stock đích vượt giới hạn.

Read model T31 trả danh sách/chi tiết phiếu gồm branch, item, variant,
product/size và history. Grant `transfer.read.branch` scoped theo branch nguồn
hoặc đích được lọc ở SQL trước phân trang; grant global xem tất cả. Chi tiết
ngoài scope trả not found, mọi BIGINT ID trong payload là string. Route V2
độc lập giữ `/transfer-receipts*` và envelope `EM/EC/DT`; `complete` yêu cầu
body khai báo mọi item, `dispatch` là action riêng, chênh lệch dùng hai action
`record-discrepancy`/`approve-discrepancy`. DTO strict và fake-service HTTP
test đã đạt; HTTP/MySQL integration và hồi quy API đã chạy lại thành công:
31/31 test tập trung, toàn bộ suite 472 pass và 6 skip. Route **chưa mount**;
Web hiện còn giả định ID number và luồng complete không body, cần cập nhật ở
T39 trước cutover T40.

## Voucher quota V2 — T32 hoàn tất ở primitive nội bộ

T32 thêm phép tính discount VND bằng BigInt, làm tròn đến đồng và giới hạn bởi
subtotal/max discount. Checkout T33 còn phải phân bổ discount xuống từng
`order_items`; không dùng phép toán JS Number cho DECIMAL.

Claim voucher chạy trong transaction do checkout sở hữu và khóa theo thứ tự
`order → voucher → redemption`. Nó kiểm tra khoảng hiệu lực, trạng thái, kênh,
chi nhánh, minimum subtotal, customer identity khi có giới hạn cá nhân và
discount snapshot trên order. Quota được đếm từ `reserved + redeemed` dưới
voucher row lock; `COUNT ... FOR UPDATE` là current read để không dùng snapshot
MySQL cũ của outer transaction. Selected branch không có assignment bị từ chối.
Retry cùng order là idempotent; một order không đổi voucher qua đường claim.

Xác nhận order chuyển redemption sang `redeemed`; hủy trước bàn giao chuyển
`reserved/redeemed` sang `released` và giữ row audit. Return sau bán không tự
trả quota. Cả hai dùng transaction của order chủ quản, không tự commit riêng.
T32 chưa tạo route công khai và chưa mount runtime: T33 phải nối claim/redeem/
release vào các use-case checkout/confirm/cancel. Test unit 4/4, MySQL `_test`
12/12, API typecheck/build và toàn bộ suite 488 pass, 6 skip.

## Order V2 — T33 đang triển khai

Ngày 2026-09-25, người dùng duyệt điều chỉnh thứ tự: T33 giữ trạng thái mở;
payment foundation T34 và shipment foundation T35 được làm trước các nhánh
delivery/POS, bàn giao và HTTP write còn thiếu của T33. Các policy pickup
no-show/partial payment và return/refund chưa được suy đoán từ thay đổi thứ tự.

Read model trả order và snapshot item với BIGINT ID/DECIMAL string, gồm cả
product ID và ảnh đã chụp trên `order_items` thay vì đọc lại catalog hiện tại.
Quyền đọc lấy từ access context DB-derived: customer chỉ đọc đơn của chính
mình; nhân viên đọc branch được cấp quyền; chỉ internal global grant được đọc
toàn bộ. Repository đặt bộ lọc trong SQL trước phân trang và detail, nên đơn
ngoài phạm vi hiện như không tồn tại. HTTP adapter V2 tách biệt đã có các path
`/order/read`, `/order/read/:userId`, `/order/branch/:branchId` và
`/order/:orderId`, với DTO BIGINT/pagination và envelope tương thích tối đa. Từ revision 17,
`GET /orders` thay cho `/order/read` và `/order/branch/:branchId`
([spec 031](../../specs/031-orders-reports/spec.md)).
Path `:userId` không cấp quyền theo ID trình duyệt gửi mà dùng customer trong
access context. Test HTTP và MySQL đã kiểm tra scope; adapter **chưa mount**
vào runtime legacy. Payment/shipment display chờ T34/T35, còn mapping Web
legacy thuộc T39/T40.

Đây vẫn chưa phải luồng đặt hàng V2 chạy end-to-end. Không bật các route V2
trước cutover khi payment/fulfillment và frontend contract chưa khớp.

Lát cắt pricing nội bộ đã phân bổ discount voucher theo tỷ trọng giá trị từng
dòng bằng BigInt, làm tròn theo largest remainder và chia phần dư theo thứ tự
dòng đầu vào đã chuẩn hóa. Giá catalog DECIMAL được làm tròn half-up đến đồng
theo từng unit trước khi nhân số lượng và chụp vào order item. Tổng
`order_items.discount_amount` bằng đúng discount của order; từng `line_total`
là giá snapshot nhân số lượng trừ discount dòng. Discount đầu vào phải là số
VND nguyên và mọi tổng đều kiểm tra giới hạn DECIMAL(19,4). Unit 7/7,
API typecheck/build và full suite MySQL `_test` 499 pass, 6 skip.
Checkout transaction/HTTP chưa được nối. Người dùng đã chốt online pending giữ
hàng 15 phút; POS giữ đến khi kết thúc giao dịch tại quầy, không để hold pending
tồn tại lâu dài. Thời hạn pickup/no-show/COD cancellation vẫn là policy mở.

Lát cắt checkout online `store_pickup` nội bộ hiện dùng một outer transaction:
kiểm tra account/customer active, chụp product/size/SKU/ảnh/giá, tạo order và
history, claim voucher, tạo active hold theo từng item, rồi ghi event
`commerce.order.created` vào `outbox_events`. Bất kỳ voucher hoặc stock failure
nào đều rollback toàn bộ. `checkout_key` được lowercase và voucher code uppercase
trước khi lưu/so sánh để nhất quán MySQL collation; retry cùng intent trả order
cũ, payload khác trả conflict. Không gọi RabbitMQ trong transaction.

> Từ spec 027, đặt hàng đi qua `POST /checkout/quotes` và `POST /orders`
> ([spec](../specs/cart-checkout.md)). Đoạn dưới ghi lại lát cắt đầu tiên.

HTTP factory V2 riêng giữ compatibility path `POST /order/create`, nhưng vẫn **không mount
vào runtime legacy**. Nó bắt buộc JWT V2/access context lấy lại từ DB và DTO `.strict()` chỉ
nhận checkout key, branch, contact snapshot, voucher code cùng variant/quantity. Browser không
được gửi giá, tổng tiền, payment state/method hay customer ID; mọi field như vậy bị reject 400
trước use-case. Thành công/replay trả envelope cũ `EM/EC/DT.orderId`; conflict, stock/voucher
unavailable và lỗi hạ tầng lần lượt được map 409/503 không lộ persistence. Audit mutation chỉ
ghi actor, order ID, request ID và outcome, tuyệt đối không ghi contact/body/payment. HTTP mock
3/3 và một request HTTP chạy transaction MySQL thật đã đạt. Route factory nằm trong composition
V2 riêng; việc mount legacy/Web checkout chỉ thuộc checkpoint cutover T40. Delivery/POS vẫn
không được suy đoán hay bật runtime legacy ngoài các lát cắt đã nêu.

Lát cắt POS tiền mặt nội bộ cũng đã có nhưng **chưa mount vào runtime HTTP legacy**. Chỉ nhân viên active
có quyền `order.manage.branch` trên đúng branch (hoặc global grant hợp lệ) mới tạo được
đơn `in_store/carry_out`; repository kiểm tra lại employee/account/branch dưới transaction
để chống thay đổi quyền giữa lúc request chạy. Browser chỉ gửi `checkoutKey`, branch và
variant/quantity; giá, tổng phải thu, method `CASH`, người thu tiền và merchant reference
đều do server quyết định. Với tổng dương, payment `cash/completed` được tạo cùng transaction;
đơn tổng bằng 0 không tạo payment vì schema cấm payment amount bằng 0.

POS tạo order snapshot và history `pending → confirmed → completed`, reserve rồi confirm và
consume từng reservation trước commit; cuối cùng fulfillment là `fulfilled` và stock/movement
`order_handover` đã được ghi. Vì vậy không tồn tại pending hold 15 phút sau khi giao dịch tại
quầy kết thúc; lỗi ở tiền mặt, stock hoặc bất kỳ item nào rollback cả order, payment, hold,
movement, history và outbox. Retry cùng key/intention chỉ replay order đã có; payload khác
bị chặn conflict. Hiện chỉ hỗ trợ **một khoản CASH đầy đủ**; QR, split tender và hóa đơn/thiết bị
POS thuộc lát cắt sau, không được coi client report là bằng chứng đã thu tiền.
Focused unit 2/2 và MySQL `_test` 4/4 (rollback, retry đồng thời và staff deactivation) đạt.

HTTP factory V2 hiện đã nối vào composition router V2 riêng, vẫn **không mount vào runtime
legacy**. Nó giữ path tương thích `POST /order/in-store`, yêu cầu JWT V2/DB-derived access
context, DTO `.strict()` chỉ nhận `checkoutKey`, `branchId` và danh sách `variantId/quantity`.
Mọi field `price`, `totalPrice`, `paymentMethodId`, payment status hoặc field lạ đều trả 400
trước use-case. Thành công/replay trả envelope cũ `EM/EC/DT.id`; lỗi quyền, input, conflict và
hạ tầng map thành 403/400/409/503 không lộ chi tiết persistence. Mutation audit chỉ ghi actor,
order ID, request ID và outcome — không ghi body hay thông tin payment. HTTP contract mock 3/3
và request qua router với MySQL transaction thật đã đạt; việc mount legacy/Web POS thuộc
checkpoint cutover T40, không được bật sớm.

Checkout chỉ trừ những số lượng đã mua khỏi giỏ trong chính transaction đó;
item khác và lượng vừa thêm không bị xóa nhầm. Retry cùng key không trừ giỏ
lần hai. Test MySQL kiểm tra partial/full consume, rollback, cạnh tranh với
cart add và hai checkout đồng thời cùng key (một order/hold/outbox). Race
cùng key đã chạy lặp năm lần. Sau lát cắt này full API suite đạt 528 pass,
6 skip, API typecheck/build đạt; không đồng nghĩa HTTP checkout đã sẵn sàng.
MySQL test riêng mô phỏng thứ tự khóa checkout và đã tái hiện deadlock khi remove
dùng multi-table DELETE; remove hiện lấy khóa cart trước
item và test hồi quy đã đạt. API suite sau sửa đạt 530 pass, 6 skip;
typecheck/build đạt.

Confirm online pickup nội bộ chỉ chấp nhận payment `completed` đủ `total_amount`
(hoặc đơn 0 đồng), không có refund đang xử lý. Nó khóa order → voucher → payment
→ inventory, rồi ghi status/history, redeem voucher, bỏ expiry của toàn bộ hold
và thêm `commerce.order.confirmed` vào outbox cùng transaction. Hold hết hạn
làm rollback cả status lẫn voucher. COD/delivery, cancel và bàn giao hàng chưa
được nối trong lát này. Unit 2/2, MySQL checkout/confirm 4/4, API
typecheck/build và full suite 508 pass, 6 skip.

Lát hủy nội bộ chỉ nhận đơn pickup còn `pending/unfulfilled` và mọi payment
attempt đã `failed/cancelled` (hoặc chưa có attempt); `processing`, `pending`
hay `completed` đều chặn. Trong một transaction, nó đổi order/fulfillment
status sang `cancelled`, release voucher và hold chưa hết hạn, ghi history và
`commerce.order.cancelled` vào outbox. Hold đã expired không giảm stock lần
nữa; retry trả replay. Đây chưa phải luồng hủy đơn đã thu tiền hoặc route HTTP.
Replay của confirm/cancel chỉ áp dụng cho `store_pickup`; phân quyền branch
loại `CUSTOMER` kể cả khi grant bị cấu hình nhầm. Unit cancellation 2/2,
MySQL checkout/confirm/cancel 6/6, API typecheck/build và full suite 512 pass,
6 skip.

MySQL regression còn xác minh nhân viên hủy đơn pickup chưa thu tiền sau khi
worker đã đổi hold thành `expired`: voucher được release, order đổi sang
`cancelled`, nhưng không cộng stock hoặc ghi movement lần hai. Hold online quá
15 phút đã được worker nhả theo policy đã duyệt; đó không đồng nghĩa tự hủy
order. Auto-cancel order sau expiry vẫn là policy riêng chưa được bật. Checkpoint
mới nhất: full API suite 529 pass, 6 skip; typecheck/build đạt.

> Từ 2026-12-26 hai đường dưới đây được thay bằng [bốn lệnh của spec 028](../../specs/028-pickup-handover/plan.md), và đơn quá hạn được tự hủy.

HTTP lifecycle V2 riêng giữ hai action nội bộ `POST /order/:orderId/confirm`
và `POST /order/:orderId/cancel`; chưa mount runtime legacy. Cả hai yêu cầu JWT
V2 và branch/global grant lấy lại từ DB. Confirm không nhận body; cancel chỉ
nhận `reason` đã trim (1–500 ký tự). Browser không thể gửi status tự do để nhảy
state. Response giữ envelope `EM/EC/DT.orderId`; quyền sai, ID/reason sai,
trạng thái/payment không hợp lệ và hạ tầng được map 403/400/409/503. Audit chỉ
ghi actor/order/outcome, không ghi lý do hủy. Validation BIGINT V2 đã dùng
`regex → pipe → BigInt` để ID không phải số trả 400 thay vì ném lỗi 500. HTTP
mock 3/3 và transaction MySQL thật xác nhận cả confirm pickup đã thanh toán lẫn
cancel pickup chưa thanh toán đạt; handover vẫn bị chặn bởi policy xác thực
người nhận chưa chốt.

Publisher outbox V2 là worker **opt-in**, tách khỏi `outbox:publish` legacy.
Nó chỉ claim event `catalog.product.upserted/deleted`, là các loại đã có queue nhận.
Event `commerce.order.*` nằm lại với `attempts=0` cho tới khi có consumer; các row
`catalog.*.media_*` vẫn do worker cleanup riêng xử lý. Claim dưới `FOR UPDATE SKIP LOCKED`, lease
60 giây và attempts là fencing token để worker cũ không đánh dấu nhầm event
sau khi worker khác đã reclaim. Publish RabbitMQ yêu cầu broker confirm,
`mandatory` routing và timeout 15 giây; ACK nhưng không queue nhận vẫn là
failure. EventId trong body/messageId giữ nguyên qua retry; consumer phải
deduplicate. Row payload sai shape được quarantine (`attempts=20`), không
chặn các event phía sau. Sau 20 lần thử thất bại, cần vận hành xem
`last_error` và quyết định requeue; không tự xóa event.

Chỉ sau khi database V2 và các durable consumer queue tương ứng sẵn sàng mới
chạy `V2_OUTBOX_PUBLISHER_ENABLED=true` với lệnh
`npm run outbox:publish:v2 --workspace @sales/api`. Chưa thay worker legacy,
chưa bật trong Compose và chưa kiểm chứng publish tới RabbitMQ thật; hiện có
unit fake broker và integration MySQL `_test`.
API typecheck/build và full suite 522 pass, 6 skip tại checkpoint này.

## Conversation/message V2 — T36.1 đến T36.4a

Hai lát đầu chỉ là persistence/application V2, **chưa được mount** vào REST hoặc
Socket legacy. Mở conversation khóa row `customers` trong transaction, kiểm tra
lại account/customer đang active và tạo đúng một conversation active cùng event
`created`; trạng thái `open/bot` hiện chỉ là baseline để kiểm thử schema, không
khởi chạy AI worker hay tạo `assistant_runs`.

Gửi và đọc message dùng một use case chung cho adapter REST/Socket ở lát sau.
Mỗi lệnh gửi khóa conversation, tự lấy customer/account từ V2 access context,
chuẩn hóa text (1–5.000 ký tự), tăng `seq`, lưu `dedup_key` và SHA-256 request
hash trong một transaction. Retry cùng key/nội dung replay message cũ; cùng key
nhưng payload khác conflict. History trả theo `beforeSeq`, thứ tự tăng dần và
tối đa 100 tin; không trả sender account, dedup key, hash hoặc metadata nội bộ.
Lát này không broadcast Socket, không publish outbox và không enqueue AI nên
không thể vô tình mở chat runtime khi policy handoff/retention chưa được chốt.

Factory HTTP V2 riêng giữ envelope `EM/EC/DT` với ba path compatibility:
`POST /conversation/create`, `POST /message/send/:conversationId` và
`GET /message/get/:conversationId`. DTO Zod strict chỉ nhận `clientMessageId` +
plain-text `message` khi gửi; actor, sender type, role, customer ID và metadata
không phải input hợp lệ. V2 auth xây access context lại từ DB, audit chỉ ghi
action/account/resource/outcome chứ không ghi body. Factory được compose tại
`apps/api/src/routes/conversation-v2.ts`, nhưng `routes/api.ts` và Socket legacy
không import/mount file này. HTTP mock và một request qua transaction MySQL thật
đều đã kiểm chứng boundary này.

Kiểm chứng MySQL `_test`: concurrent open chỉ tạo một conversation + một event;
8 writer cho cùng conversation có sequence 1..8, retry song song cùng key chỉ
ghi một message, ownership customer B bị ẩn. Unit, API typecheck và build đều
đạt tại thời điểm hoàn thành lát cắt.

T36.4a bổ sung control primitive để chính customer yêu cầu nhân viên. Transaction
khóa conversation thuộc account/customer active, kiểm tra `expectedVersion` rồi
chuyển `open/bot` hoặc `open/paused` thành `waiting_staff/paused`, xoá assignee và
ghi `handoff_requested` cùng version tăng đúng một. Command key và SHA-256 hash
bao gồm action, customer/account, conversation và version: retry y hệt replay,
đổi payload conflict, còn command stale trả conflict để client đồng bộ lại state.
Audit giữ assignee và branch nguồn nếu conversation paused đã có người phụ trách.

Đây chưa phải inbox nhân viên hay realtime feature: không chọn/assign/routing nhân
viên, không tạo notification/outbox, không emit Socket và không tạo `assistant_runs`.
Tất cả còn factory/runtime legacy chưa import hoặc mount. Staff claim/assign/Socket
chỉ được làm sau khi permission matrix granular và central/branch scope được duyệt;
không dùng quyền admin tổng quát hoặc membership room cũ để thay authorization theo
resource DB-derived.

Kiểm chứng T36.4a: unit 3/3, MySQL `_test` 4/4 (replay/conflict, race version,
ownership và giữ audit assignee nguồn) cùng API typecheck/build đều đạt. Full API
suite chạy với migration V2 `_test`: 599 pass, 6 skip; hai integration test hạ tầng
được skip theo cấu hình, không được tính là chứng nhận Socket/RabbitMQ runtime.

## Notification own-read V2 — T37.1

T37.1 tạo boundary riêng cho notification của **chính account đang active**. Cả
list, unread count và mark-read đều dùng `recipient_account_id` từ V2 access context;
không nhận `userId`, role hay recipient từ browser. Query MySQL join lại `accounts`
với `status = 'active'`, vì vậy account bị inactive nhận danh sách rỗng, unread bằng
0 và mutation trả not-found thay vì rò rỉ trạng thái notification.

Danh sách newest-first dùng keyset cursor gồm `createdAt` và BIGINT `id`; cursor phải
đầy đủ cả hai giá trị, giới hạn 1–100 và timestamp UTC canonical. Response chỉ có
`id`, `type`, `title`, `content`, `readAt`, `createdAt`; cột JSON `data` tuyệt đối
không đi qua application port. Mark-read thực hiện trong transaction với row lock và
idempotent (`marked` hoặc `already_read`).

Slice này **không tạo notification**, không dispatch outbox, Socket, email/push, không
thay route legacy và không mount runtime. Trigger/payload typed/realtime chỉ được mở
ở lát sau khi policy và contract được duyệt. Kiểm chứng hiện có: unit 3/3, MySQL
`_test` 2/2 (owner A/B, cursor, raw-data exclusion, unread/read idempotency và inactive
fail-closed) cùng API typecheck đạt.

T37.2 đặt một HTTP factory V2 riêng với ba path compatibility `GET /notifications/my`,
`GET /notifications/count`, `PATCH /notifications/:notificationId/read`. V2 JWT middleware
derive lại account active từ MySQL; client không thể chọn recipient, `userId` hay role.
Query cursor/path ID/body đều qua Zod strict; chỉ action mark-read có audit và audit không
chứa notification content/body. Factory chưa được import vào `routes/api.ts` hoặc Socket
legacy. MySQL `_test` kiểm chứng list/count/mark bằng account riêng, reject field lạ và
allowlist response; API typecheck/build đạt.

## Shipment read V2 — T35 foundation

Order read V2 lấy shipment theo một query cho toàn bộ trang đơn (không tạo N+1).
Response chỉ trả dữ liệu cần theo dõi đơn: `id`, provider, status, tracking number,
COD còn cần thu và các mốc vận hành. Không select/serialize `provider_request_key`,
provider order ID, snapshot địa chỉ/số điện thoại người nhận hoặc `carrier_fee`, vì đó
là khóa nội bộ, PII hoặc chi phí nội bộ. Phạm vi quyền vẫn lấy từ access context V2
đã kiểm tra ở query order: customer chỉ thấy đơn của mình, nhân viên chỉ thấy branch
được cấp quyền. Pickup/POS không có shipment trả `null`.

MySQL integration tạo delivery shipment thật và HTTP compatibility test kiểm tra
serialization an toàn. Focused test 5/5, API typecheck/build và toàn bộ API suite
542 pass, 6 skip đạt. Slice này chưa tạo shipment lúc checkout, chưa book carrier,
callback hoặc state transition; tất cả vẫn chưa mount runtime legacy.

Primitive `DeliveryShipmentV2Service` tạo một shipment `pending` bền vững cho
delivery order đang `pending/unfulfilled`. Nó nhận snapshot recipient, địa chỉ,
vị trí và COD từ orchestration tin cậy, khóa order trước shipment, giới hạn COD
không vượt total và là số VND nguyên. `provider_request_key` idempotent: retry
cùng payload replay, payload khác hoặc dùng lại key bị từ chối. Repository có thể
nhận transaction của checkout để rollback nguyên tử; không gọi carrier, không
book vận đơn và không phát outbox một mình. MySQL focused 3/3, API typecheck/build
và full API suite 542 pass, 6 skip đạt.

## Payment method V2 — T34 foundation

Adapter `GET /payment-methods` V2 giữ đường dẫn và envelope `EM/EC/DT` hiện hữu,
chỉ trả method `is_active = TRUE` theo thứ tự ID. `id` là BIGINT string;
`code/name/description/isActive/createdAt/updatedAt` được map tường minh.
JWT V2 phải tham chiếu account còn active và có role hiện hành từ database;
token giả hoặc account bị khóa không được đọc. Adapter chưa mount vào runtime
legacy. Focused MySQL HTTP test 2/2, API typecheck/build và full suite 533 pass,
6 skip.

Primitive nội bộ VNPay attempt khóa order, payment method rồi payment, lấy customer từ V2
access context và đối chiếu owner/channel/status trong MySQL. Nó tính số còn
phải thu từ `total_amount` trừ tổng payment `pending/processing/completed`
bằng BigInt trên DECIMAL(19,4); `merchant_reference = vnpay:<orderId>:<requestKey>`
ổn định qua retry. Một order không có đủ active hold chưa hết hạn sẽ bị từ chối
trước khi tạo attempt. Retry cùng key đọc lại attempt kể cả method vừa bị
deactivate; attempt mới cần method active. Method row được đọc `FOR SHARE`
để việc tắt VNPay đồng thời không tạo attempt dựa trên trạng thái cũ mà
không tuần tự hóa mọi đơn thanh toán. Test MySQL kiểm tra replay, tranh cùng
order, tranh với thao tác tắt VNPay, partial payment, ownership, hold thiếu/hết
hạn và không vượt hạn mức.

`VnPayPaymentRequestV2Service` chỉ ký URL sau khi attempt đã được commit: không
nhận amount từ browser. External reference `vnp_TxnRef = V2<paymentId>` chỉ có
chữ-số, ngắn hơn giới hạn provider và xác định duy nhất payment attempt; thời
điểm `created_at` của attempt được dùng lại để retry tạo đúng URL/expiry, không
tạo giao dịch provider mới. Adapter HMAC-SHA512 canonical-sort, dùng mốc GMT+7,
chỉ chấp nhận tiền VND nguyên (x100 theo contract VNPay), IP/locale/bank code
hợp lệ và callback có chữ ký, merchant, reference, amount hợp lệ. Unit
gateway/request 5/5, MySQL attempt 6/6, API typecheck/build và full suite 547
pass, 6 skip đạt; không gọi VNPay thật hoặc log secret.

Callback V2 đi qua `VnPayPaymentCallbackV2Service`: nếu gateway không xác minh
được chữ ký thì persistence không được gọi. Khi callback đã verified, repository
lấy payment rồi khóa đúng thứ tự `order → payment` như checkout; kiểm tra lại
provider, `V2<paymentId>`, merchant reference, VND và amount từ MySQL trước khi
ghi. Trong cùng transaction, nó cập nhật payment và thêm `payment_events` với
`event_key` idempotent. Callback trùng chỉ replay; provider transaction ID không
được gán sang payment khác hoặc thay ID đã có; payment `completed` không bao giờ
hạ về `failed`. Callback success trễ vẫn có thể ghi nhận completed để luồng
reconciliation/refund xử lý riêng, tuyệt đối không tự khôi phục order/stock.
Unit boundary 2/2 và MySQL 10/10 (gồm concurrent duplicate callback) đạt;
typecheck/build và full API suite 553 pass, 6 skip đạt.

HTTP factory `createVnPayPaymentV2Router` giữ compatibility path tạo URL nhưng
**chưa mount runtime**. `POST /create-payment-url` yêu cầu V2 auth, DTO strict,
idempotency key và lấy `request.ip` từ Express/proxy boundary thay vì body;
response vẫn chỉ là `{ vnpUrl }` để không đổi Web contract. Browser `GET
/payment-return` được public để VNPay redirect về nhưng `VnPayPaymentReturnV2Service`
chỉ xác minh HMAC rồi trả `awaiting_confirmation` hoặc `payment_failed`: không
ghi payment event và không đổi order/stock. Chỉ `GET /vnpay/ipn` gọi
`VnPayPaymentCallbackV2Service` để ghi event; nó trả JSON protocol `00` cho lần
ghi đầu, `02` cho replay/đã hoàn thành, `97` cho chữ ký sai và các mã an toàn
khác cho lỗi lookup/amount/hạ tầng. Focused HTTP 5/5 xác nhận body price bị từ
chối, IP server-derived, browser return không mutation và IPN idempotent; API
typecheck/build và full suite 558 pass, 6 skip đạt.

Khi cutover production, cấu hình `VNP_RETURN_URL` tới HTTPS endpoint
`/api/v1/payment-return` và cấu hình riêng IPN URL HTTPS `/api/v1/vnpay/ipn`
trên portal VNPay. Không dùng browser return hoặc custom webhook header làm
nguồn xác nhận thanh toán. Reconciliation và runtime mount vẫn là việc còn lại
của T34.

## Web identity contract V2 — T38.1

Web có type độc lập `identity-v2.ts` và parser thuần ở
`apps/web/src/services/identity-v2.contract.ts`. Parser coi `DT` của API là dữ liệu
không tin cậy: mọi ID V2 phải là decimal string trong phạm vi signed MySQL `BIGINT`, nên
không chấp nhận JavaScript `number` hoặc chuỗi sai định dạng. Điều này tránh mất chính
xác với ID lớn hơn `Number.MAX_SAFE_INTEGER`.

Customer login bắt buộc `userId` bằng `customerId` và role đúng `CUSTOMER`; backoffice login bắt
buộc `adminId` bằng `accountId`, role phải nằm trong `roleGrants` và không thể là `CUSTOMER`. Profile cho phép
`customerId`/`employeeId` là `null`, nhưng vẫn kiểm tra role scope `global` hoặc `branch`
với `branchId` string. Parser trả `null` khi contract sai để caller fail-closed thay vì
đưa dữ liệu không đúng vào Redux/UI.

Own customer profile dùng response compatibility `/user/:id` hoặc `/user/update/:userId`.
Transport trả `userId` và `fullname`; Web chỉ map thành `customerId` và `fullName` sau khi
kiểm tra ID, email và các trường nullable `username`/`fullname`/`phone`. Đây không thay thế
ownership check của API: endpoint vẫn phải lấy customer từ V2 access context/MySQL.

Migration baseline V2 khai báo entity bằng signed MySQL `BIGINT`, nên range public là
`1..9223372036854775807`. DTO identity, branch và employee dùng chung
`apps/api/src/shared/contracts/v2-entity-id.dto.ts`; parser Web cũng áp dụng cùng range.
Không được dùng `UNSIGNED` range hoặc JSON number ở bất cứ V2 boundary nào, vì sẽ chấp nhận
request không thể lưu trong schema thật hoặc làm mất độ chính xác.

T38.1/T38.2/T38.3 **chưa** thay `EntityId` legacy, không ghi session, không đổi giao diện và không gọi router
V2. Router identity V2 vẫn chưa mount trong runtime legacy; việc nối service/state là lát kế tiếp
sau khi có integration contract phù hợp.

## Web public catalog contract V2 — T39.1

`apps/web/src/types/database-v2.ts` và `services/database-v2.contract.ts` là boundary scalar
chung: entity ID signed BIGINT vẫn là string và money chỉ nhận decimal canonical `DECIMAL(19,4)`;
không có phép đổi sang JavaScript `number`. Public product V2 có type/parser độc lập, allowlist
`id`, `categoryId`, `name`, `slug`, `description`, `basePrice` và image URL HTTP(S). JSON number,
money không canonical, ID overflow và URL media unsafe trả `null` để consumer fail-closed.

T39.1 chưa thay `ProductDto` legacy, chưa gọi Axios/router V2 và chưa render UI mới. Catalog V2 vẫn
độc lập khỏi runtime legacy cho đến checkpoint cutover.

## Web own-cart response contract V2 — T39.2

`apps/web/src/types/cart-v2.ts` và `services/cart-v2.contract.ts` kiểm tra response thành công của
`GET /cart/read/:userId` trước khi Web có thể lưu hoặc render. Chỉ các field item tương thích
`id`, `productId`, `productVariantId`, `name`, `price`, `images`, `size`, `quantity` và
`catalogActive` được map; ID là signed BIGINT string, `price` là `DECIMAL(19,4)` canonical, ảnh
chỉ HTTP(S) và quantity là integer dương bounded. Pagination phải có `page`, `limit`,
`totalItems`, `totalPages` hợp lệ và `totalPages = ceil(totalItems / limit)`.

Parser trả `null` khi envelope không thành công hoặc có ID dạng JSON number, money/media/quantity
không hợp lệ hay metadata mâu thuẫn. Nó dùng chung validator ảnh catalog, nhưng **chưa** đổi
`CartItem`/localStorage legacy, gọi Axios, ghi Redux hoặc render UI. Router cart V2 vẫn chưa mount;
không được wire runtime khi URL compatibility còn trùng route legacy.

## Web order read contract V2 — T39.3

`apps/web/src/types/order-v2.ts` và `services/order-v2.contract.ts` đặt boundary độc lập cho cả
list và detail order V2. Result chỉ giữ order, immutable item snapshot và tracking shipment cần
render; không giữ các field PII/secret nội bộ không thuộc DTO. BIGINT và money vẫn là string,
status/channel/fulfillment dùng đúng enum schema, timestamp là ISO-UTC canonical. Snapshot ảnh
chỉ nhận URL HTTP(S) hoặc path nội bộ bắt đầu bằng `/` không thể đổi origin; cả hai chuẩn hóa thành
`{ url }` trước khi đi xuống UI.

Ngoài shape, parser kiểm tra `orderId` trên từng item, công thức line và tổng order, discount/COD
không vượt hạn mức, ràng buộc online/carry-out/shipping/shipment và pagination bounded dùng chung.
Payload vi phạm trả `null`. T39.3 **chưa** thay `OrderDto`, gọi Axios, ghi Redux, tạo checkout/payment
hay mount router V2; các URL compatibility còn trùng route legacy nên runtime wiring phải đợi
cutover có integration contract.

## Web branch directory contract V2 — T39.4

`apps/web/src/types/branch-v2.ts` và `services/branch-v2.contract.ts` bảo vệ list/detail Branch V2
trước khi dữ liệu đến state hoặc UI. ID branch/manager là signed BIGINT string; code, name, address,
contact nullable, email, enum `central|branch` và pagination đều được validate. Response lỗi hoặc
payload sai trả `null`; only allowlisted branch fields xuất hiện trong type kết quả.

Lát này chỉ đọc contract: không thay `BranchDto`/Axios/Redux/UI legacy, không thực hiện branch
create/update/manager assignment và không mount V2 router. Employee directory/mutation/link/transfer
tiếp tục là boundary riêng vì có authorization/audit nhạy cảm.

## Web employee directory contract V2 — T39.5

`apps/web/src/types/employee-v2.ts` và `services/employee-v2.contract.ts` validate employee directory
theo branch trước khi Web lưu hoặc render. Employee/account/branch ID và salary giữ chính xác dạng
string; profile fields nullable, employee code, email, trạng thái `active|inactive`, timestamp UTC và
pagination đều fail-closed. Không trả hoặc suy luận quyền từ response profile.

T39.5 chưa thay `EmployeeDto`, gọi Axios/Redux/UI hay mount router V2. Employee create/update/
deactivate, link account và transfer là mutation có authorization/audit riêng, nằm ngoài lát read-only.

## Hoàn tất Web consumer contract V2 — T39

T39.1–T39.5 khép lại phần chuẩn bị consumer-side cho public catalog, own-cart, order, branch
directory và employee directory. Các contract chỉ parse response read-only theo allowlist; signed
BIGINT và `DECIMAL(19,4)` luôn là string, dữ liệu không hợp lệ bị từ chối trước state/render.

Đây **không** là runtime cutover: các file contract không gọi Axios, không ghi Redux/localStorage,
không thay UI và không mount router V2. Checkout/payment, branch/employee mutation và việc nối
request thật chỉ được triển khai trong lát có authorization/integration contract; chỉ T42–T44 mới
được quyết định mount/replace legacy sau rehearsal đầy đủ trên DB V2.

## AI catalog repository V2 — T40

`apps/ai-service/app/infrastructure/postgres_repository.py` (trước đây `mysql_repository.py`) đã chuyển catalog AI sang `products`,
`categories` và `product_variants` V2. Product chỉ được đưa vào RAG/Qdrant khi product `active` và có
ít nhất một variant `active`; `EXISTS` tránh bản sao product khi một product có nhiều size. Giá đọc từ
`base_price`; images JSON được chuẩn hoá thành danh sách URL HTTP(S), nên `publicId`, path nội bộ và
shape JSON sai không thể đi vào prompt hay response chatbot.

Từ T08b, mọi câu đọc của AI nhận `store_id` làm tham số đầu, xem [spec](../../specs/005-store-scope-ai/spec.md).

Catalog port có thêm `find_product_by_id`. Worker catalog-event dùng phương thức này để rehydrate đúng
một product cho mỗi event, thay vì đọc toàn bộ catalog rồi lọc bằng Python. T40 cố ý **không** đổi
`get_user_signals`: các bảng hành vi/cart/order legacy sẽ được thay tại T41; RAG, Gemini, embedding và
thuật toán TF-IDF không thay đổi trong lát này.

Unit test kiểm tra SQL V2, filter sellable, parameter binding và media mapping. Integration test thật
chỉ chạy khi chủ động bật database V2 `_test`; nó tạo fixture có token riêng và cleanup trong `finally`:

```powershell
Push-Location apps/ai-service
$env:RUN_DATABASE_V2_TESTS = "true"
$env:DATABASE_NAME = "sale_and_managements_db_test"
& .\.venv\Scripts\python.exe -m pytest tests/test_postgres_repository_integration.py
Pop-Location
```

Test từ chối database không kết thúc bằng `_test`, vì vậy không được chạy nó với database local chính.

## AI personalization query V2 — T41

`get_user_signals(store_id, account_id)` đã không còn đọc `UserBehavior`, `Cart`, `CartProductSize`, `Orders`
hay `OrdersDetails` legacy. Query bắt đầu bằng account/customer `active` (`accounts.id` →
`customers.account_id`), rồi cộng các tín hiệu V2: `customer_product_stats` giữ view/like, cart hiện
tại giữ tín hiệu 10, order `confirmed|completed` giữ tín hiệu 15. Không có customer active hoặc chưa
có tín hiệu sẽ trả danh sách rỗng để ranker giữ fallback catalog generic hiện có.

`behavior_events` là event log bất biến còn `customer_product_stats` là projection cho read path.
Không được cộng cả hai trong cùng request vì một view/like đã xuất hiện trong stats sẽ bị double-count.
T41 không thay trọng số, TF-IDF, embedding, RAG hay model. Closure 2026-09-28 đã mount writer
`/behavior/view/:productId`, `/behavior/like/:productId` và `/behavior/like-status/:productId`.
Writer chỉ nhận customer từ V2 access context, xác minh product/customer active rồi ghi
`behavior_events` và `customer_product_stats` atomically; browser không thể tự khai customer ID.

Integration test AI có thêm fixture account → customer → stats và luôn cleanup theo token. Chạy cùng
lệnh `_test` của T40; test vẫn từ chối database không kết thúc bằng `_test`.

## Giới hạn và kiểm thử chung còn lại

Google OAuth V2 **chưa được chuyển**. `accounts` hiện thiếu provider subject bất biến (Google
`sub`) và issuer/provider constraint. Không được ghép account chỉ theo email, vì email là claim
có thể thay đổi và sẽ tạo rủi ro account takeover. Cần revision DBML/migration được phê duyệt
trước, vẫn giữ giới hạn 49 bảng bằng cách bổ sung field/unique constraint trực tiếp vào
`accounts`.

Để chạy focused integration test MySQL hiện có:

```powershell
$env:RUN_DATABASE_V2_TESTS = "true"
$env:V2_MIGRATIONS_ENABLED = "true"
$env:V2_MIGRATIONS_TARGET_DATABASE = "sale_and_managements_db_test"
npm run test --workspace @sales/api -- tests/integration/databaseV2IdentityAccess.test.ts
```

Khi `RUN_DATABASE_V2_TESTS=true`, Vitest tự chạy tuần tự các file trong API suite. Lý do là các
test V2 dùng chung một database `_test` đã được guard và test seed cố ý thay đổi audit timestamp
để chứng minh idempotency. Unit/API suite không bật V2 vẫn chạy song song như bình thường.

Migration catalog tạo `reviews.order_item_id` và index của nó ở T07. Foreign key
`fk_reviews_order_item` được tạo ở T08, sau khi `order_items` tồn tại; đây là dependency có chủ
đích, không phải bỏ sót constraint.

## Runtime cutover và smoke database chính — T44

Runtime API hiện tạo đúng một `V2Persistence` trong composition root và inject router V2 vào
`createApp`. `app.ts`, `main.ts` và `socket-v2.ts` không import registry model hay router legacy.
Các capability identity, catalog, banner, cart, review, order, inventory, stock request, transfer,
payment method, VNPay, notification và conversation được mount atomically dưới `/api/v1`.
VNPay fail-closed bằng cách không mount transport endpoint khi local chưa có credential; payment
method vẫn hoạt động độc lập.

Browser chỉ gọi API cho chat và recommendation. API mới proxy `/bot/chat`,
`/product/recommend/:productId` và `/recommend-product` sang FastAPI với timeout; personalized
recommendation lấy account từ V2 auth context thay vì tin `userId` do browser gửi. Socket customer
rehydrate authorization từ database ở từng command, persist message V2 trước khi emit và không dùng
room membership làm quyền. Staff claim/assign/routing tiếp tục fail-closed cho tới checkpoint T36.4b
vì permission/resource policy chưa được phê duyệt.

Evidence local ngày 2026-09-27:

- Bốn container MySQL/Redis/Qdrant/RabbitMQ chạy; MySQL/Redis/RabbitMQ healthy.
- Database chính có 50 bảng vật lý (49 bảng nghiệp vụ + `database_v2_migrations`), 104 FK và 6
  migration đã ghi nhận; seed giữ 6 role, 37 permission và 3 payment method.
- API build khởi động được: liveness 200, catalog primary 200, transfer anonymous 401, chatbot body
  sai 400. Focused composition/OTP/chat/recommendation proxy có 19 test đạt; strict typecheck/build đạt.
- FastAPI liveness 200, body chat sai 422; pytest 10 pass/2 skip và mypy strict đạt. Ruff bị Windows
  từ chối đọc duy nhất file rỗng `app/scripts/__init__.py` trong OneDrive (ACL host), không phải lỗi
  lint nội dung; cần khôi phục quyền file hoặc checkout sạch trước final T48.
- Web có 16 file/63 test đạt, typecheck/build đạt; Vite chỉ cảnh báo chunk lớn, không lỗi build.

## Loại bỏ legacy và đồng bộ vận hành — T45–T47

- T45 xóa 50 migration legacy, migration-order helper/test; alias migrate/status/seed mặc định
  chỉ còn runner V2.
- T46 xóa 32 model + registry, router/Socket/token/seed/outbox worker và module compatibility
  legacy. Build luôn xóa `dist` trước compile để artifact cũ không lọt vào image.
- CLI migration deployment yêu cầu `V2_MIGRATIONS_ENABLED=true`, target tường minh và target
  phải khớp chính xác `DATABASE_NAME`; integration runner vẫn bắt buộc hậu tố `_test`.
- API image đóng gói `docs/database-v2` để migration job có DBML/manifest kiểm checksum;
  production outbox command dùng `run-outbox-publisher-v2.js`.
- README, kiến trúc, database, deployment và ADR đã được đồng bộ tiếng Việt theo trạng thái
  runtime chỉ còn V2. Git history là nơi lưu implementation cũ, không giữ bản sao trong runtime.
