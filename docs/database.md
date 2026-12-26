# Cơ sở dữ liệu HappyShop

Ngày cập nhật: 2026-12-26.

## Trạng thái hiện tại

Database V2 revision 18 là schema và persistence runtime duy nhất, gồm đúng **61 bảng
nghiệp vụ**, **180 khóa ngoại** và một bảng metadata `database_v2_migrations` do runner quản
lý. Hai mươi mốt migration V2 được kiểm tra checksum; chạy lại phải báo zero pending. Chuỗi 50 migration
và 32 model legacy đã bị xóa khỏi source runtime sau cutover.

Tên database development mặc định là `sale_and_managements_db`. Integration test chỉ được
phép dùng database có hậu tố `_test`, mặc định `sale_and_managements_db_test`; target guard
từ chối chạy test destructive vào database chính.

Source of truth:

- [DBML revision 18](database-v2/target-schema.dbml)
- [Schema manifest](database-v2/schema-manifest.json)
- [Migration manifest](database-v2/migration-manifest.json)
- [Hướng dẫn Database V2](database-v2/README.md)
- [ADR cutover](adr/0002-database-v2-fresh-cutover.md)
- [ADR tách shop](adr/0003-multi-store-platform.md)
- [ADR khóa chính theo shop](adr/0005-shop-primary-keys.md)

## Quy ước dữ liệu

- Timestamp là `TIMESTAMPTZ` theo UTC, tên bảng/cột `snake_case`. So khớp chữ phân biệt hoa/thường, nên email và slug
  lưu chữ thường, mã voucher, chi nhánh và nhân viên lưu chữ hoa ([ADR-0004](adr/0004-postgresql.md)).
- Mỗi bảng nghiệp vụ có `store_id`. Khóa chính là `(store_id, id)`, FK giữa hai bảng cùng shop là `(store_id, x_id) → (store_id, id)`.
  Riêng `account_roles` giữ khóa `id` ([ADR-0005](adr/0005-shop-primary-keys.md)). Không có index nào chỉ gồm `id`, nên tìm bản ghi luôn phải nêu shop.
  Model của bảng thuộc shop dùng `shopKey()`.
  Mã nghiệp vụ như SKU, slug, mã đơn chỉ duy nhất trong một shop. Code mới phải truyền và lọc theo
  `store_id`. Cột này không có mặc định, nên lệnh ghi thiếu shop bị từ chối.
- Primary/foreign key dùng `BIGINT`; HTTP không ép ID lớn thành JavaScript `number`.
- Lựa chọn của sản phẩm nằm trong `product_options` và `product_option_values`, SKU chọn giá trị qua `variant_values`. Giá bán là
  `COALESCE(price_override, base_price)`. Đọc lựa chọn của SKU bằng `variantChoicesSql()`.
- Tiền dùng `DECIMAL(19,4)` và serialize chính xác, không dùng `FLOAT`.
- Foreign key, unique key, check constraint và index được đặt tại database cho invariant quan trọng.
- Inventory movement, payment attempt và outbox là audit/idempotency record; không xóa tùy tiện.
- PostgreSQL là nguồn dữ liệu chuẩn. Qdrant là read-model có thể rebuild, Redis là dữ liệu tạm thời.
- Không dùng `sequelize.sync({ alter: true })`; mọi thay đổi schema phải qua migration versioned.

## Lệnh development

```powershell
$env:V2_MIGRATIONS_ENABLED='true'
$env:V2_MIGRATIONS_TARGET_DATABASE='sale_and_managements_db'
npm run db:migrate:status --workspace @sales/api
npm run db:migrate --workspace @sales/api
npm run db:seed --workspace @sales/api
```

PostgreSQL chỉ tự tạo database khi data volume được tạo lần đầu. Đổi `DATABASE_NAME` sau đó không đổi tên
database trong volume đã có.

Target phải khớp chính xác `DATABASE_NAME`; cờ enable/target là xác nhận rõ ràng cho release
job, không nên bật thường trực trong API runtime. Runner đọc `.env`, kiểm tra manifest/checksum
và chỉ áp migration còn thiếu. Seed là idempotent.
API startup không chạy migration; nó dùng runtime gate để từ chối khởi động nếu schema không
đúng revision đã build.

### Gán chủ cho `happyshop`

Sau migrate và seed, `happyshop` chưa có chủ. Đặt `STORE_OWNER_EMAIL` và `STORE_OWNER_PASSWORD`
(từ 12 ký tự) trong `.env`, rồi chạy một lần:

