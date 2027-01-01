# Gia hạn phiên theo hoạt động

**Feature Branch**: `feat/session-renewal`

**Created**: 2026-12-27

**Status**: Implemented

Theo [quyết định 4 của PRD](../../docs/product/prd.md) và [ADR-0008](../../docs/adr/0008-session-renewal.md).

## Tình huống nghiệm thu

1. Khách đang gộp giỏ hoặc nhập đơn. Hai yêu cầu nhận 401 cùng lúc. Web gia hạn một lần, gửi lại từng yêu cầu một lần với cùng dữ liệu và khóa chống trùng. Giỏ và form còn nguyên.
2. Chủ shop mở hai khu quản trị từ Studio. Cả hai dùng token mới sau gia hạn. Mất quyền ở một shop chỉ kết thúc phiên tại đó. Đăng xuất chủ động đóng mọi bản sao của cùng lần đăng nhập trong tab.
3. Nhân viên trở lại sau 2 giờ kể từ lần cấp gần nhất hoặc 12 giờ từ lúc nhập mật khẩu. API yêu cầu đăng nhập lại. Các JWT có thời hạn tối đa 15 phút.
4. Khi Redis hoặc PostgreSQL lỗi, API không cấp token. Web giữ dữ liệu và báo thử lại nếu token đã hết hạn. Chat không tự kéo dài phiên của tab bỏ quên. Việc hỏi số thông báo chưa đọc mỗi phút được gia hạn phiên khi tab đang hiện, nhưng quá 2 giờ không ai thao tác thì web tự kết thúc phiên ([spec 039](../039-order-notifications/spec.md)).
5. Đổi mật khẩu giữ phiên hiện tại và chặn gia hạn bằng token trước đó. Kết quả gia hạn đến muộn không thể khôi phục phiên đã đóng hay thay thế lần đăng nhập mới.

## Phạm vi

Khách, quản trị, Studio và Socket.IO. Không thêm cookie gia hạn, bảng phiên, migration hay biến cấu hình. Xem [kế hoạch](plan.md) và [công việc](tasks.md).
