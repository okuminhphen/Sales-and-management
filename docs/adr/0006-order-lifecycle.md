# ADR-0006 — Vòng đời đơn nhận tại cửa hàng

## Trạng thái

Accepted — 2026-12-25. Chốt phần còn mở của [T01](../platform/todo.md), theo đề xuất trong [spec đặt hàng](../platform/specs/store-commerce.md). Chủ dự án giao quyền chọn phương án ngày 2026-12-25.

## Bối cảnh

Trước đây đơn chỉ được xác nhận khi đã trả đủ qua VNPay, và không có bước bàn giao. Shop mới chưa có tài khoản VNPay nên không bán được gì.
Mọi quyết định dưới đây phải giữ hai điều: hàng không bán hai lần, và tiền trong sổ khớp với tiền thật.

## Quyết định

1. **Mỗi đơn chốt một cách trả tiền lúc đặt**: `cash_pickup` (trả tiền mặt khi đến lấy), `vnpay` hoặc `none` (tổng 0đ). Không đổi cách trả sau khi đặt. Muốn đổi thì hủy rồi đặt lại.
2. **Trạng thái đi một chiều**: đặt → xác nhận (đang chuẩn bị) → sẵn sàng → bàn giao. Hủy được ở mọi bước trước bàn giao nếu không còn giữ tiền của khách.
3. **Ba thời hạn**: đơn VNPay giữ hàng 15 phút. Đơn tiền mặt và đơn 0đ chờ shop xác nhận 2 giờ, quá hạn thì tự hủy. Xác nhận xong khách có 48 giờ để đến lấy, quá hạn thì **không tự hủy** mà vào danh sách cần gọi lại.
4. **Tiền mặt chỉ ghi khi bàn giao**, cùng một giao dịch với trừ kho và dùng voucher. Người thu và thời điểm được lưu lại.
5. **Đơn đã trả mà không giao được** chuyển sang "có sự cố". Chủ shop tạo khoản hoàn, tự chuyển tiền rồi nhập mã giao dịch. Chỉ hủy được khi đã hoàn hết.
6. **Đơn cũ chưa ghi cách trả tiền** vẫn theo luật cũ: phải trả đủ mới xác nhận được. Hệ thống không đoán.
7. **Doanh số** là tổng đơn đã bàn giao, tính theo thời điểm bàn giao. Tiền hoàn ở cột riêng.
8. **Quyền**: người bán hàng và quản lý chi nhánh xác nhận, bàn giao, thu tiền mặt và hủy đơn chưa trả ở chi nhánh mình. Chỉ chủ shop hoàn tiền.

## Phương án đã cân nhắc

| Phương án | Lợi ích | Lý do chưa chọn |
| --- | --- | --- |
| Chỉ bán qua VNPay | Không có đơn bỏ | Shop phải có hợp đồng VNPay mới bán được đơn đầu tiên |
| Tự hủy khi khách không đến lấy sau 48 giờ | Không cần người theo dõi | Hàng có thể đã để riêng, khách có thể đang trên đường. Cần một cuộc gọi |
| Thu tiền mặt lúc xác nhận | Đơn giản hơn | Khách chưa có mặt. Tiền trong sổ có trước tiền thật |
| Hoàn tiền tự động qua API VNPay | Nhanh | Cần quyền riêng từ VNPay và thử với tài khoản thật. Làm sau |

## Hệ quả

- Shop mới bán được ngay khi có hàng và điểm nhận.
- Cần một worker chạy đều để hủy đơn quá hạn. Worker dừng thì hàng bị giữ lâu hơn, không bán sai.
- Chủ shop phải tự đối chiếu tiền hoàn. Hệ thống chỉ ghi lại và chặn hoàn quá số đã thu.
