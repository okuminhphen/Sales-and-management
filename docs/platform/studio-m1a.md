# Studio M1a · Tạo và lưu nháp theo chủ cửa hàng

Cập nhật 2026-12-27 · Đã kiểm thử cục bộ · [Review](review-2026-12-19.md) · [Kế hoạch](plan.md)

## Có thể làm gì

Đăng nhập bằng tài khoản khách hàng hiện có, vào **Tài khoản → Cửa hàng của tôi** hoặc `/studio`. Chọn thẻ của một trong bốn giải pháp, nhập tên và địa chỉ. Ô nào sai thì lỗi hiện ngay tại ô đó. Nội dung đang nhập còn nguyên khi tải lại trang hoặc phải đăng nhập lại. Khi lưu, API tạo shop, các danh mục của giải pháp và phiên bản đầu tiên. Mở lại từng shop để sửa trang theo khối, xem trước bằng trang thật, mở bán, ngừng bán hoặc dùng lại bản cũ ([spec 022](../../specs/022-publish-shop/spec.md)). **Quản lý bán hàng** mở khu quản trị của shop, không hỏi lại mật khẩu, để sửa danh mục, nhập sản phẩm và chi nhánh. **Đổi cửa hàng** trong menu tài khoản đưa về danh sách. Danh sách gồm shop bạn sở hữu và shop bạn làm nhân viên, kèm vai trò. Chỉ người sở hữu thấy **Soạn trang**, được đọc và ghi bản nháp.

## Ảnh trong Chỉnh trang

Mở **Phần mở đầu → Có ảnh** hoặc **Giới thiệu**. Bấm **Tải ảnh lên** hoặc chọn một ảnh thu nhỏ. Dùng JPG, PNG hoặc WebP tối đa 5 MiB. Viết **Mô tả ảnh** cho người dùng trình đọc màn hình, tối đa 255 ký tự. Có thể để trống với ảnh trang trí. Kiểm tra khung điện thoại, **Lưu bản nháp**, rồi **Mở bán**.

Mỗi cửa hàng giữ tối đa 100 ảnh. **Bỏ ảnh** chỉ gỡ ảnh ở khối đang sửa. Để lấy lại chỗ, bấm **Xóa** dưới ảnh chưa dùng, rồi **Xác nhận xóa**. Nếu ảnh còn ở khối khác, hãy bỏ ảnh khỏi khối đó trước. Cửa hàng giữ ảnh trong mọi bản đã lưu để có thể khôi phục, kể cả khi bạn đổi ảnh rồi lưu bản mới. Phương án trợ lý còn áp dụng được cũng giữ ảnh.

Khi đổi chỗ khối, ảnh đang tải đi theo khối. Nếu bạn đóng hoặc bỏ khối, ảnh tải xong vẫn có trong danh sách. Phần mở đầu sẽ thử banner rồi món mới nhất. Khi mạng lỗi, **Thử lại** dùng cùng khóa. [Spec 036](../../specs/036-shop-photos/spec.md).

## Thử trợ lý chọn mẫu

Phần này mô tả mẫu có sẵn trên thiết bị, dùng khi trợ lý AI tắt hoặc khi chủ shop bấm **Dùng mẫu có sẵn**. Trợ lý AI theo [spec 025](../../specs/025-assistant-studio/spec.md).

1. Mở `/studio`, chọn shop mẫu **Góc Phố** hoặc nhập “Shop Góc Phố, bán giày, áo và điện thoại, thích màu xanh lá” rồi bấm **Gợi ý từ mô tả**. Nếu chưa rõ ngành, chọn một giải pháp. Sửa tên hoặc địa chỉ trước khi tạo.
2. Bấm **Tạo bản nháp và xem 3 phương án**. Bước này giữ địa chỉ và tạo nháp mặc định. Với shop đã có, mở nháp rồi bấm **Gợi ý 3 phương án**.
3. Chọn **Món nổi bật**, **Xem nhanh** hoặc **Chọn giúp tôi** để quay về phương án được đề xuất. Khung xem thử là trang thật. Khi shop chưa có sản phẩm, trang dùng hàng minh họa có nhãn. Mở danh sách, chọn điện thoại để xem thông số rồi chuyển sang khổ **Điện thoại**.
4. Thử “Đổi nền sang xanh biển”, “Dùng ảnh lớn” hoặc “Đổi tiêu đề thành Góc quen của bạn”. Dùng **Xem bản trước**, **Hoàn tác** hoặc **Bỏ đề xuất**. Bỏ đề xuất giữ nguyên shop và bản nháp trước khi mở trợ lý.
5. **Dùng bản này và lưu nháp** chỉ ghi cấu hình đã chọn. Nếu tab khác đã lưu trước, chọn giữ nội dung đang sửa hoặc tải bản mới nhất.

![Ba hướng cho shop tổng hợp và phần xem trước trong Studio React](evidence/guide-review.png)

