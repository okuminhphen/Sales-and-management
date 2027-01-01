# Mã giảm giá cho shop

Chủ shop quản lý mã của mình. Tài khoản cần quyền `voucher.manage.global` của shop hoặc nền tảng trong ngữ cảnh hiện tại. Nhân viên chi nhánh nhận 403. Khách tự nhập mã khi báo giá, không xem được danh sách. Mã mới bật ngay cho mọi kênh và chi nhánh. Giữ phạm vi cũ khi sửa. Không xóa hoặc đổi mã.

## Hợp đồng cho web

Dùng `axiosConfig` với Bearer dưới `/api/v1/stores/{storeId}` hoặc `/api/v1` cho HappyShop. Thành công trả `{data}`.

| Lệnh | Đầu vào | Kết quả trong data |
| --- | --- | --- |
| GET /vouchers | `page=1&limit=20&q=&state=` | `{vouchers: Voucher[], pagination: {page, limit, total, totalPages}}` |
| POST /vouchers | VoucherInput | 201 Voucher |
| PUT /vouchers/:id | VoucherInput bỏ code, thêm updatedAt | 200 Voucher |
| PUT /vouchers/:id/status | `{status, updatedAt}` | 200 Voucher |

Ví dụ một Voucher. Khi tạo, chỉ gửi các trường từ `code` đến `endsAt`.

```json
{
  "id":"41",
  "code":"BAN_10","description":null,"discountType":"percent","discountValue":"10.0000",
  "minOrderAmount":"0.0000","maxDiscountAmount":"50000.0000","usageLimit":100,"perCustomerLimit":1,
  "startsAt":"2027-01-01T00:00:00.000Z","endsAt":"2027-02-01T00:00:00.000Z",
  "usedCount":0,"status":"active","state":"running","updatedAt":"2027-01-01T01:00:00.000Z"
}
```

- Mã 3–50 ký tự ASCII gồm chữ, số, `_`, `-`. Lưu chữ hoa. Mô tả tối đa 500 ký tự hoặc null. `percent` từ 1 đến 100, `fixed` là số đồng dương và không có trần. Tiền và phần trăm là chuỗi số nguyên hoặc có phần thập phân toàn số 0, trả bốn chữ số lẻ. `minOrderAmount` từ 0, `maxDiscountAmount` là số dương hoặc null, luôn null với `fixed`. Giới hạn là số nguyên dương hoặc null.
- Web dùng `utils/vietnamDay.ts` cho giờ Việt Nam. Đọc ô ngày giờ theo UTC+7 dù máy ở múi giờ nào. Ví dụ `18:00 05/01/2027` gửi `2027-01-05T11:00:00.000Z`. Thời điểm kết thúc phải sau bắt đầu khi làm tròn đến giây. Gửi lại đúng `updatedAt` để sửa hoặc đổi `status` giữa `active` và `inactive`.
- Tìm chuỗi trong mã hoặc mô tả, xếp ID giảm dần. Mỗi trang tối đa 100 mã. Khi không có kết quả, `totalPages` bằng 0. Bỏ trống trạng thái để xem tất cả. Xét lần lượt `ended` (hết hạn hoặc expired), `paused` (inactive hoặc draft), `used_up` (hết lượt), `scheduled` (chưa bắt đầu), `running`. Lượt dùng gồm giữ chỗ và đã dùng. Mã cũ draft và expired trả status inactive.

## Lỗi

Khi Axios báo lỗi, ánh xạ `response.data.error.code` qua `apiMessage.ts`. Hàm `apiErrorMessage` hiện chỉ đọc `EM`. Dữ liệu sai trả 400, thiếu quyền 403, mã không thuộc shop 404. Các lỗi 409 cho web gồm

| Mã | Câu hiển thị |
| --- | --- |
| VOUCHER_CODE_EXISTS | Mã giảm giá này đã có trong shop. |
| VOUCHER_CHANGED | Mã giảm giá vừa thay đổi. Hãy tải lại trước khi sửa. |
| VOUCHER_LIMIT_BELOW_USED | Giới hạn thấp hơn số lượt đã dùng hoặc đang giữ chỗ. |

Đơn đã đặt giữ mức giảm cũ. Nếu mã thay đổi sau báo giá, yêu cầu báo giá lại khi nhận 409 `PRICE_CHANGED` hoặc `VOUCHER_NOT_ELIGIBLE`.
