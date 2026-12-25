# Spec: Đơn hàng và giao nhận

Cập nhật: 2026-12-26 · Trạng thái: Một phần · PRD: C-11, C-14, C-15, C-22, A-06, A-07
Code: `modules/commerce` (order-query, order-lifecycle, order-expiry, delivery-shipment), `modules/address`

## 1. Trạng thái

| Trường | Giá trị |
| --- | --- |
| `status` | `pending → confirmed → completed`, hoặc `cancelled` |
| `fulfillment_status` | `unfulfilled → preparing → ready_for_pickup / shipping → fulfilled`, `exception`, `cancelled` |
| `fulfillment_type` | `store_pickup` (đang mở), `delivery` (chưa mở checkout), `carry_out` (lịch sử POS) |
| Shipment | `pending → booked → shipping → delivered`, `failed`, `returning → returned`, `cancelled` |
| Return | `requested → approved → received → inspected → completed`, `rejected`, `cancelled` (chưa có API) |

Mọi chuyển trạng thái ghi `order_status_history` (from/to + actor).

## 2. Luật nghiệp vụ

- **BR-1** Khách xem đơn của mình (`order.read.own`); nhân viên xem theo chi nhánh
  (`order.read.branch`) hoặc toàn shop (`order.read.global`). Phân trang tối đa 100.
- **BR-1a** Khu quản trị mở ra bằng danh sách **Cần xử lý**. Máy chủ cho mỗi đơn đúng một lý do, xét theo thứ tự gấp nhất:

  | Lý do | Khi nào |
  | --- | --- |
  | `refund` Chờ hoàn tiền | Có khoản hoàn chưa chuyển, hoặc tiền VNPay tới sau khi đơn đã hủy |
  | `exception` Có sự cố | Nhân viên đã báo sự cố |
  | `payment` Tiền chưa rõ | VNPay chưa trả lời dứt khoát về khoản tiền |
  | `overdue` Quá hạn lấy | Đã xác nhận nhưng quá 48 giờ khách chưa lấy |
  | `confirm` Chờ xác nhận | Đơn mới, khách đã trả hoặc sẽ trả khi nhận |
  | `prepare` Cần chuẩn bị | Đã xác nhận, chưa báo sẵn sàng |

  Đơn VNPay khách chưa trả không nằm trong danh sách, vì shop chưa có gì để làm.
- **BR-1b** Mã đơn gồm 8 ký tự ngẫu nhiên, bỏ các ký tự dễ đọc nhầm. Mã không cho biết shop có bao nhiêu đơn.
- **BR-2** Đơn nhận tại cửa hàng đi qua năm lệnh của nhân viên, cần `order.manage.branch` đúng chi nhánh hoặc `order.manage.global`:

  | Lệnh | Từ | Đến | Điều kiện |
  | --- | --- | --- | --- |
  | `confirm` | `pending/unfulfilled`, `pending/exception` | `confirmed/preparing` | Hàng còn được giữ. Đơn VNPay hoặc đơn cũ đã trả đủ thì được xác nhận muộn |
  | `ready` | `confirmed/preparing`, `confirmed/exception`, đơn cũ `confirmed/unfulfilled` | `confirmed/ready_for_pickup` | Hàng còn được giữ và đã xác nhận |
  | `handover` | `confirmed/ready_for_pickup` | `completed/fulfilled` | Tiền mặt nhận đúng bằng tổng đơn. Đơn khác phải gửi `null` |
  | `exception` | mọi bước trước bàn giao | giữ `status`, đổi thành `exception` | Có lý do, shop đang giữ tiền của khách |
  | `cancel` | mọi bước trước bàn giao | `cancelled/cancelled` | Có lý do, shop không giữ tiền của khách |

  Ba lệnh đầu cần tiền rõ ràng: không có giao dịch hoặc khoản hoàn đang chờ, và đã trả đủ nếu không phải đơn tiền mặt.
  Lệnh đã làm rồi thì gửi lại vẫn trả 200 và không đổi gì.
- **BR-2a** Đơn đã trả mà không giao được thì báo sự cố, rồi chủ shop hoàn tiền ([BR-14](payment-vnpay.md)). Hoàn xong thì đơn tự hủy.
  Đơn có sự cố không bàn giao được. Xử lý xong thì xác nhận hoặc báo sẵn sàng tiếp từ chỗ cũ.
- **BR-3** Bàn giao ghi khoản thu tiền mặt kèm người thu, trừ kho từng dòng, voucher `redeemed` và lịch sử trong một transaction.
  Một đơn không thể có hai khoản thu tiền mặt. Voucher của đơn VNPay được dùng từ lúc xác nhận.
  Xác nhận xong khách có 48 giờ để đến lấy. Quá hạn thì đơn giữ nguyên để nhân viên gọi khách.
- **BR-3a** Đơn chưa xác nhận, chưa trả tiền mà hết hạn giữ hàng thì worker `inventory-reservation:expire` hủy cả đơn, trả hàng và voucher.
  Đơn có tiền hoặc giao dịch chưa rõ thì không tự hủy. Khách **chưa** tự hủy được.
- **BR-4** Giao hàng: service tạo shipment GHN cho đơn `delivery` `pending` (COD hợp lệ) đã có
  nhưng chưa có route/checkout gọi tới. Chỉ tạo được cho đơn của shop. Mã yêu cầu gửi hãng duy nhất trên mọi shop.
- **BR-5** Địa chỉ: `GET /address/provinces|districts|wards` proxy master-data GHN, cache 12 giờ,
  timeout `GHN_TIMEOUT_MS`, rate limit 60 lần/phút/IP. Lỗi provider trả 502.
- **BR-6** Đọc, xác nhận và hủy chỉ áp dụng cho đơn của shop trong access context. Đơn của shop khác trả như không
  tồn tại, kể cả với quyền `*.global`.
- **BR-7** Bán tại quầy (POS) đã gỡ. `POST /order/in-store` trả 404. Đơn `carry_out` cũ vẫn đọc được.

## 3. API

`GET /orders` (lọc theo lý do, trạng thái, chi nhánh, từ khóa, [hợp đồng](../../specs/031-orders-reports/plan.md)), `GET /order/read/:userId`, `/order/:orderId`,
`POST /orders/:orderId/{confirm,ready,handover,exception,cancel}`, `GET /address/*`. [Hợp đồng](../../specs/028-pickup-handover/plan.md#hợp-đồng).

## 4. Tiêu chí chấp nhận

- Given nhân viên chi nhánh A, when xác nhận đơn của chi nhánh B, then 403.
- Given chủ shop A, when mở hoặc hủy đơn của shop B, then nhận kết quả như đơn không tồn tại và đơn B không đổi.
- Given đơn đã thanh toán VNPay, when nhân viên hủy, then 409 (`PAYMENT_UNRESOLVED`).
- Given hai nhân viên cùng bấm bàn giao, then đơn có một khoản thu và kho trừ một lần.
- Given GHN timeout, when gọi `/address/provinces`, then 502 và log `application.dependency_failed`.

## 5. Việc còn lại

1. Mở checkout `delivery`: chọn địa chỉ → phí GHN → COD/VNPay → tạo shipment sau xác nhận.
2. Cho khách hủy đơn `pending` chưa thanh toán.
3. API trả hàng sau khi đã giao, theo schema `returns` và quyền `return.manage.branch`.
