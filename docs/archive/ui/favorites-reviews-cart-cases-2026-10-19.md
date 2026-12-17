# Yêu thích, Đánh giá, Giỏ hàng — đề xuất case còn thiếu

Ngày 2026-10-19. Chỉ rà soát và đề xuất; không sửa source các module này. Các phát hiện dưới đây dựa trên code/test hiện tại, chưa chạy trình duyệt để tái hiện từng tình huống.

**Cập nhật sau khi được duyệt:** các mô tả bên dưới là hiện trạng trước sửa. Đợt triển khai ngày 19/10 đã xử lý YT01–YT05, DG01–DG03 và GH01–GH08; DG04 giữ quyền đánh giá hiện tại theo lựa chọn của người dùng. Xem [báo cáo triển khai và kiểm thử](favorites-reviews-cart-implementation-2026-10-19.md), cùng [kịch bản cho module còn lại](remaining-module-scenarios-2026-10-19.md).

## Yêu thích

| ID | Kịch bản | Khoảng thiếu và kết quả mong đợi | Loại |
| --- | --- | --- | --- |
| YT01 | Tab A và B đang có trạng thái khác nhau; bấm thích/bỏ thích ở tab B | UI đang tự đảo liked và bỏ qua DT boolean trả từ server. Cần dùng trạng thái server để không hiển thị ngược | Thiếu xử lý |
| YT02 | Mở sản phẩm, request đọc trạng thái thích còn chậm; bấm thích trước khi request cũ trả về | Kết quả đọc ban đầu có thể ghi đè kết quả thao tác mới. Cần trạng thái loading/sequence cho cùng sản phẩm | Thiếu xử lý |
| YT03 | Server đã đổi trạng thái nhưng client timeout; người dùng bấm thử lại | Endpoint toggle có thể đảo lại lần nữa. Cần đối soát trạng thái trước retry hoặc command trạng thái mong muốn/idempotency | Thiếu xử lý kết quả chưa rõ |
| YT04 | Request đọc trạng thái thích lỗi | Hiện catch đặt false, khiến sản phẩm đã thích trông như chưa thích. Cần báo chưa xác định và cho tải lại | Thiếu xử lý |
| YT05 | Muốn xem toàn bộ sản phẩm đã thích và bỏ thích từ danh sách | Chưa có trang/menu/API liệt kê wishlist; hiện chỉ có thao tác tại chi tiết | Tính năng mới, cần chốt phạm vi |

Nguồn: components/ProductDetails/ProductDetails.tsx handleLike và effect getLikeStatusAPI; modules/communication-ai/interfaces/http/behavior-v2.routes.ts; routes/AppRoutes.tsx. Backend đã có lưu trạng thái theo customer và khóa transaction; không coi thích/bỏ thích cơ bản là thiếu.

## Đánh giá

| ID | Kịch bản | Khoảng thiếu và kết quả mong đợi | Loại |
| --- | --- | --- | --- |
| DG01 | Khách đã đánh giá, tiếp tục gửi đánh giá cùng sản phẩm | Backend đã chặn bằng unique key/HTTP 409, nhưng UI chỉ báo lỗi chung. Cần thông báo đã đánh giá và hướng dẫn rõ | Thiếu phản hồi nghiệp vụ |
| DG02 | Submit cùng form liên tiếp trước khi state loading render, hoặc response thành công bị mất rồi gửi lại | Chưa có synchronous submit guard; unique key ngăn trùng dữ liệu nhưng người dùng có thể nhận một thành công và một lỗi chung. Cần single-flight và đối soát 409 khi chưa rõ kết quả | Thiếu xử lý UI |
| DG03 | Khách muốn sửa/xóa đánh giá của mình | Chưa có command và điều khiển UI tương ứng | Tính năng mới, cần chốt quyền/chính sách |
| DG04 | Muốn chỉ người đã mua/nhận hàng được đánh giá | Hiện review có order_item_id NULL và không kiểm tra mua hàng. Không coi đây là lỗi vì chưa có yêu cầu chỉ người đã mua; cần chốt chính sách trước | Quyết định nghiệp vụ |

Đã có: validation sao/nội dung, author mapping, phân trang/Xem thêm, deduplicate, lỗi đọc và retry. Không đề xuất triển khai lại các phần đã sửa.

