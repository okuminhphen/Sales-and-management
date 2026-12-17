# Hoàn thiện tìm kiếm, lọc, sắp xếp và phân trang sản phẩm

Phạm vi được người dùng duyệt ngày 21/10/2026, tiếp tục ngày 22/10/2026: xử lý DISC01–DISC06 và sửa các lỗi tái hiện thêm trong cùng module. Không thay REST API, schema, dependency hoặc nghiệp vụ mua hàng.

## Kết quả theo case

| Case | Kết quả | Bằng chứng |
| --- | --- | --- |
| DISC01 | Bộ lọc đọc đủ mọi trang danh mục, xác thực ID chuỗi chính xác và tên; giữ nguyên contract `fetchCategory` cho các nơi khác | `catalogDiscoveryService.test.ts`, `productsDiscoveryFlow.test.tsx`; browser chọn danh mục 105 và thấy đúng một sản phẩm |
| DISC02 | Loading/lỗi danh mục có thông báo và retry riêng, hiện trên desktop/mobile; giữ query, bản nhập và danh sách sản phẩm | HTTP adapter 503/network; browser mobile 375px retry giữ từ khóa và giá giảm dần |
| DISC03 | Vào lại trang sẽ cập nhật catalog; nút Tải lại sản phẩm giữ dữ liệu đã tải, kể cả catalog rỗng; lỗi cập nhật báo rõ dữ liệu cũ; chặn phản hồi cũ ghi đè | Real Redux/router/services + controlled Axios adapter, reducer tests; browser refresh 503 rồi phục hồi |
| DISC04 | Catalog/danh mục từ chối ID trùng, page size khác yêu cầu, trang không đủ dòng và tổng thay đổi; không coi kết quả thiếu là thành công | Test 105 dòng/104 ID duy nhất; trang đầu 99 dòng và trang sau 6 dòng; metadata limit50 dù yêu cầu100 |
| DISC05 | Chuẩn hóa dấu, hoa/thường và khoảng trắng liên tiếp/Unicode ở tên và từ khóa | Test `AO  SO\tMI`; browser `AO  SO MI 0` tìm đúng9 sản phẩm |
| DISC06 | So sánh giá bằng đơn vị BigInt scale4 từ utility tiền hiện có; giá lỗi xuống cuối cả hai chiều; hòa giá/tên phân định bằng ID | Test hai giá `999999999999999.0001`/`.0002`, tăng/giảm và input không bị mutate |

## Lỗi bổ sung đã sửa

- Phản hồi đọc cũ hoặc lỗi đọc cũ không ghi đè lần tải mới. Mutation thành công vô hiệu lần đọc bắt đầu trước đó để không làm sống lại sản phẩm vừa xóa.
- URL page0/âm/chữ/lẻ/dạng exponent/quá giới hạn và sort không hợp lệ được chuẩn hóa bằng replace. Đợi cập nhật catalog của lần vào trang hoàn tất mới giới hạn page, tránh sửa URL theo cache cũ. Nếu cập nhật lỗi, giữ URL dự định và ghi rõ đang dùng dữ liệu cũ.
- Danh mục không còn trong directory có thông báo và nút bỏ riêng bộ lọc này; giữ từ khóa/sắp xếp. Nhãn sort mặc định là Mới nhất, khớp thứ tự createdAt/ID giảm dần hiện có của API.
- Ảnh lỗi được ghi theo URL; khi cùng sản phẩm được sửa sang URL khác thì thử tải ảnh mới, không giữ placeholder vĩnh viễn.
- Tên danh mục/sản phẩm hợp lệ dài255 ký tự từng làm document rộng3099px trong viewport có clientWidth1266px. Đã giới hạn grid, xuống dòng tên, giữ nút/mũi tên và cuộn danh mục trong vùng riêng. Mobile rút gọn chip bằng ellipsis nhưng accessible name vẫn đủ.

## Kiểm thử và giới hạn bằng chứng

