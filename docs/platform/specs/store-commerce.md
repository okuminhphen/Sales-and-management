# Spec · Từ giỏ hàng đến bàn giao tại điểm nhận

Cập nhật 2026-12-18 · Đề xuất P0 · PL-07…09, PL-13, PL-15 · Module `store-commerce` · [Đối chiếu V2](../../specs/cart-checkout.md)

## Mục tiêu và lựa chọn thử nghiệm

Khách đặt đúng biến thể tại một điểm nhận của một shop. Nhân viên xử lý được cả đơn thành công và đơn bỏ dở. Cả bốn giải pháp hỗ trợ VNPay riêng theo shop như trong [ma trận tính năng](online-retail.md). Đề xuất thêm tùy chọn trả tiền mặt khi đến lấy đơn online. Đây là thay đổi nghiệp vụ cần duyệt vì [xác nhận hiện tại](../../../apps/api/src/modules/commerce/persistence/order-lifecycle.repository.ts) yêu cầu đã thanh toán đủ. [ADR-0006](../../adr/0006-order-lifecycle.md) đã duyệt thay đổi này, [spec 027](../../../specs/027-quote-checkout/spec.md) đã làm báo giá và đặt hàng. POS tiếp tục đóng. Đơn VNPay cũ được đối soát đến hết vòng đời.

## Luật

- **BR-1** Giỏ khách lưu theo `storeId` và `variantId`. Gộp khi đăng nhập chỉ trong shop đang mở, gắn khóa với shop, khách và dòng local. Khi đổi tài khoản hoặc chưa rõ kết quả, đọc lại, không cộng hai lần. Không đưa mã khách hoặc giá từ trình duyệt vào quyết định thanh toán.
- **BR-2** Checkout nhận `checkoutKey, branchId, recipientName, recipientPhone, paymentMode, voucherCode, items[{variantId,quantity}]`. Kiểm shop đang bán, chi nhánh loại `branch` đang nhận khách, 1–100 dòng cùng shop và số lượng nguyên dương. Giá từ SKU, voucher cùng shop nếu được phép. Đổi giá so với lần báo giá trả 409 `PRICE_CHANGED` để khách duyệt lại, dựa trên `quoteToken` phía server ràng buộc shop, khách, giỏ, ưu đãi, điểm nhận và thời hạn. Báo giá chưa giữ hàng.
- **BR-3** Một transaction tạo đơn, snapshot lựa chọn và giá, giữ voucher và hàng, xóa đúng dòng giỏ, ghi lịch sử và outbox. Tính tiền chính xác theo quy tắc V2. Thiếu một dòng phải hoàn tác cả đơn. Retry cùng khóa, actor và nội dung trả lại đơn, kể cả khi token báo giá vừa hết hạn. Khác nội dung trả 409.
- **BR-4** Đơn mới `cash_pickup` chưa trả cho phép xác nhận khi giữ hàng còn hạn. Đề xuất chờ xác nhận 2 giờ, sau xác nhận đặt `pickup_due_at` bằng thời điểm xác nhận + 48 giờ. Thông báo thời hạn cho khách. Hết hạn khi chưa xác nhận thì tự hủy. Quá hạn nhận đưa vào danh sách nhân viên gọi lại hoặc hủy có lý do. Giữ voucher `reserved` tới khi bàn giao. Đơn 0đ không tạo payment, vẫn bắt buộc bàn giao.
- **BR-5** `vnpay` áp dụng cho mọi shop đã có cấu hình riêng được xác minh, giữ 15 phút trước thanh toán. IPN xác thực thành công ghi nhận tiền đúng một lần. Chặn xác nhận khi thiếu tiền, có khoản chưa rõ hoặc đang hoàn. Khi xác nhận giữ cách redeem voucher cũ. Worker không tự nhả hàng của giao dịch chưa rõ. Quá ngưỡng chờ đưa vào hàng đối soát. Không dùng tiền đã trả làm bằng chứng giao hàng.
- **BR-6** Hủy trước khi giao với đơn chưa trả phải nhả mọi hold và voucher reserved ngay trong cùng transaction. Đơn đã thu mà không thể giao chuyển `fulfillment_status=exception`, khóa bàn giao, owner tạo refund chờ xử lý, đối soát mã giao dịch hoàn thủ công. Chỉ hủy khi tổng tiền ròng bằng 0, nhả hàng, chuyển voucher về released kèm audit. IPN đến muộn của đơn đã hủy đưa vào đối soát hoàn, không hồi sinh đơn.
- **BR-7** Giao hàng khóa đơn, voucher, thanh toán và tồn theo thứ tự thống nhất. Với tiền mặt, nhân viên có quyền phải xác nhận đã nhận đủ số tiền hiển thị. Server ghi một payment `cash` completed cho tổng dương với người thu và thời điểm. Trong cùng giao dịch, consume từng hold, ghi movement, redeem voucher còn giữ, cập nhật đơn, lịch sử và outbox. Không gọi provider trong transaction. Lỗi ghi sổ sau khi đã nhận tiền mặt phải báo đối soát, đọc lại đơn trước khi retry, không thu lần hai.

