# Spec: Tồn kho và điều chuyển

Cập nhật: 2026-12-22 · Trạng thái: Đã triển khai · PRD: A-08…A-10
Code: `modules/inventory-transfer`, worker `workers/` (reservation expiry), web `InventoryPage`, `StockRequest*Page`, `TransferReceiptPage`

## 1. Mục tiêu

Mỗi chi nhánh biết chính xác hàng còn bán được; hàng thiếu được bổ sung qua quy trình có duyệt
và có dấu vết.

## 2. Mô hình

- `inventories`: số lượng theo (chi nhánh, biến thể). Mọi thay đổi ghi `inventory_movements`.
- `inventory_reservations`: giữ hàng cho dòng đơn hoặc dòng phiếu chuyển;
  `active → consumed | released | expired`.
- `stock_requests`: `pending → approved | rejected | cancelled → fulfilled`.
- `transfer_receipts`: `pending → approved → in_transit → completed`, hoặc `rejected/cancelled`.

## 3. Luật nghiệp vụ

- **BR-1** Đọc tồn kho chi nhánh cần `inventory.read.branch`; điều chỉnh tay cần
  `inventory.manage.branch`, bắt buộc lý do và idempotency key; tự retry khi deadlock.
- **BR-2** Chi nhánh tạo/sửa/xóa yêu cầu nhập khi còn `pending` (`stock_request.manage.branch`).
- **BR-3** Quản trị duyệt yêu cầu → tạo **phiếu chuyển `pending`** (chưa động vào kho); từ chối
  ghi lý do.
- **BR-4** Phiếu chuyển: duyệt → giữ hàng ở kho nguồn; **dispatch** → trừ kho nguồn, `in_transit`;
  **complete** → cộng kho đích; nếu nhận lệch thì **record-discrepancy** rồi
  **approve-discrepancy**. Hủy/từ chối nhả hàng đã giữ.
- **BR-5** Mọi hành động phiếu chuyển kiểm tra quyền `transfer.manage.branch` trên đúng chi nhánh
  nguồn hoặc đích theo bước.
- **BR-6** Worker expiry chạy riêng (`V2_INVENTORY_RESERVATION_EXPIRY_ENABLED=true`), nhả
  reservation đơn hàng quá hạn.
- **BR-7** Khóa hàng theo thứ tự cố định (inventory id tăng dần) để tránh deadlock.
- **BR-8** Nhập lại hàng trả chỉ áp dụng cho phiếu trả đã kiểm của shop, cộng tồn tại điểm nhận. Khóa thao tác tính
  trong từng shop. Repository đã có nhưng chưa có route gọi tới.
- **BR-9** Tồn kho, yêu cầu nhập hàng và phiếu chuyển nêu mọi lựa chọn của SKU, rỗng với hàng một phiên bản
  ([hợp đồng](../../specs/020-remove-sizes/contracts/stock-api.md)).

## 4. API

`GET /inventory/:branchId`, `GET /product/:productId/availability`,
`POST /stock-requests`, `PUT|DELETE /stock-requests/:id`, `GET /stock-requests/my/:branchId`,
`GET /admin/stock-requests/pending`, `POST /admin/stock-requests/:id/approve|reject`,
`GET /transfer-receipts`, `GET /transfer-receipts/:id`,
`POST /transfer-receipts/:id/approve|reject|dispatch|complete|cancel|record-discrepancy|approve-discrepancy`.

## 5. Tiêu chí chấp nhận

- Given kho nguồn còn 3, when duyệt phiếu chuyển 5, then bị từ chối, không đổi tồn kho.
- Given phiếu `in_transit`, when kho đích nhận 4/5 và ghi chênh lệch, then kho đích +4 và
  phiếu chờ duyệt chênh lệch.
- Given cùng idempotency key điều chỉnh tồn kho gửi 2 lần, then chỉ áp dụng một lần.