- RED dữ liệu: 14/14 fail trước sửa. RED giao diện: 14 fail/2 pass. RED bổ sung: hai test cache/page và một test ảnh sửa URL đều fail trước sửa.
- Focused cuối: **41/41 pass, 7 file, 0 skip, exit0**; `.local-runtime/discovery-focused-final.json`.
- Full web lượt đầu: **462/462 assertion pass, 116 file, 0 skip**, JSON `success=true` nhưng **lệnh exit1**. Giữ `.local-runtime/discovery-full-web.json`; không coi lượt này là thành công toàn bộ. Lượt chạy lại ghi stdout/stderr tại `.local-runtime/discovery-full-web-recheck.log`.
- **Full web lượt cuối: 462/462 pass, 116 file, 0 skip, lệnh exit0**, thời gian256.04s. Dùng `npm test --workspace @sales/web -- --maxWorkers=1 --reporter=dot`, ghi toàn bộ stdout/stderr ở log trên. Dừng server fixture trước lượt này; không đổi source/test/config để bỏ qua lỗi runner. Lỗi exit1 của lượt trước không tái hiện; chưa đủ bằng chứng để quy nguyên nhân gốc cho reporter hoặc một thay đổi ứng dụng.
- `npm run typecheck`: pass cả API thường/strict và web, exit0.
- `npm run build`: pass API/web, exit0. Sau CSS cuối chạy lại `npm run build --workspace @sales/web`: exit0, log `.local-runtime/discovery-final-web-build.log`. Cảnh báo vendor React530kB đã có trước.
- `git diff --check` với cấu hình checkout mặc định: exit0, chỉ cảnh báo chuyển LF/CRLF. Thử tắt autocrlf riêng một lệnh làm CR bị nhận là trailing whitespace ở nhiều file cũ; đó không phải thay đổi source và không sửa cấu hình Git.

Browser dùng **React app thật ở cổng5183 với HTTP fixture local**, không dùng dữ liệu kinh doanh. Không coi đây là kiểm thử end-to-end với MySQL/API thật. Đã quan sát:

1. 25 sản phẩm, các trang12–12–1; danh mục105 lọc đúng sản phẩm25.
2. Tìm không dấu/nhiều khoảng trắng, giá giảm dần đúng; lỗi danh mục503, retry giữ URL/bản nhập/thứ tự.
3. Refresh sản phẩm503 giữ12 card và ô tìm; retry thành công cập nhật danh sách.
4. Cùng productID: ảnh404→placeholder→đổi URL→refresh tải lại ảnh; giá `129000.1001` hiển thị `129.000,1001 ₫`.
5. Tên dài sau sửa: desktop clientWidth/scrollWidth **1266/1266**; mobile320 **306/306**; mobile375 **360/360** (phần chênh với viewport là scrollbar).

Ảnh: [mobile lỗi danh mục](../../.local-runtime/discovery-mobile-category-error.png), [tên dài trước sửa](../../.local-runtime/discovery-long-names-before.png), [mobile320 sau sửa](../../.local-runtime/discovery-long-names-mobile-after.png), [desktop sau sửa](../../.local-runtime/discovery-desktop-final.png). Fixture/config/request log nằm trong `.local-runtime/discovery-browser-*` và `vite.discovery.config.mjs`. Đã đóng tab, reset viewport và dừng server tạm5183.

Offset pagination hiện tại **không có snapshot/version toàn catalog**: phát hiện trùng/tổng thay đổi không chứng minh mọi trang cùng một thời điểm. Đổi nội dung trong khi tổng và tập ID vẫn giữ nguyên có thể cho dữ liệu ở các thời điểm khác nhau; cần giao thức server riêng nếu muốn snapshot tuyệt đối. Refresh ở đây là khi vào trang và bằng nút; không cam kết realtime hoặc polling.

## File thay đổi trong lượt này

Production (dưới `apps/web/src/`): `services/productService.ts`, `store/slices/productSlice.ts`, `components/ProductsPage/ProductsPage.tsx`, `ProductsPage.scss` cùng thư mục, `components/storefront/ProductCard/ProductCard.tsx`, `ProductCard.scss` cùng thư mục.

Test (dưới `apps/web/tests/unit/`): mới `catalogDiscoveryService.test.ts`, `productCatalogRefresh.test.ts`, `commerce/productsDiscoveryFlow.test.tsx`, `commerce/catalogDiscoveryEntry.test.tsx`; cập nhật `commerce/productsPage.test.tsx`, `storefront/productCard.test.tsx`.

Spec/plan/review cùng tên `product-discovery-completion` trong `.phunglm/`. Nhánh develop; giữ thay đổi từ trước; không stage/commit/push/PR/deploy. Không thay AI service và không chạy lại Python/API integration suite cho thay đổi chỉ ở web.

**Kết luận:** phạm vi DISC01–DISC06 và các lỗi bổ sung đã tái hiện trong lượt này đã hoàn tất. Rà soát độc lập cuối không còn lỗi chặn trong phạm vi được duyệt. Các giới hạn snapshot và bằng chứng browser fixture ở trên vẫn áp dụng.
