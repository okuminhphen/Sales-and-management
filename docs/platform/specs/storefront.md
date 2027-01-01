# Spec · Trình dựng, bản nháp và xuất bản

Cập nhật 2026-12-25 · Đã có soạn trang, xuất bản, gỡ, khôi phục và trang công khai. Đủ tám loại khối. Đã có [ảnh trang](../../../specs/036-shop-photos/spec.md) · PL-04 · Module `storefront` · [Các màn hình](../templates.md)

## Mục tiêu và luật

Chủ shop có thể mở trang từ bộ mẫu mà không có AI, hoặc nhận [phương án của agent](store-builder.md) và tiếp tục bằng tay. Cả hai cho ra cùng dạng cấu hình. Chưa hỗ trợ chèn HTML, JavaScript, CSS tùy ý hay tải plugin.

- **BR-1** Hồ sơ ngành chỉ ra mẫu mặc định. Phiên bản mẫu đã dùng được giữ để hiển thị và khôi phục. Từng cấu hình có `schemaVersion, palette, fontPair, home, listing, detail` theo [hợp đồng phiên bản 2](../../../specs/011-storefront-contract/contracts/storefront-config.md). Mẫu và ngành nằm trên revision, cấu hình không tự khai. Trình dựng kiểm phiên bản, cấu trúc, tương phản, tham chiếu cùng shop, địa chỉ nội bộ và giới hạn [theo trang](../templates.md).
- **BR-2** Mỗi lần lưu tạo revision bất biến. `draft_revision_id` trỏ lần lưu hiện hành, `live_revision_id` bắt đầu NULL. Xem trước chỉ đọc đúng bản được phép, có nhãn, không index hoặc cache công khai, vô hiệu hóa mọi thao tác giao dịch. Chỉnh tay, áp dụng AI và khôi phục đều dùng chung kiểm tra.
- **BR-3** Xuất bản khi shop active, bản đang xem vẫn là nháp mới nhất, tên và mẫu hợp lệ, có điểm nhận mở, ít nhất một sản phẩm thật có SKU hợp lệ còn hàng tại đó, ảnh/tham chiếu hợp lệ và không chứa nội dung minh họa. Hiện danh sách việc cần làm khi thiếu. Khối động không đủ dữ liệu có thể ẩn nếu không bắt buộc.
- **BR-4** Khóa hàng trạng thái trang, kiểm lại phiên bản và quyền, đổi con trỏ live, tăng version, ghi audit và outbox trong một transaction. Người mua đọc một phiên bản trọn vẹn. Hết hàng sau khi xuất bản không tự đóng trang. Giá, tồn và trạng thái sản phẩm luôn lấy từ dữ liệu hiện hành. Nội dung và bố cục nằm trong revision.
- **BR-5** Gỡ trang đặt live về NULL. Khôi phục sao chép revision thuộc lịch sử shop thành nháp mới, chỉ lên live sau kiểm lại và xuất bản. Nếu mẫu cũ bị thu hồi hoặc tài nguyên không còn, báo chính xác phần cần sửa. Không thay đổi đơn, giỏ, catalog hoặc giá.
- **BR-6** Shop tổng hợp được thêm nhóm hàng tương thích trong cùng shop. Đổi giải pháp gốc sau tạo shop cần quy trình chuyển dữ liệu riêng, chưa bật trong pilot. Chọn lại phương án trong cùng ngành được phép. Cửa hàng mới không cần deploy riêng.

## Hợp đồng và UI

Nháp dùng cấu hình phiên bản 2. Bản lưu phiên bản 1 của [M1a](../studio-m1a.md) được đổi khi đọc bằng quy tắc cố định và không bị sửa. Chi tiết trường và lỗi nằm ở [hợp đồng](../../../specs/022-publish-shop/contracts/storefront-http.md).

Dưới `/api/v1/stores/:storeId/storefront` chỉ owner có quyền. Lệnh đổi trang gửi `expectedVersion` và `Idempotency-Key`. Khóa trùng nội dung hợp lệ trả kết quả lần đầu trước khi kiểm xung đột phiên bản, sau khi kiểm quyền.

| Route | Kết quả |
| --- | --- |
| `GET /` | Nháp, live ID, version, việc còn thiếu trước khi xuất bản và 20 bản lưu gần nhất |
| `GET /assets` | Các ảnh đã tải của chủ shop, tối đa 100 ảnh |
| `DELETE /assets/:assetId` | Xóa ảnh chưa dùng. Giữ ảnh của mọi revision và phương án còn áp dụng được. |
| `POST /assets` | Một tệp image kèm khóa lệnh, không cần expectedVersion |
| `PUT /draft` | Kiểm cấu hình, tạo revision mới, trả ID và version |
| `GET /revisions/:id/preview` | Một bản lưu để xem thử tại `/stores/:storeId/preview?revision=` |
| `POST /publish` | Nhận revisionId, trả URL, liveRevisionId, version, phát `storefront.published` |
| `POST /unpublish` | Ngừng phục vụ công khai, giữ nguyên lịch sử và đơn |
| `POST /restore` | Nhận revisionId cũ, trả draftRevisionId mới |

`GET /api/v1/shops/:slug` trả `{ storeId, slug, name, open, page }` trong `data`. Shop đang mở chỉ hiện trang đã xuất bản. Slug không tồn tại hoặc shop chưa mở và chưa có khách trả 404 `STORE_NOT_FOUND`. Không tự chuyển sang shop mặc định.

Khi chủ gỡ trang hoặc nền tảng tạm ngưng, shop đã có hồ sơ khách trả 200 với `open: false, page: null` để khách vào đăng nhập. Theo [quy tắc shop đóng](../../../specs/026-shop-cart/spec.md), khách cũ vẫn đọc được đơn của mình. Dưới cùng slug, `GET /branch/pickup/read` trả các điểm đang bật nhận hàng, công khai khi mở bán và yêu cầu phiên khách của shop khi đóng. Không có phiên phù hợp thì trả 401.

Khối hero và story nhận `imageAssetId` và `imageAlt` tùy chọn (1–255 ký tự). Bản công khai và xem trước revision có thêm `page.images` ánh xạ ID sang URL của ảnh cần hiển thị. Không ghi trường này vào bản lưu. Trợ lý chỉ nhận cờ `hasPhotos` khi dựng phương án, không nhận dữ liệu ảnh. Máy chủ giữ ảnh theo khối khi sửa bằng lời. Mỗi phương án mới giữ ảnh cho phần mở đầu kiểu ảnh và ghép ảnh giới thiệu theo thứ tự khối.

## Nghiệm thu

- **F1** Tắt AI vẫn tạo và xuất bản được cả bốn giải pháp. Thử logo thiếu, khối rỗng, màn hình hẹp và bàn phím.
- **F2** Trang live là R1. Lưu R2, khách vẫn thấy R1. Hai tab gửi publish khác version, chỉ tab hợp lệ thắng. Xung đột trả 409 và không tự bỏ chỉnh sửa.
- **F3** Sau xuất bản R2, khôi phục R1 làm R3. Không thay giá hiện tại, sản phẩm đã ẩn, giỏ hay đơn dù giao diện cũ được dùng lại.
- **F4** Gỡ trang hoặc bị tạm ngưng chặn lượt truy cập mới và checkout kể cả khi cache cũ còn tồn tại. Liên kết xem trước của shop khác trả 404.
