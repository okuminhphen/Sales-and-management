# Thuật ngữ

| Thuật ngữ | Nghĩa trong HappyShop |
| --- | --- |
| Account | Danh tính đăng nhập (email/username + mật khẩu). Có thể gắn customer và/hoặc employee |
| Customer | Hồ sơ khách hàng gắn với account |
| Employee | Hồ sơ nhân viên, thuộc một chi nhánh |
| Branch / chi nhánh | Cửa hàng vật lý; đơn vị của tồn kho và phạm vi quyền |
| Role grant | Gán một role cho account với scope `global` hoặc một chi nhánh |
| Access context | Quyền hiệu lực của request, đọc lại từ DB |
| Product | Sản phẩm (tên, mô tả, giá gốc, danh mục, ảnh) |
| Variant / biến thể | Tổ hợp sản phẩm + size, có SKU; đơn vị của tồn kho và giỏ hàng |
| Inventory balance | Số lượng on-hand/reserved của một variant tại một chi nhánh |
| Reservation / giữ hàng | Khóa số lượng cho một dòng đơn hoặc phiếu chuyển; trạng thái `active → consumed / released / expired` |
| Stock request | Yêu cầu nhập kho do chi nhánh gửi, quản trị duyệt |
| Transfer receipt / phiếu chuyển | Chuyển hàng giữa chi nhánh: `pending → approved → in_transit → completed` |
| Discrepancy / chênh lệch | Số lượng nhận thực tế khác số lượng xuất |
| Checkout key | Idempotency key do client tạo để gửi lại checkout không tạo đơn trùng |
| Fulfillment | Cách và trạng thái giao: `store_pickup`, `delivery`, `carry_out` |
| Payment attempt | Một lần tạo URL VNPay cho đơn; hết hạn sau 15 phút |
| IPN | Callback server-to-server VNPay báo kết quả; nguồn sự thật của trạng thái thanh toán |
| Return URL | Trang VNPay chuyển trình duyệt về; chỉ để hiển thị |
| Outbox | Bảng sự kiện ghi cùng transaction nghiệp vụ, worker phát sang RabbitMQ |
| RAG | Retrieval-Augmented Generation: tìm sản phẩm liên quan rồi đưa vào prompt Gemini |
| Envelope `EM/EC/DT` | Định dạng response cũ: message, error code (0 = OK), data |
