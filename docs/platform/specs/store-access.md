# Spec · Tài khoản và cửa hàng

Cập nhật 2026-12-25 · Đề xuất P0 · PL-01, PL-02 · Module `store-access` · [Quy ước API](../architecture.md)

## Mục tiêu và hành trình

Là người bán, tôi muốn dùng cùng tài khoản đã xác minh để mở và chuyển giữa các shop. Là người mua, tôi muốn lịch sử và thông tin giao dịch của mình chỉ hiện đúng nơi. Phiên bản đầu chưa hỗ trợ đồng sở hữu, chuyển quyền, xóa vĩnh viễn hoặc tái sử dụng slug.

## Quy tắc

**Đang có ở [M1a](../studio-m1a.md)** — Kiểm quyền owner trực tiếp bằng tài khoản và giữ slug `happyshop` cho dữ liệu cũ. Từ [T10](../../../specs/012-store-create/spec.md), tạo shop ghi luôn danh mục của giải pháp để chủ sửa hoặc xóa, và danh sách shop gồm cả nơi tài khoản làm nhân viên. Từ [T11](../../../specs/013-store-switcher/spec.md), một lần đăng nhập mở được mọi shop trong danh sách, và URL sai dẫn về danh sách chứ không mở shop khác. BR-5 có từ [T15](../../../specs/022-publish-shop/spec.md) bằng API, chưa có màn hình cho quản trị nền tảng. Các quy tắc dưới đây mô tả đích mở bán.

- **BR-1** Tái sử dụng đăng ký OTP và đăng nhập. Bắt đầu từ [AI](store-builder.md) hoặc từ thẻ ngành. Cả hai tới cùng bước xác nhận tên 2–100 ký tự, một trong bốn giải pháp được hỗ trợ và slug 3–48 ký tự chữ thường ASCII, số, gạch nối đơn ở giữa. Chuẩn hóa trước khi kiểm, chặn `admin`, `api`, `platform`, `support`. Kiểm tra trên UI chỉ là gợi ý, unique ở DB quyết định.
- **BR-2** Một giao dịch tạo shop `active`, gắn owner từ access context, chốt giải pháp cho trang chủ và tập hồ sơ danh mục tương thích, tạo danh mục gợi ý chỉnh được, một bản nháp ban đầu và sự kiện `store.created`. Không sinh địa chỉ, tồn hoặc khách giả. Không tạo trùng khi retry. Chưa có bản công khai. Lỗi bất kỳ bước nào hoàn tác toàn bộ.
- **BR-3** Tài khoản dùng chung. Hồ sơ mua hàng tạo theo cặp shop và tài khoản khi người mua sử dụng tính năng cá nhân lần đầu, kể cả lúc gộp giỏ. Không sao chép địa chỉ, điểm, lịch sử hoặc quyền giữa các shop. Đổi shop phải giải quyết lại quyền trong DB.
- **BR-4** Chủ sở hữu là `stores.owner_account_id`. Quyền nhân viên được cấp riêng cho shop hoặc chi nhánh của shop. Kiểm tra trạng thái tài khoản, nhân viên, quyền và tài nguyên trên mỗi lệnh. Không suy quyền từ `manager_employee_id`, JWT cũ hay `SUPER_ADMIN` của V2.
- **BR-5** `active → suspended → active` do quản trị nền tảng, bắt buộc lý do và ghi log. Khi tạm ngưng, chặn đọc public, đặt hàng, sửa trang, xuất bản và tạo phiên AI. Giữ đọc đơn của chính khách, đối soát thanh toán và luồng xử lý đơn cũ có kiểm quyền. Khôi phục cần chủ shop xuất bản lại. Tách hành vi này khỏi chủ shop chủ động gỡ trang.

| Vai trò trong ngữ cảnh | Được phép | Ngoài quyền |
| --- | --- | --- |
| Quản trị nền tảng | Quản lý phiên bản mẫu, tạm ngưng, xem tình trạng vận hành tối thiểu | Đọc hồ sơ khách, duyệt hoàn tiền, sửa trang thay chủ shop |
| Chủ shop | Toàn bộ cấu hình, AI, xuất bản, danh mục, chi nhánh, phân quyền và đơn của shop | Cấp quyền nền tảng, thao tác shop khác |
| Quản lý chi nhánh | Đơn, tồn, bàn giao, báo cáo chi nhánh được giao | Xuất bản, thiết kế, xem toàn shop |
| Nhân viên bán hàng / kho | Bán hàng xử lý đơn và thu tiền khi có quyền. Kho nhập và điều chỉnh tồn trong chi nhánh. | Tự mở rộng vai trò, hủy giao dịch đã hoàn tất |
| Khách đăng nhập | Giỏ, hồ sơ, đơn và thông báo của mình trong shop | Tra cứu khách khác hoặc nháp |
| Khách vãng lai | Trang đã xuất bản và giỏ trên thiết bị | Checkout và dữ liệu cá nhân trên server |

## HTTP và UI

Dưới `/api/v1`, `POST /stores` nhận `{name, slug, industryCode}` với `Idempotency-Key`. Trả 201 gồm `storeId, slug, draftRevisionId, version`. `GET /me/stores` liệt kê shop có quyền vận hành kèm mã vai trò ([hợp đồng](../../../specs/012-store-create/contracts/stores-http.md)). Quản trị nền tảng không thấy shop nào ở đây. `PUT /stores/:storeId/staff/:employeeId/grants` thay tập quyền hợp lệ của nhân viên đã gắn tài khoản, chỉ owner. Đã có từ T06b, mỗi nhân viên tối đa một vai trò tại chi nhánh đang làm ([spec](../../../specs/010-staff-grants/spec.md)). `POST /platform/stores/:storeId/suspend|resume` là hai lệnh riêng cho quản trị nền tảng.

Trang chọn shop có trạng thái chưa có shop, đang tải, quyền bị thu hồi và tạo lại sau lỗi. Hiển thị tên và slug ở đầu mọi trang quản trị. Không chọn mặc định shop đầu tiên khi URL sai.

## Nghiệm thu

- **S1** Hai tài khoản giành cùng slug chuẩn hóa, đúng một shop được tạo. Tài khoản còn lại nhận 409 `SLUG_TAKEN`, giữ dữ liệu form. Gửi lại lệnh đã thành công cùng khóa và cùng nội dung trả đúng shop cũ.
- **S2** Một người là owner A, nhân viên kho B, khách C. Tại B người đó không được chỉnh mẫu hoặc xem báo cáo A bằng cách đổi ID. Thu hồi quyền có hiệu lực từ yêu cầu tiếp theo và ngắt đăng ký realtime.
- **S3** Khi tạm ngưng shop A đang có đơn, link công khai không còn bán hàng, khách cũ của A vẫn đăng nhập và xem được đơn. Shop B bán bình thường. Callback của A tiếp tục đối soát đúng giao dịch A. Khôi phục không tự mở trang.
- **S4** Tạo shop lỗi khi khởi tạo nháp thì không còn shop dở dang hoặc slug bị chiếm.
- **S5** Cùng owner có hai shop, một chuyên ngành, một tổng hợp. Mỗi shop có thể dùng cùng SKU và có danh sách khách, báo cáo, quyền và cấu hình thanh toán riêng. Thử truy vấn theo slug, ID và endpoint cũ bằng account của người khác phải bị từ chối với mọi dữ liệu quản trị.
