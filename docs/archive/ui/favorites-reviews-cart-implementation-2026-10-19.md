# Kết quả triển khai Yêu thích, Đánh giá và Giỏ hàng

Ngày 19/10/2026. Người dùng duyệt: sửa toàn bộ case, thêm trang Yêu thích và sửa/xóa đánh giá của chính mình; **giữ quyền đánh giá hiện tại**, không yêu cầu phải mua/nhận hàng.

## Đối chiếu case với kết quả

| ID | Xử lý đã triển khai | Bằng chứng chính |
| --- | --- | --- |
| YT01 | Hiển thị boolean server trả về; đặt trạng thái mong muốn qua PUT | `commerce/productDetails.test.tsx`, API MySQL/HTTP |
| YT02 | Khóa nút khi chưa đọc được trạng thái; synchronous mutation guard; tách subtree theo product/user | Test trạng thái pending và đổi sản phẩm |
| YT03 | PUT idempotent, không lặp event khi đặt cùng trạng thái; lỗi response thì đọc đối soát | Test mất acknowledgement + count behavior event trong MySQL |
| YT04 | Trạng thái chưa xác định và nút retry riêng, không tự coi false | Test đọc lỗi/retry |
| YT05 | `/favorites`, menu khách đăng nhập, phân trang/dedupe, refresh, bỏ thích, lỗi và empty | `commerce/favoritesPage.test.tsx`; thao tác browser thật |
| DG01 | HTTP 409 giải thích đã đánh giá, giữ draft, tải đánh giá của mình | Test conflict UI |
| DG02 | Sync ref chặn submit kép; khóa input lúc gửi; chỉ reset sau acknowledgement; lỗi giữ draft | Test double submit, thành công/reset/reload, lỗi edit và conflict |
| DG03 | Đọc/sửa/xóa của chính mình; DTO nghiêm ngặt; kiểm owner DB; xác nhận trước xóa | MySQL + signed JWT HTTP; browser gửi/sửa/xóa thực tế |
| DG04 | Không đổi nghiệp vụ: khách được đánh giá như trước, không thêm verified-purchase gate | Các test review không cần order tiếp tục qua |
| GH01 | Phân biệt idle/loading/ready/error/empty; có retry | Cart UI và Redux tests |
| GH02 | Đánh dấu catalogActive=false, khóa sửa quantity và chặn CTA thanh toán; vẫn cho xóa | Cart UI + browser product ngừng bán |
| GH03 | Hàng đợi chung cho read/mutation, guard token trước/sau await, theo dõi các request pending và khóa thao tác hàng | Test read chậm/write mới và đổi phiên khi command đang đợi |
| GH04 | Lưu intent trước increment, ghi acknowledged trước refresh; retry đối soát trước khi gửi; không tự lặp POST chưa rõ kết quả | Test đã commit nhưng refresh lỗi; timeout rồi reload module; browser add bình thường |
| GH05 | Đọc tồn khả dụng theo variant, tối đa bốn request đồng thời; cảnh báo thiếu tồn và retry đọc lỗi | Test + browser quantity 6/tồn 5; không thay chính sách reserve tại checkout |
| GH06 | Validate shape/ID/quantity/price/media, bỏ dòng hỏng an toàn; lỗi ghi storage được trả ra, không báo lưu thành công | `localStorageCart.test.ts`, `cartMergeReadiness.test.ts`; giữ tương thích dòng cũ sai sizeId để flow merge báo lỗi và giữ lại |
| GH07 | Nhân/cộng bằng BigInt ở scale 4; hiển thị cả tổng lớn hơn giới hạn một unit price | Test biên `999999999999999.9999 × 99`; browser tổng `129000.1001 × 6 = 774000.6006` |
| GH08 | Ảnh tải lỗi chuyển placeholder có tên truy cập | Cart UI test 404 và browser fixture ảnh mất |

Các test đọc đánh giá bổ sung: page hai lỗi vẫn giữ page một và retry đúng trang; tác giả ẩn danh; response sản phẩm cũ không đi vào sản phẩm mới; response đọc đánh giá của mình không làm hiện lại review vừa xóa.

## API bổ sung, giữ các route cũ

Tất cả các route mới lấy customer từ access context được xác minh qua DB, không nhận owner từ browser. Không thêm dependency/migration.

