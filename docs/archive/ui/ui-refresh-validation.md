# Biên bản kiểm chứng UI Refresh

Ngày kiểm chứng: 2026-10-01  
Phạm vi: customer landing, customer commerce, admin shell/dashboard và admin operations.

## 1. Automated quality gates

| Gate | Kết quả |
|---|---|
| npm run test --workspace @sales/web | Đạt — 66 files, 173 tests |
| API branch/stock/transfer/order contract slice | Đạt — 8 files, 21 tests |
| npm run typecheck --workspace @sales/web | Đạt |
| npm run typecheck --workspace @sales/api | Đạt, gồm strict config |
| npm run build --workspace @sales/web | Đạt |
| npm run build --workspace @sales/api | Đạt |
| git diff --check | Đạt |

## 2. Contract and console

- Branch update payload không chứa code; optional contact rỗng thành null.
- Stock request update payload chỉ có toBranchId và item typed; form giữ nguyên
  khi API từ chối.
- Money/status/ID dùng V2 helper/type; order và transfer transition giữ permission.
- Chat realtime dùng typed conversation/message/socket và không handshake cho khách
  chưa đăng nhập.
- Browser smoke admin login nhập rồi xóa field; không xuất hiện warning value=null
  hay uncontrolled-to-controlled.
- Tab smoke mới ở 1440 px không có console warning/error.

## 3. Browser responsive and interaction evidence

scrollWidth bằng clientWidth ở mọi case dưới đây:

| Route family | 320 | 375 | 768 | 1024 | 1280 | 1440 |
|---|---:|---:|---:|---:|---:|---:|
| Storefront /about | Đạt | Đạt | Đạt | Đạt | Đạt | Đạt |
| Admin /admin/login | Đạt | Đạt | Đạt | Đạt | Đạt | Đạt |

Home, products error state, contact và admin login cũng đạt ở hai biên 320/1440 px.
Menu storefront 320 px mở bằng control có tên, đóng bằng Escape và trả focus.
Heading/landmark/link/image accessible names được xác nhận từ browser DOM snapshot.

Zoom 200% được kiểm chứng theo reflow tương đương viewport hẹp và CSS không có
fixed-width content container. Reduced motion được khóa trong global token rules
và foundation tests; browser harness hiện không cung cấp media-emulation control.

## 4. Build and splitting

- Admin tabs: 7.18–23.73 kB minified; AdminPage 24.34 kB.
- Customer pages được tách theo route; charts thành vendor chunk 173.01 kB.
- React vendor 524.77 kB còn vượt warning 500 kB. Đây là limitation đã ghi nhận,
  không che bằng tăng ngưỡng; route/tab code splitting mục tiêu đã đạt.

## 5. Limitations

- Không thêm E2E/axe/visual regression tooling vì ngoài plan đã duyệt.
- Browser smoke chạy khi API local không có fixture hoạt động, vì vậy trực tiếp
  xác nhận static/error states; success/mutation states do RTL và V2 contract tests
  chứng minh.
- Protected admin operation routes không được browser-login bằng credential giả;
  shell/table/dialog/mobile behavior được kiểm chứng bằng RTL và stylesheet contract.

