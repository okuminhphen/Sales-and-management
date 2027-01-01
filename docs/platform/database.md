# Database · Từ một cửa hàng sang nhiều shop

Cập nhật 2027-01-01 · [DBML mục tiêu đầy đủ](target-schema.dbml) · [Schema đang chạy](../database-v2/target-schema.dbml) · [M1a](studio-m1a.md)

**Phân biệt các mốc schema.** PostgreSQL 17 là nguồn chuẩn. Bảng metadata migration do runner quản lý riêng.

| Mốc | Bảng nghiệp vụ / FK | Trạng thái |
| --- | --- | --- |
| V2 revision 4 | 49 / 104 | Mốc cũ, sáu migration đầu. Checksum giữ nguyên. |
| M1a | 55 / 117 | [Migration 0007](../../apps/api/src/database/v2/migrations/0007-store-studio.ts) thêm 6 bảng và 13 FK. Nay nằm trong chuỗi chính. |
| V2 revision 5 | 55 / 160 | [Migration 0008](../../apps/api/src/database/v2/migrations/0008-store-scope.ts) gắn `store_id` cho 43 bảng, 70 FK ghép, unique theo shop và shop `happyshop`. |
| V2 revision 6 | 55 / 160 | [Migration 0009](../../apps/api/src/database/v2/migrations/0009-store-scope-required.ts) bỏ mặc định của `store_id`. Lệnh ghi phải nêu shop. |
| V2 revision 7 | 55 / 161 | [Migration 0010](../../apps/api/src/database/v2/migrations/0010-category-profile.ts) thêm `categories.catalog_profile_id`. Danh mục cũ nhận hồ sơ của shop. |
| V2 revision 8 | 55 / 161 | [Migration 0011](../../apps/api/src/database/v2/migrations/0011-shop-list-indexes.ts) thay bốn index của `orders` và `products` để danh sách của một shop đọc đúng thứ tự. |
| V2 revision 9 | 55 / 161 | [Migration 0012](../../apps/api/src/database/v2/migrations/0012-shop-primary-keys.ts) đổi khóa chính của 44 bảng thuộc shop sang dạng mở đầu bằng `store_id` ([ADR-0005](../adr/0005-shop-primary-keys.md)). |
| V2 revision 10 | 58 / 168 | [Migration 0013](../../apps/api/src/database/v2/migrations/0013-product-options.ts) thêm ba bảng lựa chọn, giá theo SKU, loại hàng, thuộc tính, phiên bản sản phẩm và cờ nhận hàng của chi nhánh. Cỡ cũ thành lựa chọn, `options_snapshot` thay `size_name_snapshot`. |
| V2 revision 11 | 58 / 168 | [Migration 0014](../../apps/api/src/database/v2/migrations/0014-shop-in-every-query.ts) bỏ unique riêng của `id` ở 42 bảng, vì mọi câu truy vấn đã nêu shop. Hàng đợi sự kiện có index theo loại, chỉ gồm sự kiện đang chờ. |
| V2 revision 12 | 57 / 167 | [Migration 0015](../../apps/api/src/database/v2/migrations/0015-drop-sizes.ts) bỏ bảng `sizes` và `product_variants.size_id`. Dừng lại nếu còn SKU có cỡ mà chưa có lựa chọn. |
| V2 revision 13 | 60 / 177 | [Migration 0016](../../apps/api/src/database/v2/migrations/0016-store-assistant.ts) thêm `design_sessions`, `design_runs`, `design_candidates`. Bảng lượt cũng là hàng đợi của worker. Xóa phiên thì xóa hết lượt và phương án. |
| V2 revision 14 | 60 / 177 | [Migration 0017](../../apps/api/src/database/v2/migrations/0017-order-payment-mode.ts) thêm `payment_mode` và `pickup_due_at` vào `orders`. Đơn cũ để trống cách trả tiền. |
| V2 revision 15 | 61 / 180 | [Migration 0018](../../apps/api/src/database/v2/migrations/0018-shop-payment-config.ts) thêm `store_payment_configs` và `payments.payment_config_id`, bỏ `stores.vnpay_binding_ref` chưa từng dùng. |
| V2 revision 16 | 61 / 180 | [Migration 0019](../../apps/api/src/database/v2/migrations/0019-unsettled-payments.ts) thêm `payments.next_check_at` cho worker đối soát. Mã giao dịch hoàn duy nhất trong cả shop, thay vì trong một khoản thu. |
| V2 revision 17 | 61 / 180 | [Migration 0020](../../apps/api/src/database/v2/migrations/0020-order-reports.ts) thêm bốn chỉ mục cho danh sách đơn cần xử lý và báo cáo theo ngày giao. |
| V2 revision 18 | 61 / 180 | [Migration 0021](../../apps/api/src/database/v2/migrations/0021-cancelled-orders.ts) thêm chỉ mục cho đơn đã hủy, tìm được nhờ [thử tải](evidence/acceptance-2026-12-26.md). |
| V2 revision 19 | 62 / 181 | [Migration 0022](../../apps/api/src/database/v2/migrations/0022-shop-photos.ts) thêm `store_assets`, khóa chính (store_id, id), duy nhất (store_id, provider_key), FK tới stores. |
| V2 revision 20 | 63 / 182 | [Migration 0023](../../apps/api/src/database/v2/migrations/0023-shop-visits.ts) thêm `shop_visits`, khóa chính `(store_id, day, step)`, FK tới `stores` và số lượt `hits`. Seed để trống, không dựng lại lịch sử. |
| **V2 revision 21 (đang chạy)** | 63 / 182 | [Migration 0024](../../apps/api/src/database/v2/migrations/0024-shop-inbox.ts) thêm `staff_handled_seq` mặc định 0 và chỉ mục danh sách hội thoại có tin. Hạ phiên bản làm mất mốc xử lý, giữ nguyên tin nhắn. |
| Đích P0 sau M5, bản phác | 61 / 173 | Giữ và điều chỉnh 48 bảng V2, thay `sizes` bằng tùy chọn, thêm tổng cộng 13 bảng. Bản chạy lưu thêm URL, giữ mô tả ảnh tại khối trong revision và bảo vệ ảnh của mọi bản đã lưu. `store_payment_configs` lấy theo migration 0018 và chưa có trong DBML đích. Ba bảng `design_*` lấy theo migration 0016, khác bản phác trong DBML đích ở vài cột. Không gồm các bảng kênh ngoài P1. |

