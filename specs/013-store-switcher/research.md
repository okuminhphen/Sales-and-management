# Research: Chọn, chuyển và tạo shop trên web

## R1. Dùng lại phiên của danh sách để vào khu quản trị

- **Decision**: Bấm Quản lý bán hàng thì web gọi `GET /stores/{storeId}/profile` bằng token đang có, rồi ghi phiên quản trị của shop đó với chính token này và chuyển trang.
- **Rationale**: Token chỉ nhận diện tài khoản, quyền được đọc lại ở từng yêu cầu trong shop của địa chỉ ([008](../008-store-scope-admin/research.md)). Vì vậy token này đã gọi
  được API quản trị của shop từ trước, form đăng nhập thứ hai không bảo vệ thêm gì. `/profile` nằm sau cổng quản trị và đã trả vai trò, nên không cần API mới.
- **Alternatives considered**: Cấp token mới khi chuyển shop: biến thành cách gia hạn phiên không cần mật khẩu. Khu quản trị tự lấy phiên khách khi mở: đăng xuất khu quản trị
  xong mở lại là vào luôn, rất khó hiểu. Giữ đăng nhập từng shop: đúng nhưng chuyển hai shop phải nhập mật khẩu ba lần.

## R2. Phân biệt mất quyền với hết phiên

- **Decision**: Lời gọi ở R1 nêu token tường minh, nên 401 không xóa phiên của danh sách. Nhận 401 thì đọc lại danh sách bằng lời gọi thường. Phiên hết thật thì lời gọi đó mới
  đưa về đăng nhập, phiên còn thì danh sách mới cho biết shop còn hay mất.
- **Rationale**: Cổng trả cùng một 401 cho hết phiên, mất quyền và shop không tồn tại để không lộ shop. Web phải tự suy ra từ lần đọc thứ hai.

## R3. Đổi cửa hàng là liên kết về danh sách

- **Decision**: Menu tài khoản và trang đăng nhập của khu quản trị có liên kết tới `/studio`. Không dựng thêm danh sách thả xuống ngay trong đầu trang.
- **Rationale**: Chỉ một nơi chọn shop, đọc bằng một phiên. Khu quản trị của shop không có phiên để đọc danh sách của tài khoản, vì `/me/stores` chạy trong HappyShop.

## R4. Giữ nội dung form trong `sessionStorage`

- **Decision**: Lưu tên, địa chỉ tự sửa, giải pháp và lệnh đã gửi gần nhất (nội dung kèm khóa) dưới khóa `store-create:{accountId}`. Xóa khi tạo xong.
- **Rationale**: Cùng cách với `checkoutRecovery`: theo tab, theo tài khoản. Giữ cả khóa chống trùng thì gửi lại sau khi tải trang vẫn trả về shop đã tạo (S1).
- **Alternatives considered**: `localStorage`: còn lại trên máy dùng chung. Giữ trong Redux: mất khi tải lại trang và phải chừa ra khỏi bước dọn dữ liệu khi đổi phiên.

## R5. Kiểm form trên web, máy chủ vẫn quyết định

- **Decision**: Web kiểm độ dài, ký tự và giải pháp đã chọn, nhắc bằng tiếng Việt tại từng ô. Danh sách địa chỉ dành riêng chỉ nằm ở máy chủ. Sau khi web đã kiểm, 400
  `INVALID_STUDIO_INPUT` được hiện tại ô địa chỉ.
- **Rationale**: Địa chỉ dành riêng là quy tắc duy nhất web không biết, nên 400 chỉ còn nghĩa đó. Chép danh sách sang web thì hai bên sẽ lệch.

## R6. Chủ HappyShop thiếu vai trò khách

- **Decision**: `db:claim-store` cấp thêm vai trò `CUSTOMER` toàn cục cho tài khoản chủ, chạy lại không đổi gì.
- **Rationale**: Trang đăng nhập của khách chỉ nhận tài khoản có vai trò này, còn tài khoản do lệnh tạo ra thì không có. Đây là vai trò mọi tài khoản tự đăng ký đều có, không
  mở thêm quyền quản trị. Hồ sơ khách được tạo ở lần đăng nhập đầu như với shop khác. Khi `happyshop` đổi chủ, chủ cũ còn là khách như mọi nhân viên đã nghỉ, không còn quyền quản trị nào.
- **Alternatives considered**: Bắt đăng ký trước rồi mới chạy lệnh, như tài liệu cũ: dễ bỏ sót và không sửa được sau khi đã gán chủ.

## R7. Đăng xuất một nơi là đóng cả lần đăng nhập

- **Decision**: Bấm Đăng xuất ở đâu cũng xóa mọi phiên có cùng token trong tab. Shop từ chối (401) thì chỉ xóa phiên của shop đó.
- **Rationale**: Từ R1, một lần nhập mật khẩu mở được nhiều shop. Nếu chỉ đóng một nơi thì trên máy dùng chung, người ngồi sau vẫn vào được các shop còn lại tới khi token hết
  hạn. Muốn sang shop khác thì đã có Đổi cửa hàng.
- **Alternatives considered**: Thu hồi token ở máy chủ: cần bảng phiên, token chỉ sống 15 phút nên chưa đáng.
