# ADR-0003 — Tách shop, hồ sơ ngành và phiên bản trang bán hàng

## Trạng thái

Accepted cho phần schema — 2026-12-22. Schema revision 5 đã gắn `store_id` cho dữ liệu bán hàng, revision 6 buộc mọi lệnh ghi nêu shop, revision 7 gắn hồ sơ hàng cho từng danh mục, revision 8 có index riêng cho danh sách đơn và sản phẩm của từng shop, revision 9 đưa shop vào khóa chính ([ADR-0005](0005-shop-primary-keys.md)), revision 10 cho sản phẩm có lựa chọn theo ngành. Phần ứng dụng, agent và các mục còn lại vẫn là đề xuất.

## Bối cảnh

HappyShop cần phục vụ nhiều chủ shop, mỗi shop có thể có nhiều điểm bán. Cùng một tài khoản có thể mua ở nhiều nơi. Có bốn giải pháp gồm thời trang & phụ kiện, điện tử, nội thất và tổng hợp. Một shop có thể bán nhiều loại sản phẩm. Người bán có thể nhờ agent tạo trang và muốn xem trước khi công khai.

## Quyết định đề xuất

1. Dùng mô hình nhiều shop trong cùng schema PostgreSQL ([ADR-0004](0004-postgresql.md)) với store_id, FK ghép và kiểm quyền theo shop. Giữ branch là địa điểm vận hành. Tách quyền nền tảng khỏi quyền chủ shop.
2. Tách hồ sơ ngành, mẫu đã đánh phiên bản và cấu hình riêng của từng shop. Dùng SKU theo tổ hợp có giá tùy chọn. Dữ liệu hàng hóa độc lập với giao diện.
3. Dùng chung trình dựng cho chỉnh tay, xem thử AI và live. Agent đưa đề xuất có cấu trúc. Người bán lưu vào nháp và chủ động xuất bản. Tách phiên thiết kế khỏi chatbot người mua.
4. Giữ các runtime hiện có, đưa tác vụ tạo phương án vào worker. Dùng lộ trình chuyển đổi có đối soát lịch sử thay vì tái sử dụng quy trình reset local của ADR-0002.

5. Tách landing tĩnh ra host và vòng phát hành độc lập. Gắn hồ sơ thuộc tính vào danh mục để một shop tổng hợp bán nhiều nhóm sản phẩm. Mọi shop giữ chức năng bán lẻ online hiện có và cấu hình nhận tiền riêng.

## Triển khai schema (2026-12-22)

Dự án chỉ chạy local và chưa có dữ liệu thật, nên gộp phần tách shop của M1, M2 và M4 vào một migration, [0008](../../apps/api/src/database/v2/migrations/0008-store-scope.ts), thay vì cột nullable, backfill theo lô rồi siết ràng buộc. Migration chạy trong một giao dịch và áp được lên database đã có dữ liệu.

- **Bảng shop luôn có.** Migration 0007 vào chuỗi chính. Cờ `V2_STORE_STUDIO_ENABLED` chỉ còn mở API nháp.
- **Shop cũ là `happyshop`.** Dữ liệu và quyền theo chi nhánh hiện có thuộc shop này. Chưa xác nhận chủ nên `owner_account_id` để trống, không suy từ vai trò admin. Check `ck_stores_owner` buộc mọi shop khác phải có chủ. Chưa tạo nháp hoặc storefront cho tới khi có chủ.
- **Mặc định tạm thời.** `store_id` mặc định là `happyshop` để module chưa chuyển vẫn chạy. Ghi thiếu shop vào dữ liệu của shop khác bị FK ghép từ chối. Bản ghi gốc không có cha, ví dụ danh mục hoặc banner, vẫn rơi vào `happyshop` mà không báo lỗi. Vì vậy chỉ mở bán shop thứ hai sau khi chuyển hết module và bỏ mặc định này. Đã bỏ ngày 2026-12-24 bằng migration [0009](../../apps/api/src/database/v2/migrations/0009-store-scope-required.ts) (T09b): lệnh ghi thiếu shop bị từ chối ở mọi bảng bán hàng.
- **Đọc tách theo từng module.** FK chỉ bảo vệ lúc ghi. Module `catalog` (T07a), chi nhánh, nhân viên, tồn kho và chuyển kho (T07b), khách hàng, giỏ, voucher, đơn và giữ hàng cho đơn (T07c), thanh toán, nhập lại hàng trả và phiếu giao (T07d), đánh giá, yêu thích, hội thoại và thông báo (T07e) đã lọc theo shop. Sự kiện gửi đi mang `storeId` (T08a). AI service đã tách (T08b). Socket.IO đã tách (T08c). Trang mua hàng và API đã có đường dẫn theo shop (T09a). Khu quản trị đã theo shop (T09c).

## Phân quyền theo shop (2026-12-22)