M1a ghi `store.created` cùng giao dịch vào outbox V2, kèm ID shop trong payload. Publisher hiện chưa phát loại event này. Migration 0008 gán event `store.created` cũ cho đúng shop tạo ra nó, không gán cho `happyshop`.

Mỗi shop có 100 chỗ tính cả lượt đang tải. Xóa ảnh dùng cùng khóa hàng với lưu nháp, kiểm tra mã trong `home` bằng JSONB trên mọi revision và phương án đang mở, còn hạn, đúng chủ và đúng phiên bản. Xóa hàng và ghi `catalog.shop.media_cleanup_requested` trong cùng giao dịch. Giữ lệnh tải cũ để chặn tải lại ngoài ý muốn. Worker kiểm tra lại `store_assets` trước khi xóa tệp.

Ảnh trang được giữ chỗ dưới khóa shop bằng `catalog.shop.media_upload_reserved` trong outbox. Sau khi tải, một transaction kiểm lại quyền, ghi ảnh, lưu ID vào `store_commands.result_ref` và đóng giữ chỗ. Sau 5 phút worker dọn ảnh catalog nhận các lượt chưa chốt, kiểm tra lại theo shop và khóa nhà cung cấp trước khi xóa. Lệnh tới muộn không thể chốt ảnh hết hạn. Worker cần bật `BANNER_MEDIA_CLEANUP_ENABLED`. Sau 20 lần dọn không thành công, worker thử lại mỗi giờ cho ảnh trang. [Quy tắc giữ ảnh](../../specs/036-shop-photos/spec.md).

## 1. Đọc sơ đồ theo ba cụm

Các sơ đồ chỉ chọn quan hệ chính. DBML mô tả cả cột, unique, check, FK ghép và các phần của V2 cần giữ.