| Route | Input / response EC=0 | Lỗi chính |
| --- | --- | --- |
| `PUT /api/v1/behavior/like/:productId` | Body `{ liked: boolean }`; DT boolean cuối cùng | 400 DTO, 401 phiên, 403 thiếu customer, 404 product không hợp lệ, 503 |
| `GET /api/v1/behavior/favorites?page=1&limit=20` | DT `{id,name,price,images:string[]}[]`, offset pagination; limit ≤100 | 400 pagination, 401/403, 503 |
| `GET /api/v1/review/own/product/:id` | DT `{id,rating,comment}` hoặc null nếu chưa có | 400 ID, 401/403, 503 |
| `PUT /api/v1/review/own/:id` | Body `{rating:1..5,comment:trimmed 1..2000}`; DT null | 400, 401/403, 404 không có/không sở hữu, 503 |
| `DELETE /api/v1/review/own/:id` | DT null | 400 ID, 401/403, 404 không có/không sở hữu, 503 |

Giữ POST toggle cũ và public review listing tương thích. Wishlist chỉ liệt kê product active, không lộ publicId/email/account/customer ID; có thể đặt bỏ thích cho product inactive. Xóa review cho phép tạo lại sau đó; unique(customer,product) vẫn ngăn hai review cùng lúc. Hai lần sửa không có version conflict detection; request hợp lệ đến sau ghi sau theo transaction hiện có.

## File thay đổi trong đợt này

Frontend (dưới `apps/web/src/`):

- `components/ProductDetails/ProductDetails.tsx`, `components/Cart/Cart.tsx`: thao tác và trạng thái UI.
- `pages/FavoritesPage/FavoritesPage.tsx`, `pages/FavoritesPage/FavoritesPage.scss`: trang mới.
- `components/Navigation/Nav.tsx`, `routes/AppRoutes.tsx`: menu/route.
- `services/behaviorService.ts`, `services/reviewService.ts`: API mới và validation response.
- `services/cartOperations.ts`, `store/slices/cartSlice.ts`: tuần tự hóa và đối soát giỏ.
- `utils/localStorageCart.ts`, `utils/cartMoney.ts`: storage và arithmetic chính xác.

API (dưới `apps/api/src/`):

- `modules/communication-ai/application/favorites-v2.service.ts`, `persistence/favorites-v2.repository.ts`, `interfaces/http/favorites-v2.routes.ts` trong cùng module: wishlist và desired like state.
- `modules/review/application/own-review-v2.service.ts`, `persistence/own-review-v2.repository.ts`, `interfaces/http/own-review-v2.routes.ts` trong cùng module: review cá nhân.
- `routes/behavior-v2.ts`, `routes/catalog-commerce-v2.ts`: composition.

Test:

- `apps/web/tests/unit/cartCases.test.ts`, `localStorageCart.test.ts` trong cùng thư mục unit.
- `apps/web/tests/unit/commerce/productDetails.test.tsx`, `cartPage.test.tsx`, `favoritesPage.test.tsx` trong cùng thư mục commerce.
- `apps/api/tests/integration/databaseV2ReviewCommand.test.ts`, `databaseV2T28Http.test.ts` trong cùng thư mục integration.

Tài liệu: báo cáo này, cập nhật trạng thái báo cáo đề xuất ban đầu, backlog module còn lại và bộ spec/plan/review riêng `.phunglm/*/favorites-reviews-cart.md`. Không commit/push; giữ nguyên các thay đổi khác vốn có trong working tree.

## Kiểm thử trực tiếp trong trình duyệt

Chạy frontend cổng 5180/API cổng 8085 với **`sale_and_managements_db_test`**, tạo riêng account/customer/product/size/variant/inventory giả. Viewport kiểm tra: 430×606; documentWidth 416, không tràn ngang trong trang giỏ đã quan sát. Không thay dữ liệu DB ứng dụng chính.

Đã thực hiện và nhìn thấy kết quả:

1. Đăng nhập bằng tài khoản giả → mở product, chọn size, thêm giỏ.
2. Thích → mở Yêu thích từ menu → thấy product → bỏ thích → thấy trạng thái rỗng.
3. Gửi review → nội dung xuất hiện và form reset; sửa → nội dung mới hiển thị; xóa → có bước xác nhận, sau xác nhận review biến mất.
4. Tăng giỏ từ 1 lên 2: tổng `258.000,2002 ₫`; đổi lên 6: cảnh báo tối đa 5 và tổng `774.000,6006 ₫`.
5. Gắn URL ảnh giả trả 404 → placeholder vẫn hiện; chuyển riêng product giả sang inactive rồi reload → cảnh báo ngừng bán, quantity disabled, CTA thanh toán disabled, nút xóa vẫn dùng được.

