# Studio M1a · Tạo và lưu nháp theo chủ cửa hàng

Cập nhật 2026-12-19 · Đã kiểm thử cục bộ · [Review](review-2026-12-19.md) · [Kế hoạch](plan.md)

## Có thể làm gì

Đăng nhập bằng tài khoản khách hàng hiện có, vào **Tài khoản → Cửa hàng của tôi** hoặc `/studio`. Chọn một trong bốn giải pháp, nhập tên và địa chỉ. Khi lưu, API tạo shop và phiên bản đầu tiên. Mở lại từng shop để chỉnh tiêu đề, màu và bố cục. Gợi ý danh mục lấy từ hồ sơ giải pháp. Chỉ người sở hữu được đọc và ghi bản nháp.

## Thử trợ lý chọn mẫu

1. Mở `/studio`, chọn ví dụ **Cửa hàng tổng hợp** hoặc nhập “Shop Góc Phố, bán giày, áo và điện thoại, thích màu xanh lá” rồi bấm **Gợi ý từ mô tả**. Nếu chưa rõ ngành, chọn một giải pháp. Sửa tên hoặc địa chỉ trước khi tạo.
2. Bấm **Tạo bản nháp và xem 3 phương án**. Bước này giữ địa chỉ và tạo nháp mặc định. Với shop đã có, mở nháp rồi bấm **Gợi ý 3 phương án**.
3. Chọn **Món nổi bật**, **Xem nhanh** hoặc **Chọn giúp tôi** để quay về phương án được đề xuất. Với mẫu theo danh mục, vào **Điện tử** rồi chọn điện thoại để xem thông số minh họa. Chuyển sang khổ điện thoại và về trang chủ.
4. Thử “Đổi nền sang xanh biển”, “Dùng ảnh lớn” hoặc “Đổi tiêu đề thành Góc quen của bạn”. Dùng **Xem bản trước**, **Hoàn tác** hoặc **Bỏ đề xuất**. Bỏ đề xuất giữ nguyên shop và bản nháp trước khi mở trợ lý.
5. **Dùng bản này và lưu nháp** chỉ ghi cấu hình đã chọn. Nếu có thay đổi ở tab khác, hệ thống yêu cầu tải lại. Sao chép nội dung muốn giữ trước khi tải lại.

![Ba hướng cho shop tổng hợp và phần xem trước trong Studio React](evidence/guide-review.png)

[Xác nhận tên và giải pháp](evidence/guide-start.png) · [Khổ điện thoại](evidence/guide-mobile.png) · [Lần thử lưu tay với MySQL trước khi thêm trợ lý](evidence/studio-m1a.png)

Ba ảnh trợ lý chụp từ Web đã build trên Edge với phiên và API giả lập. Lần thử lưu tay trước đó dùng API và MySQL tạm. “Địa chỉ dự kiến” chỉ slug đã giữ chỗ. Chưa có route công khai cho shop mới, chưa tạo SKU, đơn hàng hoặc kết nối thanh toán của shop. [Demo HTML độc lập](../../apps/landing/studio.html) dùng dữ liệu riêng trong trình duyệt.

### Cách xử lý mô tả

[Bộ gợi ý cục bộ](../../apps/web/src/pages/StoreStudio/designGuide.ts) nhận tối đa 2.000 ký tự, dùng từ khóa để nhận diện nhóm hàng, so sánh từ và cặp từ với các câu mẫu để chọn bố cục. Nếu chưa xác định được bố cục, dùng mặc định của ngành. Người dùng có thể chỉnh lại. Câu nhiều nghĩa, từ phủ định và tên riêng có thể bị hiểu sai. Bộ chỉnh bằng lời chỉ hỗ trợ một số mẫu câu cho tiêu đề, bảng màu và bố cục. Không gọi mô hình ngôn ngữ, dịch vụ chat hoặc công cụ mua hàng.

