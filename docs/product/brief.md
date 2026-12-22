# Product Brief: HappyShop

Cập nhật: 2026-12-17 · Trạng thái: bản nháp dựng lại từ hệ thống hiện có, cần PO xác nhận
các con số mục tiêu.

## Một câu

HappyShop là nền tảng bán lẻ thời trang đa chi nhánh: khách hàng mua online và được trợ lý
AI tư vấn sản phẩm; nhân viên quản lý danh mục, tồn kho theo chi nhánh, đơn hàng và điều
chuyển hàng giữa các cửa hàng trên cùng một hệ thống.

## Vấn đề

| Ai | Đau ở đâu |
| --- | --- |
| Khách mua thời trang online | Khó chọn đúng sản phẩm/size; không biết cửa hàng nào còn hàng; thanh toán trực tuyến phải tin cậy |
| Chủ chuỗi/quản trị | Tồn kho rời rạc giữa chi nhánh; không có luồng duyệt nhập/chuyển kho; khó kiểm soát quyền nhân viên theo chi nhánh |
| Nhân viên chi nhánh | Xử lý đơn, kho và yêu cầu nhập hàng bằng nhiều công cụ thủ công |

## Người dùng mục tiêu

1. **Khách hàng**: duyệt, tìm, lưu yêu thích, mua online, thanh toán VNPay/COD, theo dõi đơn, đánh giá, chat với bot.
2. **Quản trị hệ thống (SUPER_ADMIN)**: danh mục, voucher, chi nhánh, vai trò, nhân viên, toàn bộ đơn.
3. **Quản lý chi nhánh**: nhân viên, tồn kho, đơn và điều chuyển trong chi nhánh của mình.
4. **Nhân viên bán hàng / kho / CSKH**: thao tác trong phạm vi quyền được cấp.

## Giá trị khác biệt

- **Tồn kho đúng theo chi nhánh**: giữ hàng (reservation) khi checkout, tự nhả khi hết hạn,
  điều chuyển giữa chi nhánh có duyệt và ghi nhận chênh lệch.
- **Trợ lý AI có căn cứ**: chatbot RAG chỉ trả lời dựa trên catalog thật (Qdrant + PostgreSQL),
  kèm gợi ý sản phẩm tương tự và cá nhân hóa theo hành vi.
- **Phân quyền theo phạm vi**: cùng một vai trò có thể là toàn hệ thống hoặc chỉ một chi nhánh.
- **An toàn thanh toán**: VNPay có kiểm chữ ký, đối soát số tiền, IPN idempotent.

## Mục tiêu và chỉ số thành công (đề xuất, cần PO chốt)

| Mục tiêu | Chỉ số | Mục tiêu ban đầu |
| --- | --- | --- |
| Khách hoàn tất mua hàng | Tỷ lệ chuyển đổi giỏ → đơn | ≥ 30% |
| Thanh toán tin cậy | Tỷ lệ IPN VNPay xử lý thành công | ≥ 99.5% |
| Tồn kho chính xác | Số đơn bị hủy vì hết hàng sau khi đã đặt | ≈ 0 |
| Bot hữu ích | Tỷ lệ phiên chat có click sản phẩm gợi ý | ≥ 15% |
| Vận hành chi nhánh | Thời gian duyệt yêu cầu nhập kho (trung vị) | < 1 ngày làm việc |

## Ngoài phạm vi (hiện tại)

Bán tại quầy (POS, đã gỡ), đăng nhập Google/Facebook (tạm đóng), app native, đa tiền tệ,
marketplace nhiều người bán, nhân viên tiếp nhận chat từ bot (chờ policy phân quyền).

## Ràng buộc

- Ba thành phần deploy độc lập: Web React, API Express, AI FastAPI; PostgreSQL là nguồn dữ liệu chuẩn.
- Tiền tệ VND, số tiền nguyên đồng; cổng thanh toán VNPay.
- Dữ liệu cá nhân không được log; production bắt buộc OTP email và reCAPTCHA.

## Tài liệu liên quan

[PRD](prd.md) · [Vai trò](roles-and-permissions.md) · [Kiến trúc](../architecture/overview.md)