Ảnh: [toàn trang](../../.local-runtime/favorites-reviews-cart-browser.png), [tổng tiền và CTA](../../.local-runtime/cart-summary-browser.png).

## Giới hạn và phạm vi tiếp theo

- Với add chưa rõ kết quả và lần đọc sau vẫn chưa xác nhận được target, client dừng gửi thêm; giữ intent trong sessionStorage để tránh cộng trùng. Đây là lựa chọn bảo toàn dữ liệu qua API increment hiện có, chưa phải server idempotency key cho cart. Đóng toàn bộ browser session/xóa storage sẽ làm mất marker; không tuyên bố chống trùng xuyên mọi thiết bị.
- Khi retry đã xác nhận được lần add trước, thao tác đó chỉ đối soát lần cũ; muốn thêm mới cần một thao tác tiếp theo. Nếu request cũ chưa thể kết luận, cần kiểm tra máy chủ thay vì xóa marker rồi gửi mù.
- GH07 sửa hiển thị trong **giỏ**. `PaymentPage` còn dùng Number cho tạm tính; đã ghi riêng PAY01 trong backlog checkout, chưa âm thầm mở rộng scope.
- Không thanh toán VNPay thật, không gửi email thật, không gọi Cloudinary/AI provider thật trong các kiểm thử này. Những case provider cần môi trường/sandbox riêng.
- [Backlog còn lại](remaining-module-scenarios-2026-10-19.md) có 63 kịch bản trong 18 nhóm, gồm ưu tiên, tiền điều kiện, thao tác và kỳ vọng. Đây là đề xuất, chưa thực hiện.

## Kết quả lệnh kiểm tra

| Lệnh / kiểm tra | Kết quả cuối | Bằng chứng |
| --- | --- | --- |
| `npm test --workspace @sales/web -- --maxWorkers=1 ...` | **340/340 qua, 85 file, 0 skip** | `.local-runtime/favorites-reviews-cart-verified-web.json` |
| `npm test --workspace @sales/api -- --testTimeout=30000 --hookTimeout=60000 ...` | **694/694 qua, 164 file, 0 skip**, MySQL/Redis thật | `.local-runtime/favorites-reviews-cart-full-api.json` |
| UI tập trung ProductDetails/Cart/Favorites | **28/28 qua** | `.local-runtime/favorites-review-cart-ui-final.json` |
| `npm run typecheck` | Qua API thường/strict và web, exit 0 | Lượt sau thay đổi source/test cuối |
| `npm run build` | Qua cả API và web, exit 0 | Còn cảnh báo bundle React khoảng 530 kB đã có trước, không phải lỗi build |
| `git diff --check` với safe.directory của checkout | Qua, exit 0 | Không commit/stage/push |
| Browser local với fixture `_test` | Qua các thao tác đã liệt kê ở trên | Ảnh và mô tả thao tác trong mục browser |

API test bật `RUN_DATABASE_V2_TESTS=true`, `RUN_INFRASTRUCTURE_TESTS=true`, `MYSQL_HOST=127.0.0.1`, `MYSQL_PORT=4306`, `MYSQL_DATABASE=V2_MIGRATIONS_TARGET_DATABASE=sale_and_managements_db_test`, `V2_MIGRATIONS_ENABLED=true`. Không dùng DB chính. Vitest dùng JSON reporter/outputFile như các file bằng chứng ở bảng.

Các test tái hiện đã thất bại trước sửa: yêu thích lỗi/timeout, review submit kép/conflict, storage sai shape/quota, add đã commit nhưng refresh lỗi, read/write cart xen kẽ, command đợi qua đổi phiên và review đọc muộn sau xóa. Có một lượt full web thất bại do xung đột với yêu cầu giữ dòng giỏ cũ sai size; đã sửa tương thích và lượt cuối qua toàn bộ, không xóa/skip test để che lỗi.

Đã đóng tab và dừng hai server tạm 5180/8085 sau kiểm thử; Docker của người dùng vẫn giữ nguyên. Fixture giả được giữ ở database `_test` để tái hiện, thông tin định danh fixture nằm trong `.local-runtime/favorites-browser-fixture.json`.