Coverage nên bổ sung: submit thành công reset sao/nội dung và reload trang 1; submit lỗi giữ nội dung; HTTP 409 hiển thị rõ; lỗi ở trang đánh giá thứ 2 giữ trang 1 và retry đúng trang; anonymous author fallback; một sản phẩm đổi route khi request đánh giá cũ còn pending. Các test hiện có đã bao phủ đọc tác giả, load-more/deduplicate và lỗi trang đọc đầu tiên, nhưng chưa bao phủ đầy đủ các đường này.

Nguồn: ProductDetails.tsx submitReview/loadReviews; modules/review/interfaces/http/review-v2.controller.ts; persistence/review-command-v2.repository.ts; tests/unit/commerce/productDetails.test.tsx.

## Giỏ hàng

| ID | Kịch bản | Khoảng thiếu và kết quả mong đợi | Loại |
| --- | --- | --- | --- |
| GH01 | Mở giỏ với mạng chậm hoặc lỗi tải giỏ | Chưa có trạng thái pending và nút retry; danh sách rỗng trong lúc đang tải trông như giỏ trống thật. Cần tách loading/empty/error | Thiếu xử lý |
| GH02 | Sản phẩm/size đã ngừng bán sau khi thêm giỏ | API trả catalogActive nhưng Cart chưa dùng để đánh dấu không bán được hoặc chặn tiếp tục với dòng đó. Checkout server đã kiểm tra lại; cần phản hồi sớm | Thiếu xử lý UI |
| GH03 | Tăng số lượng dòng A rồi dòng B, response tới ngược thứ tự | pendingItemId chỉ theo dõi 1 dòng, mỗi response thay toàn bộ giỏ. Cần khóa đúng từng dòng và tránh snapshot cũ ghi đè dữ liệu mới | Thiếu xử lý đồng thời |
| GH04 | Add đã commit nhưng bước tải lại giỏ lỗi; khách thấy thất bại rồi bấm add lại | addToCartAsync gộp mutation + refresh trong 1 try/catch; retry có thể cộng thêm lần nữa. Cần phân biệt chưa ghi với đã ghi/chưa đọc lại và reconcile trước retry | Thiếu xử lý kết quả chưa rõ |
| GH05 | Tăng số lượng trong giỏ vượt tồn khả dụng hoặc stock thay đổi sau khi thêm | Giao diện chỉ giới hạn cố định 99 và không cảnh báo tồn theo size. API cố ý kiểm tra stock tại checkout, nên cần thống nhất cảnh báo sớm mà không giả định giữ hàng ngay khi add | Thiếu trải nghiệm; giữ chính sách checkout |
| GH06 | guest_cart bị sửa thành object/sai shape/quantity âm; localStorage hết quota | JSON hợp lệ chưa được kiểm schema; lỗi ghi đang bị log rồi nuốt, có thể vẫn báo add thành công. Cần không crash, không nhận dữ liệu sai và không báo đã lưu khi lưu thất bại | Thiếu validation/lưu trữ |
| GH07 | Giá DECIMAL nhiều chữ số hoặc phần lẻ, mua nhiều sản phẩm | Cart dùng Number(price) và phép nhân/cộng JS. Cần kiểm thử độ chính xác tổng so với contract tiền và tránh mất precision | Rủi ro cần tái hiện bằng fixture biên |
| GH08 | URL ảnh giỏ hợp lệ nhưng trả 404 | Cart chỉ fallback khi không có URL, chưa có onError thay ảnh. Cần placeholder có tên truy cập được | Thiếu xử lý |

Không coi là thiếu: gộp giỏ khách đã có logic reconcile và test timeout/ack riêng; API đã có kiểm owner và variant; read giỏ đã tải đủ pagination; store đã có session epoch guard cho response từ phiên cũ. Các guard đó không giải quyết thứ tự snapshot của hai thao tác trong cùng một phiên (GH03).

Nguồn: components/Cart/Cart.tsx; store/slices/cartSlice.ts; utils/localStorageCart.ts; services/guestCartMerge.ts; modules/commerce/application/cart-mutation-v2.service.ts; persistence/cart-query-v2.repository.ts; store/store.ts.

## Ưu tiên đề xuất

YT01–04, DG01–02 và GH01–04/GH06 trước. Wishlist đầy đủ, sửa/xóa đánh giá và chỉ người mua được đánh giá là phạm vi nghiệp vụ mới, cần quyết định riêng. Chưa sửa bất kỳ case nào trong báo cáo này.
