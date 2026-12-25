# Contract: Quyền nhân viên

Dưới `/api/v1/stores/{storeId}`, hoặc `/api/v1` cho HappyShop. Mọi ID là chuỗi số nguyên dương.

## `GET /staff/{employeeId}/grants`

```json
{
  "EM": "Get staff grants successfully",
  "EC": 0,
  "DT": {
    "employeeId": "12",
    "branchId": "5",
    "accountId": "31",
    "grants": [{ "roleCode": "SALES_STAFF", "branchId": "5" }],
    "roles": [
      { "code": "SALES_STAFF", "name": "Nhân viên bán hàng", "description": "Xem và xử lý đơn, xem tồn kho của chi nhánh." }
    ]
  }
}
```

`accountId` là `null` khi chưa liên kết. `roles` là các vai trò cấp được, rỗng khi database chưa seed.

## `PUT /staff/{employeeId}/grants`

```json
{ "grants": [{ "roleCode": "SALES_STAFF", "branchId": "5" }] }
```

Thay toàn bộ quyền của nhân viên trong shop. `[]` là thu hồi hết. Tối đa một phần tử. Trả 200 cùng dạng với `GET`. Chạy lại không đổi gì.

## `PUT /employee/{employeeId}/account`

Nhận một trong hai dạng: `{ "email": "an@example.test" }` hoặc `{ "accountId": "31" }`. `{ "accountId": null }` gỡ liên kết. Đổi hoặc gỡ xóa quyền của tài
khoản cũ trong shop. Trả lời như trước.

## Lỗi

| Trường hợp | Kết quả |
| --- | --- |
| Thiếu trường, trường lạ, vai trò ngoài danh sách, hơn một vai trò | 400 |
| Không có quyền quản lý nhân sự của cả shop | 403 |
| Nhân viên không có trong shop này | 404 |
| Hồ sơ đã ngừng làm | 409 `employee_not_active` |
| Chưa liên kết tài khoản, hoặc tài khoản không hoạt động | 409 `account_not_linked`, 409 `account_not_active` |
| `branchId` không phải chi nhánh hiện tại của nhân viên, kể cả ID của shop khác | 409 `employee_branch_changed` |
| Vai trò chưa có quyền trong database | 409 `role_not_ready` |
| Không đọc hoặc ghi được | 503 |