```mermaid
erDiagram
    accounts ||--o{ stores : owns
    accounts ||--o{ account_roles : receives
    stores o|--o{ account_roles : scopes
    stores ||--o{ branches : operates
    branches ||--o{ employees : employs
    stores ||--o{ customers : serves
    accounts o|--o{ customers : signs_in
    industry_profiles ||--o{ stores : configures
    industry_profiles ||--o{ categories : defines_fields
    industry_profiles ||--o{ template_versions : supports
    stores ||--|| storefronts : has
    stores ||--o{ store_assets : owns
    stores ||--o{ store_commands : audits
    template_versions ||--o{ storefront_revisions : renders
    stores ||--|{ storefront_revisions : saves
    storefronts }o--|| storefront_revisions : draft
    storefronts }o--o| storefront_revisions : live
```

```mermaid
erDiagram
    stores ||--o{ design_sessions : owns
    storefront_revisions ||--o{ design_sessions : based_on
    design_sessions ||--o{ design_runs : submits
    design_runs ||--o{ design_candidates : produces
    design_candidates o|--o{ design_candidates : refines
    design_sessions }o--o| storefront_revisions : applied_as
```

```mermaid
erDiagram
    stores ||--o{ categories : groups
    categories ||--o{ products : contains
    products ||--o{ product_options : defines
    product_options ||--|{ product_option_values : permits
    products ||--o{ product_variants : sells
    product_variants ||--o{ variant_values : selects
    product_option_values ||--o{ variant_values : describes
    branches ||--o{ inventories : holds
    product_variants ||--o{ inventories : stocked_as
    customers ||--o| carts : uses
    carts ||--o{ cart_items : contains
    product_variants ||--o{ cart_items : chosen
    customers o|--o{ orders : places
    orders ||--|{ order_items : records
    product_variants o|--o{ order_items : snapshots
    order_items o|--o{ inventory_reservations : reserves
    inventories ||--o{ inventory_reservations : backs
    orders ||--o{ payments : collects
    payments ||--o{ refunds : returns
```

## 2. Sở hữu và khóa

| Cụm | Phạm vi và ràng buộc |
| --- | --- |
| `accounts, roles, permissions, role_permissions, payment_methods` | Từ điển và đăng nhập toàn nền tảng. Không cấp mặc định quyền trên dữ liệu từng shop. Phương thức có trong từ điển chưa đủ để shop được sử dụng. |
| `industry_profiles, template_versions` | Phiên bản cấu hình dùng chung, khóa theo code và version. Manifest khai báo dữ liệu, renderer nằm trong code đã kiểm thử. `selectable` cho chọn mới, `renderable` cho tiếp tục phục vụ. |
| `stores, account_roles` | Slug duy nhất toàn nền tảng. Chủ sở hữu xác định bằng owner_account_id. Chỉ grant global mới cho phép store_id NULL. Kiểm tra loại vai trò theo phạm vi trong dịch vụ. Tài khoản mua hàng global không có quyền nhân viên. |
| `employees, customers, customer_addresses, branches` | Unique (store_id, account_id) riêng trên nhân viên và khách, cho phép hồ sơ cũ chưa có account. Một khách có hồ sơ riêng ở mỗi shop. Chi nhánh có mã riêng từng shop và cờ pickup_enabled. |
| `storefronts, storefront_revisions, store_assets, store_commands` | Một hàng trạng thái trên mỗi shop. FK ghép ngăn nháp và bản live trỏ sang shop khác, ngăn mẫu khác ngành. Lịch sử lệnh kèm actor, hash và kết quả tối thiểu. |
| `design_sessions, design_runs, design_candidates` | Phiên gắn owner, shop, revision nền và version. Lượt có trạng thái, khóa retry, deadline, lease và tổng token. Phương án/cha cùng phiên qua FK ghép. Chỉ lưu dữ liệu đã kiểm. |
| Catalog, giỏ, kho, đơn, voucher, tiền, vận chuyển, trả hàng | Mọi bảng nghiệp vụ gắn store_id, kể cả dòng con, lịch sử và bảng nối. Unique theo shop cho SKU, mã chi nhánh, mã voucher, slug sản phẩm, mã đơn và checkout_key. |
| Đánh giá, hành vi, hội thoại, tin nhắn, thông báo, outbox | store_id bắt buộc. conversation thuộc một khách của shop. Account nhận thông báo phải được kiểm quyền khi tạo và khi đọc. Bảng `assistant_runs` của hội thoại người mua độc lập với `design_runs`. |