Câu mô tả không được ghi vào URL, lưu trữ trình duyệt của ứng dụng hoặc gửi lên API. Tên và slug được trích từ đó chỉ gửi sau khi xác nhận. Tối đa 20 trạng thái xem thử nằm trong bộ nhớ của màn hình. Khi chọn lưu, dùng API sửa tay với cấu hình v1, phiên bản nền và khóa chống lặp. Lịch sử đề xuất mất khi rời màn hình. Ảnh minh họa dùng lại [hình vẽ của landing](../../apps/landing/illustrations.js) được đóng gói cùng Web. Trang danh sách và chi tiết mẫu dùng quy tắc hiển thị của bố cục, chưa có cấu hình riêng. [Phiên agent, lưu lịch sử và mô hình](specs/store-builder.md) vẫn thuộc giai đoạn sau.

## Mở rộng tương thích

| Thành phần | Khi tắt (mặc định) | Khi bật |
| --- | --- | --- |
| `V2_STORE_STUDIO_ENABLED` | 49 bảng nghiệp vụ, 104 FK, 6 migration | 55 bảng nghiệp vụ, 117 FK, 7 migration. Mở API nháp theo chủ. |
| `VITE_STORE_STUDIO_ENABLED` | Không có liên kết hoặc route Studio trên Web | Thêm route đăng nhập `/studio`, `/studio/:storeId` và liên kết từ Tài khoản |

Cờ API chọn **bộ schema chính xác**. Phải đặt giống nhau cho migration, API và worker trên cùng database. Migration `0007-store-studio` chỉ thêm `industry_profiles`, `template_versions`, `stores`, `storefront_revisions`, `storefronts` và `store_commands`. [Manifest riêng](../database-v2/studio-manifest.json) ghim checksum nguồn bổ sung trên nền revision 4. Giữ sáu checksum gốc. Không sửa bảng bán hàng V2, không nhập dữ liệu lịch sử và không cấp vai trò quản trị từ phía trình duyệt.

Sau khi đã áp 0007, tắt cờ schema không hoàn tác được migration. Bộ kiểm tra khởi động sẽ từ chối schema sai tập bảng và lịch sử migration. Nếu cần ngừng UI, tắt riêng cờ Vite và build lại. Không xóa bảng hoặc sửa metadata để quay lui. Chưa có phê duyệt phát hành production. Vì không gian tên slug chung, giữ `happyshop` cho cửa hàng lịch sử.

## Chạy lại trên môi trường phát triển

Dùng một database MySQL 8.4 riêng đã tạo sẵn cho thử nghiệm, tài khoản có quyền trên database đó. Redis cần sẵn sàng cho luồng đăng nhập qua server đầy đủ. Kiểm tra host và port của môi trường riêng trước khi chạy. Từ root, với cấu hình kết nối test của bạn, đặt các biến sau trong terminal API.

```powershell
$env:MYSQL_DATABASE = 'happyshop_studio_test'
$env:V2_MIGRATIONS_TARGET_DATABASE = $env:MYSQL_DATABASE
$env:V2_STORE_STUDIO_ENABLED = 'true'
$env:V2_MIGRATIONS_ENABLED = 'true'
npm run db:v2:up --workspace @sales/api
npm run db:v2:status --workspace @sales/api
```

Trên DB thử mới chưa có role, seed theo [quy trình V2](../database.md) với tài khoản seed dành riêng môi trường thử. Đảm bảo lệnh status không còn pending trước khi chạy `npm run dev:api`. Tắt cờ cho phép migrate khi chạy dịch vụ. Trên terminal Web riêng đặt `$env:VITE_STORE_STUDIO_ENABLED='true'` rồi `npm run dev:web`. Vite đọc cờ khi khởi động hoặc build. Với Compose local, cấu hình build truyền cờ Web qua build arg. Các cờ không tự áp migration. Không sử dụng lệnh cutover/reset cho bước này.

## Hợp đồng đã chạy được

Tất cả route dưới `/api/v1` yêu cầu Bearer hợp lệ. Tài khoản phải active và có `email_verified_at` khi ghi. Client không gửi owner, quyền, giá hoặc storeId trong body. Hai lệnh ghi nhận header `Idempotency-Key` 1–120 ký tự chữ số ASCII, chữ cái, dấu chấm, gạch dưới, hai chấm hoặc gạch nối. Retry cùng ý định dùng cùng khóa. ID và version là chuỗi số thập phân.