[Xác nhận tên và giải pháp](evidence/guide-start.png) · [Khổ điện thoại](evidence/guide-mobile.png) · [Lần thử lưu tay với MySQL trước khi thêm trợ lý](evidence/studio-m1a.png)

Ba ảnh trợ lý chụp từ Web đã build trên Edge với phiên và API giả lập. Lần thử lưu tay trước đó dùng API và MySQL tạm. “Địa chỉ dự kiến” chỉ slug đã giữ chỗ. Shop mở bán có trang công khai tại `/s/{slug}`. Chưa có kết nối thanh toán riêng của shop. [Demo HTML độc lập](../../apps/landing/studio.html) dùng dữ liệu riêng trong trình duyệt.

### Cách xử lý mô tả

[Bộ gợi ý cục bộ](../../apps/web/src/pages/StoreStudio/designGuide.ts) nhận tối đa 2.000 ký tự, dùng từ khóa để nhận diện nhóm hàng, so sánh từ và cặp từ với các câu mẫu để chọn bố cục. Nếu chưa xác định được bố cục, dùng mặc định của ngành. Người dùng có thể chỉnh lại. Câu nhiều nghĩa, từ phủ định và tên riêng có thể bị hiểu sai. Bộ chỉnh bằng lời chỉ hỗ trợ một số mẫu câu cho tiêu đề, bảng màu và bố cục. Không gọi mô hình ngôn ngữ, dịch vụ chat hoặc công cụ mua hàng.

Câu mô tả không được ghi vào URL, lưu trữ trình duyệt của ứng dụng hoặc gửi lên API. Tên, slug và giải pháp trong form được giữ trong tab cho tới khi tạo xong, và chỉ gửi sau khi xác nhận. Tối đa 20 trạng thái xem thử nằm trong bộ nhớ của màn hình. Khi chọn lưu, dùng API sửa tay với cấu hình phiên bản 2, phiên bản nền và khóa chống lặp. Lịch sử đề xuất mất khi rời màn hình. Ảnh minh họa dùng lại [hình vẽ của landing](../../apps/landing/illustrations.js) được đóng gói cùng Web. Phiên, lịch sử và mô hình thuộc [trợ lý trên server](specs/store-builder.md).

## Mở rộng tương thích

| Thành phần | Khi tắt (mặc định) | Khi bật |
| --- | --- | --- |
| `V2_STORE_STUDIO_ENABLED` | Không có API Studio | Mở API nháp theo chủ |
| `VITE_STORE_STUDIO_ENABLED` | Không có liên kết hoặc route Studio trên Web | Thêm route đăng nhập `/studio`, `/studio/:storeId` và liên kết từ Tài khoản |

Từ schema revision 5, sáu bảng của migration `0007-store-studio` luôn có trong database. Cờ không còn chọn schema nên bật hoặc tắt không cần chạy lại migration. Checksum của 0007 giữ nguyên, database đã bật Studio nâng cấp tiếp bằng migration 0008.