ID số lớn giữ dạng chuỗi qua HTTP. Tiền `DECIMAL(19,4)`, thời gian UTC, số `id` tăng chung trên mọi shop vẫn giữ để bảo toàn ID cũ. Khóa chính của bảng thuộc shop là `(store_id, id)`, trừ `account_roles`. Không bảng nào giữ unique riêng cho `id`. Bộ đếm chung bảo đảm số không trùng, và câu truy vấn luôn nêu shop. Các quan hệ giữa hai bảng thuộc shop dùng FK kiểu `(store_id, variant_id) → (store_id, id)`, trỏ vào khóa chính của cha. Với tùy chọn, thêm cả product_id và option_id. Không cho đổi store_id để di chuyển tài nguyên.

**Cửa hàng tổng hợp.** `stores.industry_profile_id` chốt giải pháp cho toàn shop, ví dụ `general@1`. `categories.catalog_profile_id` trỏ đúng phiên bản hồ sơ dữ liệu danh mục. Manifest của giải pháp khai báo danh sách hồ sơ tương thích. Với shop chuyên ngành, dùng hồ sơ cùng ngành. Với shop tổng hợp, cho phép fashion, electronics, furniture và general cho tạp hóa. `products.product_kind` phân biệt loại chi tiết như giày, áo, túi, đồng hồ, điện thoại, sofa hoặc hàng đóng gói. API kiểm quan hệ này khi tạo, di chuyển, kích hoạt sản phẩm và đổi danh mục. Chặn thay hồ sơ đã có hàng cho đến khi có mapping và kiểm lại thuộc tính, SKU và tồn. Không phát sinh shop hoặc giỏ thứ hai. Bảng `storefront_revisions` tiếp tục khớp mẫu của shop.

**Cấu hình nhận tiền.** Mỗi lần shop kết nối VNPay là một dòng mới trong `store_payment_configs`, và chỉ một dòng đang dùng. Chuỗi bí mật được mã hóa. `payments.payment_config_id` trỏ tới đúng dòng đã ký khoản đó, nên callback về sau khi đổi khóa vẫn kiểm được. Dòng cũ không bị xóa. Đọc [ADR-0007](../adr/0007-shop-payment-secrets.md) và [quy tắc VNPay](specs/online-retail.md).

**Ví dụ kiểm chứng.** A có variant 501, B có cart 77. Chèn dòng (B,77,501) phải thất bại ngay ở FK dù 501 tồn tại. Hai shop có thể đặt cùng SKU `SP01`. Bảng `payments.merchant_reference` và UUID outbox vẫn duy nhất toàn hệ thống để định tuyến callback và chống xử lý trùng. Mã giao dịch và khóa event ngoài có unique theo (store_id, provider, mã ngoài).

## 3. Những điểm cần kiểm bằng giao dịch

