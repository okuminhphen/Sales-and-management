# Kế hoạch

1. Viết test đỏ trên PostgreSQL 17. Dùng giao dịch hoàn tác cho từng ca và kết nối riêng để thử tranh chấp.
2. Dùng chung một lệnh `INSERT ... SELECT` trong giao dịch đặt đơn, xác nhận tiền và [đổi trạng thái](../028-pickup-handover/spec.md). Lấy người nhận từ dữ liệu hiện hành của shop. Với `ready`, đọc `pickup_due_at` sau khi cập nhật đơn và định dạng `HH24:MI DD/MM/YYYY` theo `Asia/Ho_Chi_Minh` ngay trong SQL.
3. Khi đọc, nối đơn bằng cả shop và ID trong JSON. Chỉ đưa ID và mã đơn vào [hợp đồng cho web](spec.md#hợp-đồng-cho-web).

## Constitution Check

Giữ khóa và thứ tự ghi hiện có. Tính tiền bằng số thập phân trong PostgreSQL. Lỗi ghi làm giao dịch thất bại. Không gửi dữ liệu ra ngoài.

Quyền được xét tại thời điểm ghi. [Quản lý nhân viên](../../apps/api/src/modules/identity-access/persistence/employee-assignment-v2.repository.ts) xóa dòng `account_roles` khi thu hồi. Revision 20 không lưu hạn của vai trò. Quyền có thời hạn phải được gỡ khỏi bảng khi hết hạn.

## Complexity Tracking

Checkout chỉ ghi khi tạo đơn mới. IPN và đối soát cùng khóa đơn trước khi cập nhật tiền. Chỉ lần chuyển từ chưa đủ sang đủ tiền mới báo. Lệnh đã thực hiện không đổi lại trạng thái. Không cần chỉ mục chống trùng, bảng hay hàng đợi mới.