Slug `happyshop` thuộc cửa hàng lịch sử, được migration 0008 tạo và chưa có chủ cho tới khi chạy [`db:claim-store`](../database.md#gán-chủ-cho-happyshop). `happyshop` dùng trang riêng nên không mở bán từ Studio. Chưa có phê duyệt phát hành production.

## Chạy lại trên môi trường phát triển

Dùng một database PostgreSQL 17 riêng, tên có hậu tố `_test`, đã tạo sẵn cho thử nghiệm, tài khoản có quyền trên database đó. Redis cần sẵn sàng cho luồng đăng nhập qua server đầy đủ. Kiểm tra host và port của môi trường riêng trước khi chạy. Từ root, với cấu hình kết nối test của bạn, đặt các biến sau trong terminal API.

```powershell
$env:DATABASE_NAME = 'happyshop_studio_test'
$env:V2_MIGRATIONS_TARGET_DATABASE = $env:DATABASE_NAME
$env:V2_STORE_STUDIO_ENABLED = 'true'
$env:V2_MIGRATIONS_ENABLED = 'true'
npm run db:v2:up --workspace @sales/api
npm run db:v2:status --workspace @sales/api
```

Trên DB thử mới chưa có role, seed theo [quy trình V2](../database.md) với tài khoản seed dành riêng môi trường thử. Đảm bảo lệnh status không còn pending trước khi chạy `npm run dev:api`. Tắt cờ cho phép migrate khi chạy dịch vụ. Trên terminal Web riêng đặt `$env:VITE_STORE_STUDIO_ENABLED='true'` rồi `npm run dev:web`. Vite đọc cờ khi khởi động hoặc build. Với Compose local, cấu hình build truyền cờ Web qua build arg. Các cờ không tự áp migration. Không sử dụng lệnh cutover/reset cho bước này.

## Hợp đồng đã chạy được

Tất cả route dưới `/api/v1` yêu cầu Bearer hợp lệ. Tài khoản phải active và có `email_verified_at` khi ghi. Client không gửi owner, quyền, giá hoặc storeId trong body. Các lệnh ghi nhận header `Idempotency-Key` 1–120 ký tự chữ số ASCII, chữ cái, dấu chấm, gạch dưới, hai chấm hoặc gạch nối. Retry cùng ý định dùng cùng khóa. ID và version là chuỗi số thập phân.

| Lệnh | Kết quả hiện có |
| --- | --- |
| `GET /industries` | Danh sách code, nhãn tiếng Việt, nhóm hàng gợi ý |
| `GET /me/stores` | Các shop tài khoản sở hữu hoặc đang làm nhân viên, kèm `role`, mới nhất trước |
| `POST /stores` | Tạo shop, danh mục của giải pháp, revision đầu, con trỏ nháp, log chống lặp và outbox cùng transaction. Trả 201 và `storeId, slug, draftRevisionId, version`. |
| `GET /stores/:storeId/storefront` | Cấu hình nháp mới nhất, tên, slug và danh mục gợi ý, không cache chung |
| `GET /stores/:storeId/storefront/assets` | Danh sách ảnh của shop, mới nhất trước. |
| `DELETE /stores/:storeId/storefront/assets/:assetId` | Xóa ảnh chưa dùng. Nếu ảnh cần giữ, trả 409 `PHOTO_IN_USE`. |
| `POST /stores/:storeId/storefront/assets` | Một tệp `image` dạng multipart, trả 201 và `{id,url}`. Không đổi phiên bản nháp. |
| `PUT /stores/:storeId/storefront/draft` | Kiểm owner và phiên bản nền, lưu revision bất biến, tăng version, trả receipt. Không sửa bản công khai. |

Ví dụ tạo shop và dữ liệu lưu theo phiên bản 1 trước đây

```json
{"name":"Góc Phố","slug":"goc-pho","industryCode":"general"}
```

```json
{"expectedVersion":"1","config":{"schemaVersion":1,"headline":"Mỗi ngày một món mới","layout":"categories","palette":"green"}}
```

Phiên bản cấu hình nháp này hỗ trợ layout `hero`, `categories`, `list` và palette `rose`, `green`, `blue`, `cream`. Template được cố định trên revision, không cho client thay tùy ý. Không diễn giải lại v1 thành cấu trúc khác. Cấu hình có khối là [phiên bản 2](../../specs/011-storefront-contract/contracts/storefront-config.md), đã chốt hợp đồng và cách chuyển từ v1. API sửa nháp nhận v2. Ví dụ trên là dữ liệu v1 cũ.

Lỗi 400 cho tên, slug, version, khóa hoặc trường không hợp lệ. 401 cho phiên không hợp lệ. 403 khi shop bị tạm ngưng hoặc tài khoản ghi chưa xác minh. 404 cho ID ngoài quyền. 409 cho slug đã có, retry khác nội dung hoặc bản nền đã đổi. 503 cho lỗi hạ tầng. Yêu cầu bị lỗi lưu không làm thay đổi con trỏ nháp.

## Kiểm thử

Từ root và terminal test đã cấu hình đúng database riêng như trên

```powershell
$env:RUN_DATABASE_V2_TESTS = 'true'
$env:VITE_STORE_STUDIO_ENABLED = 'true'
npm run test --workspace @sales/api -- tests/integration/storeStudio.test.ts tests/integration/storeCreate.test.ts tests/integration/databaseV2FullSchema.test.ts tests/integration/databaseV2FullPersistence.test.ts tests/unit/databaseV2Runtime.test.ts tests/unit/storeStudio.test.ts
npm run test --workspace @sales/web -- tests/unit/storePortfolio.test.tsx tests/unit/storeStudio.test.tsx tests/unit/studioGuide.test.tsx tests/unit/commerce/accountPage.test.tsx
npm run typecheck
npm run build
```

Các ca tích hợp dùng dữ liệu fixture trên PostgreSQL và cần database riêng có hậu tố `_test`. Nếu thiếu cờ test, bộ kiểm thử tích hợp Studio sẽ bị bỏ qua. Lệnh `npm run db:v2:validate` xác minh đủ 63 bảng của schema hiện tại.

## Giới hạn trước khi mở cho người bán thật

Áp dụng giới hạn tạo shop và số lần lưu, phân trang danh sách shop theo chủ, chính sách giữ revision, định tuyến sự kiện và xác nhận mức tải. Rà soát xác minh email cho dữ liệu dev cũ. Hoàn thành M0, tách toàn bộ truy vấn catalog, đơn, kho, quyền, thanh toán, chat và gợi ý theo shop. Vượt các bài hai owner và hai shop cùng owner trước khi cho publish. Đọc [ma trận kế thừa](specs/online-retail.md) để biết các luồng phải thử lại.
