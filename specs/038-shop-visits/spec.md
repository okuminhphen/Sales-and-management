# Lượt khách và tỷ lệ bỏ đặt hàng

Theo [PRD §4](../../docs/platform/prd.md), chủ shop và quản lý xem lượt vào, xem sản phẩm, mở đặt hàng và số đơn online theo thời gian. Đếm theo tab nên một người có thể tạo nhiều lượt. Bot và quản trị viên xem trang công khai cũng tính. Không thể nối một lượt với một đơn hoặc xác định số khách duy nhất.

## Hợp đồng cho web

### Gửi một bước

`POST /api/v1/shops/{slug}/visits` hoặc `POST /api/v1/visits` cho HappyShop. Không đăng nhập, không query, `Content-Type: application/json`. Thân chỉ có trường sau.

```json
{"step":"product"}
```

- `visit` khi vào shop công khai đang mở, kể cả vào thẳng trang con. `product` khi xem thành công một sản phẩm. `checkout` khi mở trang đặt hàng. Không gửi từ Studio, xem thử, quản trị, trang lỗi hoặc shop đóng.
- Mỗi tab đánh dấu từng bước **trước khi gửi**, tối đa một lần mỗi shop mỗi ngày `Asia/Ho_Chi_Minh`, kể cả xem nhiều sản phẩm. Dùng `sessionStorage` theo shop, ngày và bước, không tạo mã tab, không thêm cookie hay hỏi đồng ý. Nếu không lưu được dấu, bỏ qua. Không gửi ID sản phẩm, thời điểm, token hay thông tin khách. Dùng `fetch` với `credentials: "omit"`, `referrerPolicy: "no-referrer"`, tránh interceptor gắn phiên.
- Gửi riêng, không chờ để vẽ trang hay đặt đơn, không tự thử lại. API không khử trùng. Thành công **204** không thân. Bỏ qua lỗi mạng và mọi lỗi HTTP. **400** sai dữ liệu, **404** shop không phục vụ, **413** quá lớn, **429** quá 600 yêu cầu/shop/60 giây, **503** tạm không ghi được. Redis hỏng thì bỏ qua giới hạn.
- Khi triển khai, tắt log truy cập chứa thông tin người xem cho hai đường ghi ở `apps/web/nginx.conf` và proxy phía trước, kể cả preflight và lỗi. API không ghi log truy cập cho đường này. Kiểm tra riêng cấu hình proxy trước khi bật gửi.

### Đọc báo cáo

`GET /api/v1/stores/{storeId}/reports/visits?from=2027-01-01&to=2027-01-03&by=day`. HappyShop dùng `/api/v1/reports/visits` cùng query. Gửi Bearer quản trị như báo cáo doanh số. Tính từ đầu `from` tới **trước** đầu `to`, ngày Việt Nam. `by=day` mặc định, tối đa 366 ngày. `by=month` tối đa 36 tháng, hai mốc là ngày đầu tháng. Không gửi `branchId`.

**200** trả tổng kỳ và các kỳ nhỏ tăng dần. **400** khoảng hoặc tham số sai, **401** thiếu phiên hoặc không có quyền vào shop, **403** thiếu quyền đọc báo cáo, **503** dịch vụ lỗi.

```json
{
  "data": {
    "from": "2027-01-01", "to": "2027-01-03", "by": "day",
    "firstRecordedOn": "2027-01-02", "orderScope": "shop",
    "visits": 12, "productViews": 8, "checkouts": 4,
    "onlineOrders": 3, "trackedOrders": 1, "abandonmentPercent": 75,
    "periods": [
      {"start":"2027-01-01","visits":null,"productViews":null,"checkouts":null,"onlineOrders":2,"trackedOrders":0,"abandonmentPercent":null},
      {"start":"2027-01-02","visits":12,"productViews":8,"checkouts":4,"onlineOrders":1,"trackedOrders":1,"abandonmentPercent":75}
    ]
  }
}
```

- Hiện “Bắt đầu ghi từ…” theo `firstRecordedOn` của cả shop, kể cả khi ngoài khoảng lọc. Nếu `null`, hiện “Chưa có dữ liệu lượt khách”. Trước mốc đó, lượt là `null`, hiển thị “—”. Sau mốc, ngày không có lượt trả 0. Tháng đầu có thể thiếu đầu tháng.
- `onlineOrders` đếm đơn online tạo trong kỳ theo `orders.created_at`, mọi trạng thái kể cả đã hủy. `trackedOrders` chỉ tính từ ngày đầu có lượt. Ngày đầu ghi vẫn tính cả đơn tạo trước lúc bật đếm trong cùng ngày, nên tỷ lệ bỏ đặt hàng hôm đó có thể thấp hơn thực tế.
- Với `orderScope: "shop"`, `abandonmentPercent` là `100 × max(0, checkouts − trackedOrders) / checkouts`, làm tròn một chữ số thập phân. Dùng tỷ lệ tổng API trả về. Hiện “—” nếu thiếu lượt mở hoặc bằng 0.
- Với `orderScope: "branches"`, lượt vẫn của cả shop, còn `onlineOrders` và `trackedOrders` chỉ tính các chi nhánh quản lý có quyền đọc. Hai phạm vi khác nhau nên `abandonmentPercent` luôn là `null` ở tổng và mọi kỳ. Ghi rõ phạm vi số đơn, hiện “—” cho tỷ lệ và không tự tính lại.

## Đợt thử

[Theo spec 037](../037-pilot-report/spec.md), lọc ngày tạo shop, loại HappyShop và danh sách loại trừ. `traffic` trong JSON tổng và mỗi giải pháp gồm `visits, checkouts, onlineOrders, abandonmentPercent`. Chỉ cộng đơn từ ngày bắt đầu ghi của từng shop tới lúc chạy. Tính tỷ lệ sau khi cộng.