| Lệnh | Điều kiện | Kết quả `status / fulfillment_status` |
| --- | --- | --- |
| Đặt | Quote hợp lệ và đủ tồn | pending / unfulfilled |
| Xác nhận | Theo BR-4 hoặc BR-5 | confirmed / preparing |
| Sẵn sàng | Đúng chi nhánh, đơn đã xác nhận | confirmed / ready_for_pickup |
| Bàn giao | Sẵn sàng, đã thu đủ hoặc tổng 0 | completed / fulfilled, đặt fulfilled_at |
| Hủy | Chưa bàn giao, không có khoản chưa rõ, tiền ròng 0 | cancelled / cancelled |
| Hết hạn chưa xác nhận | Không trả, không có khoản đang chờ | cancelled / cancelled, giải phóng hạn mức |

Đơn cũ `confirmed / unfulfilled` được chuyển sang chuẩn bị sau khi kiểm hold và thanh toán. Báo cáo bán hàng pilot là tổng `total_amount` của đơn completed theo `fulfilled_at` trong khoảng [từ, đến), theo shop và chi nhánh có quyền. Hiển thị tiền hoàn theo ngày hoàn ở cột riêng. Không gọi số này là lợi nhuận.

## Thông báo đơn hàng

Theo [spec 039](../../../specs/039-order-notifications/spec.md), shop nhận `order_new` lúc đặt đơn tiền mặt hoặc 0 đồng, hoặc lần đầu đơn VNPay đang chờ được trả đủ. Tiền đến sau khi hủy đi theo BR-6. Khách nhận `order_updated` khi shop xác nhận, báo sẵn sàng nhận, hủy, bàn giao xong hoặc khi đơn tự hủy do hết hạn giữ hàng. Thông báo sẵn sàng ghi hạn nhận theo giờ Việt Nam nếu có. Gửi lại `ready` không báo trùng. `exception` không gửi thông báo. API ghi vào hộp thông báo trong cùng giao dịch, kể cả khi đối soát hoặc worker hết hạn xử lý đơn.

## API và nghiệm thu

Dưới `/api/v1/shops/:slug` dùng `GET /cart`, `PUT /cart/items/:variantId` đặt số lượng đích, `POST /checkout/quotes`, `POST /orders` (thêm `quoteToken`), `GET /me/orders` và `GET /me/orders/:id`. Dưới `/api/v1/stores/:storeId` dùng `GET /orders`, `POST /orders/:id/{confirm|ready|handover|cancel}`, `POST /payments/:id/refunds`, `POST /refunds/:id/complete`, `GET /reports/sales`. Đơn cần xử lý hiện trạng thái thanh toán, hạn nhận và lệnh hợp lệ. Lỗi hết hàng gợi ý chọn chi nhánh khác, lỗi voucher cho phép bỏ mã.

- **O1** Hai tab cùng khách tại A và B không trộn giỏ hoặc lịch sử. Đưa variant B vào checkout A bị từ chối, không lộ giá B.
- **O2** Còn một máy, hai khách cùng đặt thì một người thành công. Replay khi mất phản hồi nhận đúng đơn cũ. Giá đổi giữa xem và đặt phải báo lại.
- **O3** Bàn giao hai lần chỉ có một lần thu, một lần trừ kho mỗi dòng và một đơn trong báo cáo. Mô phỏng lỗi giữa giao dịch không được có dữ liệu nửa chừng.
- **O4** Hết hạn chưa trả nhả voucher và kho. IPN lặp, IPN đến muộn, hoàn trùng, xác nhận và hết hạn đồng thời không tạo khoản thừa, không giao khi tiền chưa rõ.
- **O5** Shop A và B cùng thanh toán được bằng cấu hình riêng. Shop chưa cấu hình không được lấy thông tin của shop cũ. Điểm kho tổng không được nhận khách. Đơn 0đ có thể hoàn tất và trừ kho đúng một lần.
- **O6** Giày cỡ 39, áo M, điện thoại 256 GB và cà phê 250 g cùng shop tạo một đơn với bốn snapshot riêng. Nếu không có điểm nhận chung, đề nghị khách thay lựa chọn hoặc tách lượt đặt, không tự chia đơn.