| Lệnh | Kết quả hiện có |
| --- | --- |
| `GET /industries` | Danh sách code, nhãn tiếng Việt, nhóm hàng gợi ý |
| `GET /me/stores` | Các shop chính tài khoản sở hữu, theo ID mới nhất trước |
| `POST /stores` | Tạo shop, revision đầu, con trỏ nháp, log chống lặp và outbox cùng transaction. Trả 201 và `storeId, draftRevisionId, version`. |
| `GET /stores/:storeId/storefront` | Cấu hình nháp mới nhất, tên, slug và danh mục gợi ý, không cache chung |
| `PUT /stores/:storeId/storefront/draft` | Kiểm owner và phiên bản nền, lưu revision bất biến, tăng version, trả receipt. Không sửa bản công khai. |

Ví dụ tạo shop và lưu thay đổi đầu tiên với hai khóa lệnh khác nhau

```json
{"name":"Góc Phố","slug":"goc-pho","industryCode":"general"}
```

```json
{"expectedVersion":"1","config":{"schemaVersion":1,"headline":"Mỗi ngày một món mới","layout":"categories","palette":"green"}}
```

Phiên bản cấu hình nháp này hỗ trợ layout `hero`, `categories`, `list` và palette `rose`, `green`, `blue`, `cream`. Template được cố định trên revision, không cho client thay tùy ý. Khi bổ sung các khối AI, dùng schemaVersion mới và bộ chuyển đổi rõ ràng cho cấu hình đã lưu. Không diễn giải lại v1 thành cấu trúc khác.

Lỗi 400 cho tên, slug, version, khóa hoặc trường không hợp lệ. 401 cho phiên không hợp lệ. 403 khi shop bị tạm ngưng hoặc tài khoản ghi chưa xác minh. 404 cho ID ngoài quyền. 409 cho slug đã có, retry khác nội dung hoặc bản nền đã đổi. 503 cho lỗi hạ tầng. Yêu cầu bị lỗi lưu không làm thay đổi con trỏ nháp.

## Kiểm thử

Từ root và terminal test đã cấu hình đúng database riêng như trên

```powershell
$env:RUN_DATABASE_V2_TESTS = 'true'
$env:VITE_STORE_STUDIO_ENABLED = 'true'
npm run test --workspace @sales/api -- tests/integration/storeStudio.test.ts tests/integration/databaseV2FullSchema.test.ts tests/integration/databaseV2FullPersistence.test.ts tests/unit/databaseV2Runtime.test.ts tests/unit/storeStudio.test.ts
npm run test --workspace @sales/web -- tests/unit/storeStudio.test.tsx tests/unit/studioGuide.test.tsx tests/unit/commerce/accountPage.test.tsx
npm run typecheck
npm run build
```

Các ca MySQL dùng dữ liệu fixture và cần database riêng có hậu tố `_test`. Nếu thiếu cờ test hoặc cờ Studio, bộ kiểm thử tích hợp Studio sẽ bị bỏ qua. Lệnh `npm run db:v2:validate` chỉ xác minh 49 bảng của baseline V2. Bộ test full schema tách riêng quan hệ ghép của M1a và đối chiếu các trường FK với DBML đích.

## Giới hạn trước khi mở cho người bán thật

Áp dụng giới hạn tạo shop và số lần lưu, phân trang danh sách shop theo chủ, chính sách giữ revision, định tuyến sự kiện và xác nhận mức tải. Rà soát xác minh email cho dữ liệu dev cũ. Hoàn thành M0, tách toàn bộ truy vấn catalog, đơn, kho, quyền, thanh toán, chat và gợi ý theo shop. Vượt các bài hai owner và hai shop cùng owner trước khi cho publish. Đọc [ma trận kế thừa](specs/online-retail.md) để biết các luồng phải thử lại.