1. **Tạo shop và retry.** Dùng unique (owner_account_id, creation_key) và hash yêu cầu. Khóa slug chuẩn hóa, giải quyết đua tạo bằng unique. Tạo revision trước storefronts. Các thay đổi sau đó ghi store_commands trong giao dịch thành công. Kiểm quyền trước khi trả kết quả replay.
2. **Bản thiết kế.** R1 là live, R2 là draft. Bấm dùng phương án C phải khóa storefronts, kiểm draft=R2 và version, kiểm owner/phiên/cha, tạo R3, cập nhật con trỏ draft, session và log cùng giao dịch. Live vẫn là R1. Dữ liệu AI ngắn hạn không được giữ FK ngược từ revision. Hết hạn thì xóa từ lượt chỉnh mới nhất về gốc, xóa phương án con trước lượt sinh ra nó, sau đó mới tới phiên. Khi hủy, xóa brief và instruction sớm sau khi ngăn worker ghi lại. Giữ log chống trùng không có nội dung riêng.
3. **Tác vụ AI.** Khóa hàng shop khi kiểm số lượt đang chạy và tạo run. Cùng khóa, cùng hash trả run cũ. Chỉ nhận kết quả khi lease, deadline, chủ, shop và phiên còn đúng. Một lượt options thành công ghi ba phương án và một gợi ý, refine ghi một con. Ràng buộc số lượng kiểm lúc commit. Tạo FK từ run tới candidate cha sau khi cả hai bảng tồn tại. Lượt đầu không có cha.
4. **SKU.** Các giá trị `size=M` và `color=kem` được định danh bằng ID. Máy chủ sắp theo option ID rồi ghép `11=42|12=83`. Unique (store_id, product_id, option_key) chặn tổ hợp lặp. PK của variant_values giới hạn một giá trị mỗi trục. Dịch vụ kiểm đủ trục, đồng nhất product, code và numeric_value. Mặt hàng không lựa chọn có key `default`, không cần dòng giá trị.
5. **JSON có giới hạn.** Dùng JSON cho manifest, config, attributes và snapshot. Zod kiểm schema, số đo, mã và quyền sở hữu ảnh trước ghi hoặc render. Tài nguyên được dùng bởi phiên bản còn giữ phải được bảo vệ khỏi cleanup. Cột công khai như `images` không chứa URL do agent sinh. Các trường hay lọc như widthCm có thể thêm generated column và index ghép shop sau khi đo EXPLAIN. Giá và tồn luôn ở cột có kiểu.
6. **Giao dịch bán.** Kiểm biến thể khớp sản phẩm của dòng đơn, tồn khớp SKU và chi nhánh nhận, hoàn tiền khớp order và không vượt tiền đã thu. FK cùng shop chưa chứng minh các điều kiện này. Xử lý đơn, voucher, khoản thu và tồn theo [store-commerce](specs/store-commerce.md). Bảo toàn unique chống lặp và đối chiếu inventory_movements.
7. **Chỉ mục.** Đã có ở revision 8: đơn theo (store_id, placed_at, id), (store_id, fulfillment_branch_id, placed_at, id), (store_id, customer_id, placed_at, id) và sản phẩm theo (store_id, status, created_at, id). [Số đo](../../specs/014-shop-lists/research.md). Còn lại (store_id, branch_id, product_variant_id), (store_id, status, fulfilled_at). Hàng đợi nền có index xuyên shop cho dispatch/expiry. Sau khi claim, mọi thao tác nghiệp vụ phải khôi phục đúng store_id. Kiểm tra hiệu năng ghi và index dư trước chốt DDL.

## 4. Kế hoạch chuyển dữ liệu từ V2

**Đã làm ở revision 5.** Chưa có dữ liệu thật nên migration 0008 gộp phần `store_id`, FK ghép, unique theo shop và quyền theo shop của M1, M2, M4. Lý do và giới hạn nằm ở [ADR-0003](../adr/0003-multi-store-platform.md). Hồ sơ danh mục của M2 đã làm ở revision 7. Bảng dưới vẫn áp dụng cho phần còn lại gồm tùy chọn sản phẩm, `pickup_enabled`, `design_*`, snapshot đơn và cấu hình nhận tiền. Trước khi có dữ liệu thật phải quay lại quy trình đầy đủ.

