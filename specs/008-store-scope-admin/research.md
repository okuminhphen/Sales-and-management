# Research: Khu quản trị theo shop

## R1. Địa chỉ dùng số của shop

- **Decision**: Web dùng `/stores/{storeId}/admin`, API dùng `/api/v1/stores/{storeId}/…`. `/admin` và API không nêu shop vẫn là HappyShop.
- **Rationale**: Theo [kiến trúc nền tảng](../../docs/platform/architecture.md): khách dùng `slug`, quản trị dùng `storeId`. Số không đổi khi shop đổi tên địa chỉ.
  Địa chỉ `/s/{slug}` chỉ mở cho shop đã xuất bản, còn khu quản trị phải mở được cả bản nháp.
- **Alternatives considered**: `/s/{slug}/admin`: phải cho một đường dưới `/s` mở shop nháp, dễ kéo theo cả trang mua hàng. Gộp vào `/studio/{storeId}`: Studio
  dùng phiên khách hàng, khu quản trị dùng phiên nhân viên.

## R2. Một cổng trước mọi route

- **Decision**: `/api/v1/stores/{storeId}` dùng lại nguyên bộ route đang có. Trước bộ route có một cổng: chỉ `POST /admin/login` đi qua khi chưa có phiên. Mọi
  yêu cầu khác phải là của người điều hành shop.
- **Rationale**: Nhiều route đọc là công khai, vì trang mua hàng cần. Với shop nháp thì phải kín hết. Một cổng thì route thêm sau này cũng tự kín.
- **Alternatives considered**: Gắn quyền cho từng route đọc: sót một route là lộ bản nháp. Bộ route riêng cho quản trị: chép lại hơn mười hàm dựng route.

## R3. Không có quyền thì trả lời như chưa đăng nhập

- **Decision**: Số không tồn tại, tài khoản không có vai trò và tài khoản chỉ là khách đều nhận 401 giống nhau. Số sai định dạng nhận 404.
- **Rationale**: Không ai dò được shop nào có thật. Web đã xử lý 401 bằng cách bỏ phiên và về trang đăng nhập, đúng với nhân viên vừa bị thu hồi quyền.

## R4. Cổng phân giải quyền, route dùng lại

- **Decision**: Lớp xác thực của route bỏ qua việc đọc lại khi yêu cầu đã có quyền của đúng shop đó.
- **Rationale**: Mỗi lần phân giải quyền tốn khoảng tám lượt đọc. Quyền vẫn được đọc lại ở từng yêu cầu. So shop trước khi dùng lại để quyền của shop này không
  bao giờ dùng cho shop khác.

## R5. Web dùng lại cách của trang mua hàng

- **Decision**: `config/shop.ts` đọc thêm dạng `/stores/{storeId}`. `basename`, đường dẫn API và khóa lưu trữ đi theo như R1 và R5 của
  [007](../007-store-scope-web/research.md). Khóa có tiền tố `store:{storeId}:`.
- **Rationale**: Mọi liên kết `/admin` trong khu quản trị giữ nguyên. Đổi shop là tải lại trang.

## R6. Tên shop chỉ hiện sau khi đăng nhập

- **Decision**: `GET /api/v1/stores/{storeId}` nằm sau cổng, trả tên, `slug` và shop đã mở bán chưa. Trang đăng nhập không nêu tên shop.
- **Rationale**: Tên của bản nháp là thông tin riêng. Đọc lại mỗi lần mở trang nên đổi tên có hiệu lực ngay và quyền được kiểm lại.