- **Chủ shop tách khỏi quản trị nền tảng.** `STORE_OWNER` được suy từ `stores.owner_account_id` ở mỗi yêu cầu, không lưu trong `account_roles` và không cần hồ sơ nhân viên. Bộ quyền nằm trong [access-context.ts](../../apps/api/src/modules/identity-access/application/access-context.ts). Chủ shop không có quyền với tài khoản, vai trò, bảng cỡ dùng chung và audit.
- **Một context, một shop.** `findActiveByAccountId(accountId, storeId?)` chỉ lấy hồ sơ và quyền của shop được hỏi. Shop lấy từ `/shops/:slug` hoặc `/stores/:storeId`. Không nêu shop thì là `happyshop`, vì đường dẫn cũ và `/admin` phục vụ shop này.
- **Chủ shop cấp quyền nhân viên (T06b, 2026-12-24).** Ba vai trò cố định với bộ quyền nằm trong mã nguồn, seed chép sang database. Chủ shop không tự tạo vai trò, vì bảng vai trò dùng chung mọi shop. Mỗi nhân viên một vai trò tại một chi nhánh. Lựa chọn khác nằm ở [research](../../specs/010-staff-grants/research.md).
- **Quyền global chỉ chạy ở `happyshop`.** `SUPER_ADMIN` không có quyền gì trong shop khác. Trong `happyshop` vai trò này vẫn vận hành như cũ, rộng hơn bảng vai trò của [store-access](../platform/specs/store-access.md). Siết lại khi có trang quản trị nền tảng.
- **Ghi chú cho T07.** Hàm kiểm quyền toàn shop không biết chi nhánh hay sản phẩm trong URL có thuộc shop đó không. Hiện chưa shop nào khác có dữ liệu bán hàng. Phải lọc theo shop trong repository trước khi mở shop thứ hai.

## Địa chỉ theo shop (2026-12-24)

- **Shop nằm trong đường dẫn.** Web dùng `/s/{slug}`, API dùng `/api/v1/shops/{slug}`. Một chỗ duy nhất tìm shop trước mọi route, nên shop đóng cửa trả 404 ở mọi nơi. Không dùng header, vì quên header sẽ rơi về `happyshop` mà không ai biết.
- **Đổi shop là tải lại trang.** Không phải viết và giữ đúng phần dọn trạng thái, yêu cầu và kết nối của shop cũ. Đổi lại, chuyển shop chậm hơn một lần tải trang.
- **Tài khoản chung, hồ sơ riêng.** Đăng nhập đúng bằng email ở shop mới sẽ tạo hồ sơ khách trống ở đó. Số điện thoại, địa chỉ và điểm không chép sang, vì shop mới chưa được khách đưa các thông tin này.

- **Khu quản trị dùng số của shop.** Web dùng `/stores/{storeId}/admin`, API dùng `/api/v1/stores/{storeId}`. Slug chỉ tìm được shop đang mở bán, còn chủ shop phải nhập hàng từ lúc còn là bản nháp. Một cổng đứng trước mọi route và chỉ cho chủ và nhân viên của shop đi qua. Shop không tồn tại trả lời giống shop của người khác.

Các lựa chọn khác nằm ở research [T09a](../../specs/007-store-scope-web/research.md) và [T09c](../../specs/008-store-scope-admin/research.md).

## Phương án đã cân nhắc

| Phương án | Lợi ích | Lý do chưa chọn |
| --- | --- | --- |
| Mỗi shop một DB và một deployment | Cô lập hạ tầng rõ | Vận hành, migration và cập nhật mẫu tăng theo số shop. Có thể xét lại cho khách cần hạ tầng riêng. |
| Mỗi shop là một branch V2 | Ít thay đổi ban đầu | Catalog, giỏ và quyền global vẫn chung. Không biểu diễn được nhiều chi nhánh trong một shop. |
| Tách codebase theo ngành | Linh hoạt trình bày | Sửa thanh toán, kho và phân quyền phải lặp lại. |
| Agent sinh trang bằng mã tùy ý | Ít giới hạn về bố cục | Khó kiểm quyền, kiểm thử giao dịch, chỉnh tay, nâng cấp và rollback nhất quán. |

## Hệ quả

Phải kiểm tra mọi truy vấn, cache, job và read model theo shop trước khi mở rộng. FK ghép tăng chi phí index. Mẫu cũ cần chính sách hỗ trợ. Agent bị giới hạn bởi thư viện khối, vì vậy khối mới phải có schema, renderer và test trước khi được đề xuất. Đánh giá lại quyết định khi cần phân vùng theo khách lớn, khi cần giao dịch khác mô hình SKU, hoặc khi tỷ lệ từ bỏ do thiếu linh hoạt tăng cao.

Chi tiết nằm ở [kiến trúc](../platform/architecture.md), [mô hình dữ liệu](../platform/database.md) và [kế hoạch](../platform/plan.md).