M0 dùng [kiểm kê cấu trúc](../sql/inspect_database.sql) và [số tổng nghiệp vụ](../sql/business_totals.sql) trên bản sao đã xác nhận. Từ 2026-12-26 lệnh [`db:rehearse`](../operations/runbook.md#diễn-tập-trước-khi-phát-hành) làm trọn các bước này. Lưu kết quả theo từng lần chạy. Xác định chủ cho dữ liệu cũ bằng hồ sơ nghiệp vụ, không suy từ số lượng giao dịch. Báo cáo thứ hai dùng các cột V2 trước M5 và không thay thế kiểm tra khôi phục hoặc đối chiếu toàn bộ lịch sử. Đã thử cú pháp trên PostgreSQL cô lập có fixture.

Không dùng reset, không sửa sáu migration đã chạy. [Runtime hiện tại](../../apps/api/src/database/v2/runtime.ts) kiểm đúng danh sách bảng và checksum. Mỗi mốc schema phải có build tương ứng cho model registry, manifest, API, seed và worker. Đề xuất cửa sổ bảo trì khi đổi mốc, dừng tác nhân ghi và xử lý callback có thể phát lại. Nếu không đảm bảo đối soát callback thì hoãn chuyển đổi.

| Mốc | Thao tác dự kiến trên bản sao trước | Điều kiện đi tiếp |
| --- | --- | --- |
| M0 · Kiểm kê | Sao lưu, thử phục hồi, xác nhận chủ shop cũ, kiểm account global, size không dùng, dữ liệu mồ côi, holds, giao dịch chưa rõ và outbox chưa phát. Chốt mapping slug, điểm nhận và binding VNPay. | Có chủ sở hữu xác nhận, bảng đối chiếu và cách xử lý từng ngoại lệ. |
| M1 · Mở rộng | Tạo hồ sơ fashion v1, shop `happyshop`, template và nháp tương thích. Thêm bảng, cột mới ban đầu nullable cho dữ liệu cũ. Giữ unique cũ tới khi đã có khóa thay thế. | Build chuyển tiếp khởi động đúng revision. Shop thứ hai còn khóa. |
| M2 · Điền dữ liệu | Gắn shop cho toàn cây theo bảng cha. Tách lại quyền, giữ người mua, không tự nâng admin. Gán profile cho danh mục và xác minh product_kind, tham chiếu merchant cũ theo từng attempt. Map từng (product, size) sang option size/value, giữ nguyên variantId, SKU, tồn, giá mặc định và liên kết đơn. Lưu bảng ánh xạ cả size không dùng trong hồ sơ di trú. | Mọi bản ghi thuộc shop xác định được. Không tạo tồn mới, không đổi giá trị đơn cũ. |
| M3 · Đối soát | Dựng options_snapshot từ dữ liệu lịch sử. Đã làm ở migration 0013 và bỏ luôn size_name_snapshot, vì chưa có server chạy thật. Gắn payment_mode=legacy nếu không đủ căn cứ. Phân loại thủ công đơn đang mở trước khi bật xử lý mới. Kiểm ảnh, voucher, báo cáo, địa chỉ, conversation và notification. Reindex theo shop, cô lập hàng đợi cũ. | Đủ kiểm tra phía dưới. Không trộn event cũ thiếu phạm vi vào hàng đợi mới. |
| M4 · Ràng buộc và đổi ứng dụng | Thêm unique cha, FK ghép, NOT NULL, thay unique toàn cục thích hợp. Chuyển đọc và ghi sang cấu trúc mới đồng thời, bật riêng shop cũ và thử URL cũ. Rà soát API/AI/job chưa có phạm vi. | Vượt kiểm thử hai shop ở môi trường thử. Duyệt trước khi nhận người bán mới. |
| M5 · Thu gọn | Đã làm ở migration 0015. Không lưu ánh xạ lịch sử, vì migration 0013 đã giữ cỡ của từng SKU trong lựa chọn. Kiểm lại checksum và số bảng đích. | Qua thời gian theo dõi đã chốt, không còn yêu cầu phụ thuộc cột cũ. |

**Đối soát bắt buộc** gồm số dòng từng bảng trước/sau theo ánh xạ, số FK mồ côi hoặc chéo shop bằng 0, tổng tiền đơn/thu/hoàn theo trạng thái và ngày, số hold active, tổng tồn và khả dụng từng cặp chi nhánh–SKU, lượt dùng voucher, số đơn chưa xử lý, sự kiện chưa phát và hash mẫu lịch sử. Chạy lại backfill phải cho cùng kết quả. Thử mất kết nối và chạy lại từ lô cuối.

**Khi cần quay lui**, nếu chưa nhận ghi mới có thể phục hồi snapshot đã thử và chạy lại build cùng revision. Sau khi có ghi mới, dừng nhận lệnh, giữ log và giao dịch mới, tách shop lỗi, đối soát rồi sửa tiến bằng migration đã duyệt. Không phục hồi mù snapshot V2 lên dữ liệu mới. Khôi phục giao diện là thao tác riêng qua revision, không rollback database.

## 5. Kiểm tra tài liệu

Dùng dependency sẵn có từ root để đọc DBML đề xuất. Kiểm tra này chỉ xác nhận cú pháp và đếm quan hệ. Việc tạo DDL PostgreSQL, kiểm tra dữ liệu và chạy migration thuộc kế hoạch sau duyệt.

```powershell
node -e "const s=require('@dbml/core').Parser.parse(require('fs').readFileSync('docs/platform/target-schema.dbml','utf8'),'dbmlv2').schemas[0]; console.log(s.tables.length,s.refs.length)"
```
