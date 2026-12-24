# Research: Kết nối realtime trong một shop

## R1. Shop nằm trong bước bắt tay

- **Decision**: Client gửi `auth.storeId` khi kết nối, có thể bỏ trống. Máy chủ phân giải quyền bằng
  `findActiveByAccountId(accountId, storeId)`, cùng hàm với API HTTP. Không có quyền thì từ chối.
- **Rationale**: Shop do client nêu chỉ là lựa chọn, quyền luôn đọc từ database. Mỗi tab một kết nối nên mỗi tab một shop.
- **Alternatives considered**: Gửi shop trong từng lệnh: dễ quên và mở đường tráo shop. Namespace `/store-1`: thêm một lớp phải kiểm mà không
  chặt hơn. Lấy shop từ token: một tài khoản dùng nhiều shop cùng lúc thì không chọn được.

## R2. Tên phòng có shop

- **Decision**: `store:{storeId}:conversation:{id}` và `store:{storeId}:order:{id}`. Shop lấy từ quyền đã phân giải, không lấy từ lệnh.
- **Rationale**: Theo [kiến trúc nền tảng](../../docs/platform/architecture.md). Bên phát phải nêu shop, nên quên shop là lỗi biên dịch.

## R3. Kiểm định kỳ thay vì phát sự kiện thu hồi

- **Decision**: Mỗi 30 giây, mỗi API replica kiểm kết nối của chính nó: token còn hạn, và quyền đọc lại giống hệt lúc kết nối. Khác thì ngắt.
- **Rationale**: Quyền mất theo nhiều đường: khóa tài khoản, ngừng hồ sơ, đổi vai trò, đổi chủ shop, token hết hạn, sửa thẳng trong database.
  Phát sự kiện ở từng đường thì sót một đường là hở. So sánh toàn bộ quyền thì không cần liệt kê loại thay đổi nào là quan trọng.
- **Giới hạn**: người vừa mất quyền còn đọc được tối đa khoảng 30 giây. Gửi tin thì bị chặn ngay vì mỗi lệnh đều đọc lại quyền.
- **Chi phí**: một lượt đọc quyền cho mỗi cặp tài khoản và shop đang mở, chạy lần lượt để không chiếm hết kết nối database.
- **Alternatives considered**: Kiểm trước mỗi lần phát tin: phải hỏi mọi replica cho từng tin. Hẹn giờ theo hạn token: chỉ giải quyết một đường.

## R4. Database lỗi thì giữ kết nối đang mở

- **Decision**: Không đọc được quyền thì ghi nhật ký và để tới lượt sau. Kết nối mới thì từ chối với `AUTHORIZATION_UNAVAILABLE`.
- **Rationale**: Tin chỉ được phát sau khi đã ghi vào database, nên lúc database ngừng thì không có tin mới để lộ. Ngắt hết sẽ làm mọi client
  cùng nối lại đúng lúc database vừa hồi phục. Token hết hạn vẫn bị ngắt vì không cần database.
- **Giới hạn**: nếu một truy vấn treo vì mất đường tới database, các lượt sau của replica đó chờ tới khi hệ điều hành báo lỗi kết nối.

## R5. Web phân biệt ba kiểu mất kết nối

- **Phát hiện**: `socket.io-client` 4.8 tự nối lại khi mất mạng, nhưng không tự nối lại khi máy chủ chủ động ngắt hoặc từ chối.
- **Decision**: Máy chủ ngắt thì web thử nối lại sau 1 giây. Bị từ chối vì máy chủ tạm lỗi thì thử lại sau 5 giây. Bị từ chối vì lý do khác thì
  hiện thông báo đồng bộ đang có cùng nút thử lại. Nút này gọi HTTP trước: phiên hết hạn thì đi theo luồng đăng nhập lại đang có, còn quyền thì nối lại.
- **Rationale**: Không tự gọi HTTP ở nền khi phiên hết hạn, vì lỗi 401 sẽ đăng xuất khách khi họ đang điền đơn ở trang khác.

## R6. Thông báo mất đồng bộ nằm cạnh ô nhập tin

- **Phát hiện khi thử trên trình duyệt**: thông báo cũ nằm ở đầu danh sách tin, còn danh sách luôn cuộn xuống cuối, nên khách không thấy.
- **Decision**: chuyển xuống dưới ô nhập tin, cùng chỗ với thông báo không tải được hội thoại.

## R7. Kết quả kiểm chứng

- **Hai API thật ngày 2026-12-24**: dùng chung PostgreSQL 17 và Redis 7.4. Tin gửi qua HTTP ở API 1 và qua Socket.IO ở API 2 đều tới đúng một lần ở
  cả hai bên. Khóa tài khoản: cả hai kết nối bị ngắt sau 30,0 giây, nối lại bị từ chối.
- **Trình duyệt thật**: đổi quyền thì khung chat tự nối lại và nhận tin tiếp, bản nháp còn nguyên. Khóa tài khoản thì hiện thông báo; mở khóa và bấm
  thử lại thì chat chạy tiếp.
- **Phiên hết hạn thật sau 15 phút**: máy chủ ngắt với lý do `session_expired`. Khách vẫn ở yên trên trang đang xem. Khi mở khung chat và bấm thử lại
  thì mới vào luồng đăng nhập lại.
- **Cố tình làm sai 22 kiểu** (14 ở máy chủ, 8 ở web): test đều đỏ.
- **Phát hiện, chưa sửa**: khi API nhận lệnh dừng, `main.ts` đợi HTTP server đóng xong mới đóng Socket.IO, nhưng HTTP server lại đợi các kết nối
  Socket.IO. Còn một khung chat đang mở thì API không tự thoát, tới khi nền tảng buộc dừng. Hành vi này có từ trước thay đổi này.