```powershell
npm run db:claim-store --workspace @sales/api
```

Lệnh tạo tài khoản chủ shop, gán shop và tạo bản nháp đầu tiên. Nếu email đã có tài khoản hoạt động
và đã xác minh thì dùng luôn tài khoản đó, không đổi mật khẩu. Chạy lại không thay đổi gì. Lệnh từ
chối tài khoản `SUPER_ADMIN` và không thay chủ hiện có. Xóa mật khẩu khỏi `.env` sau khi xong.

Chủ shop đăng nhập tại `/admin/login`, hoặc tại `/login` như khách để vào `/studio` khi Studio được bật.
Nếu đã gán chủ bằng bản cũ của lệnh, chạy lại một lần để tài khoản đó đăng nhập được ở `/login`.

### Dữ liệu mẫu cho HappyShop trên máy cá nhân

Sau `db:migrate`, `db:seed` và `db:claim-store`, có thể nạp danh mục mẫu bằng lệnh sau.

```powershell
npm run db:seed:demo --workspace @sales/api
```

Lệnh chỉ chạy ngoài production, với PostgreSQL tại `localhost`, `127.0.0.1` hoặc `::1` và
`V2_MIGRATIONS_TARGET_DATABASE` khớp `DATABASE_NAME`. Lệnh dùng chủ hiện có của `happyshop`
để ghi phiếu nhập tồn, không cần mật khẩu tài khoản. Ảnh lấy từ `FRONTEND_URL` dưới đường dẫn
`/demo-goods/`. Kiểm tra địa chỉ này trước lần chạy đầu tiên.

Hai chi nhánh mẫu cho nhận hàng, bốn nhóm và 12 sản phẩm được lưu vào database cục bộ.
Mỗi sản phẩm, các SKU, ảnh, sự kiện và tồn đầu kỳ được lưu cùng nhau. Nếu lệnh bị ngắt,
chạy lại để thêm các món còn thiếu. Món đã nhập vẫn giữ tên, giá, trạng thái và tồn hiện tại.

### Đặt lại database local

Cutover/reset local chỉ dành cho database development mới và có target guard riêng:

```powershell
npm run db:v2:cutover:local --workspace @sales/api
```

Không chạy lệnh cutover lên staging/production hoặc database có dữ liệu cần giữ. Xóa Docker
volume sẽ xóa toàn bộ dữ liệu PostgreSQL local; lần `infra:up` sau tạo volume/database rỗng và vẫn
phải chạy migrate + seed.

## Integration test

Các test PostgreSQL V2 là opt-in và bắt buộc target `_test`:

```powershell
$env:RUN_DATABASE_V2_TESTS='true'
$env:V2_MIGRATIONS_ENABLED='true'
$env:V2_MIGRATIONS_TARGET_DATABASE='sale_and_managements_db_test'
npm run test --workspace @sales/api
```

Không tái sử dụng database development cho integration test. Database `_test` dùng cùng PostgreSQL
container và chỉ tốn dung lượng theo schema/dữ liệu test; nó tồn tại trong named volume cho tới
khi bị drop hoặc volume bị xóa.

## Quy trình thay đổi schema

1. Sửa DBML và schema manifest; chạy `npm run db:v2:validate` và `npm run test:db:v2`.
2. Thêm migration V2 forward-only và cập nhật migration manifest/checksum.
3. Viết test đỏ cho constraint/repository/use case, rồi triển khai đến khi xanh.
4. Rehearsal trên `_test`; xác nhận table/FK/checksum/zero-pending và seed idempotent.
5. Review compatibility API/Web/AI, backup và rollback plan trước release.
6. Production chạy migration bằng job one-off trước khi deploy app phụ thuộc schema mới.

## Production

Fresh local cutover không chứng minh migration dữ liệu production. Trước release phải:

- chạy [diễn tập](operations/runbook.md#diễn-tập-trước-khi-phát-hành) trên bản sao môi trường thật. Lệnh sao lưu, phục hồi, nâng cấp
  và đối soát số dòng, tiền, tồn kho, lượt giữ hàng, voucher và quyền;
- xử lý từng trường hợp trong [`sql/open_exceptions.sql`](sql/open_exceptions.sql);
- xem [`sql/inspect_database.sql`](sql/inspect_database.sql): kích thước bảng, ràng buộc chưa kiểm và index hỏng;
- ghi owner phê duyệt, maintenance/compatibility window và rollback runbook.

Không tự động down-migration dữ liệu production. Khi cần thay đổi breaking schema, dùng
expand/migrate/contract qua nhiều release.
