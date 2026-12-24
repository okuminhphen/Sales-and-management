# Research: Trang mua hàng theo shop

## R1. Đổi shop là tải lại trang

- **Decision**: Web đọc shop từ địa chỉ một lần khi tải trang. `basename` của router là `/s/{slug}`, nên mọi liên kết trong trang tự ở lại shop đó.
  Sang shop khác là một lần tải trang mới.
- **Rationale**: Trình duyệt tự bỏ Redux, yêu cầu đang chờ và kết nối chat của trang cũ. Phản hồi trễ của shop A không có đường vào trang của shop B.
  Khoảng 40 liên kết đang có không phải sửa.
- **Alternatives considered**: Giữ một ứng dụng và dọn trạng thái mỗi khi đổi shop: phải liệt kê từng slice, từng yêu cầu và từng bộ nhớ tạm, sót một
  chỗ là lẫn dữ liệu. Khách hiếm khi nhảy qua lại giữa hai shop nên lợi ích không đáng.

## R2. HappyShop ở lại địa chỉ gốc

- **Decision**: Địa chỉ không có `/s/{slug}` là HappyShop, như API và Socket.IO. `/s/happyshop` cũng mở được và dùng chung phiên, giỏ.
- **Rationale**: Mọi liên kết cũ, trang quay về của VNPay và phiên đang mở tiếp tục chạy. Web mới ở địa chỉ gốc vẫn gọi API bằng đường dẫn cũ, nên
  triển khai lệch hoặc quay lại bản cũ không làm hỏng HappyShop.
- **Alternatives considered**: Chuyển hướng toàn bộ sang `/s/happyshop`: đổi địa chỉ của shop đang chạy mà khách không được gì.

## R3. Shop nằm trong đường dẫn API

- **Decision**: Gắn nguyên bộ route hiện có dưới `/api/v1/shops/{slug}`. Một middleware tìm shop đang mở và ghi vào `request.storeScope`. Lớp xác thực phân
  giải quyền trong shop đó.
- **Rationale**: Theo [kiến trúc nền tảng](../../docs/platform/architecture.md). Hàm lấy shop giờ bắt buộc nhận `request`, nên quên truyền là lỗi biên dịch.
- **Route quản trị cũng nằm dưới đường dẫn này**: quyền luôn được phân giải trong shop của đường dẫn. Kích thước và vai trò dùng chung cả nền tảng nên cần quyền
  nền tảng, mà quyền này không có ở shop khác HappyShop. Test giữ điều này.
- **Alternatives considered**: Header `X-Store`: dễ quên, không thấy trong log truy cập và phải khai báo thêm với CORS. Tách bộ route riêng cho khách: phải chia
  lại hơn mười hàm dựng route mà quyền không chặt hơn.

## R4. Shop nào mở được

- **Decision**: Shop `active` và đã có bản xuất bản (`storefronts.live_revision_id`). HappyShop không cần bản xuất bản. Còn lại trả 404 giống nhau. Kiểm ở mỗi
  yêu cầu, không nhớ tạm.
- **Rationale**: Nháp là riêng tư theo [Studio M1a](../../docs/platform/studio-m1a.md). Kiểm mỗi lần thì gỡ trang có hiệu lực ngay.

## R5. Phiên và giỏ theo shop

- **Decision**: Khóa của HappyShop giữ nguyên tên. Shop khác thêm tiền tố `shop:{slug}:`. Áp dụng cho phiên, giỏ khách và vị trí cuộn trong danh sách.
- **Rationale**: Phiên lưu mã khách, và mã này khác nhau ở mỗi shop. Khóa đối soát giỏ và đơn đã kèm mã khách nên không trùng giữa hai shop.

## R6. Hồ sơ khách tạo ở lần đăng nhập đầu tiên

- **Decision**: Đăng nhập bằng email ở shop chưa có hồ sơ: kiểm mật khẩu trước, đúng mới tạo hồ sơ với tên là tên đăng nhập. Chỉ áp dụng cho tài khoản
  đã là khách. Đăng nhập lần đầu bằng số điện thoại không được, vì số điện thoại thuộc hồ sơ của từng shop.
- **Rationale**: Theo BR-3 của [tài khoản và cửa hàng](../../docs/platform/specs/store-access.md). Hai lần đăng nhập cùng lúc được khóa duy nhất trong
  database chặn.
- **Alternatives considered**: Tạo hồ sơ khi khách chỉ xem trang: shop có dữ liệu của người chưa đồng ý mua. Dùng chung phiên giữa các shop: khách không
  biết mình vừa trao hồ sơ cho shop nào.

## R7. Quay về sau VNPay

- **Decision**: Từ mã khoản đã xác thực chữ ký, API đọc đơn và shop bán, rồi đưa khách về `/s/{slug}/payment-status`, hoặc `/payment-status` với HappyShop.
- **Rationale**: VNPay chỉ có một địa chỉ quay về cho mọi shop. Shop không lấy từ địa chỉ hay trình duyệt.

## R8. Trợ lý đọc tên shop từ database

- **Decision**: AI service đọc `stores.name` theo `storeId` nhận được. Tên được đưa vào lời dẫn dưới dạng chuỗi có dấu ngoặc kép.
- **Rationale**: Hợp đồng nội bộ không đổi nên không thêm thứ tự triển khai. Tên do chủ shop đặt, cùng mức tin cậy với tên và mô tả sản phẩm đã có trong lời dẫn.
