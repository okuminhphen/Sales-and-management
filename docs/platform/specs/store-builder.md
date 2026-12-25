# Spec · Agent dựng cửa hàng cho người bán

Cập nhật 2026-12-19 · Đề xuất P0 · PL-05, PL-06 · Module `store-builder`

[Minh họa](../review.html) · [Mẫu theo ngành](../templates.md) · [Bản nháp và xuất bản](storefront.md) · [Kiến trúc](../architecture.md)

## 1. Kết quả chủ shop nhận được

**Phạm vi hiện chạy được** · [Studio M1a, S05](../studio-m1a.md) đã có chế độ mẫu có sẵn ở mục 5. Web xử lý mô tả cục bộ, chủ duyệt ba hướng và có thể ghi cấu hình nháp v1 bằng lệnh lưu tay. Tiếp nhận bằng mô hình, phiên, lượt và worker chạy ở server theo [spec 024](../../../specs/024-store-assistant/spec.md), tắt mặc định. Studio chọn, sửa và áp phương án của mô hình theo [spec 025](../../../specs/025-assistant-studio/spec.md).

Chủ shop mô tả mặt hàng và khách mục tiêu bằng lời, nhận ba hướng thiết kế, tự chọn hoặc để agent chọn giúp. Kết quả là **bản xem trước có thể tương tác** gồm trang chủ, danh sách và trang chi tiết, dùng cùng trình dựng với website thật. Chủ shop có thể đổi ý, sửa bằng lời hoặc bằng tay, lưu vào nháp rồi xuất bản khi đã sẵn sàng. Không yêu cầu tự tìm template.

Agent này phục vụ **chủ shop đã đăng nhập**. Chatbot tư vấn người mua hiện tại có công việc, API và vùng dữ liệu riêng. Chưa có tính năng sinh code, nhập website bên ngoài, tạo hàng thật hoặc tự phát hành theo lịch.

## 2. Ví dụ hội thoại và quyết định

> **Chủ shop** · Tôi mở Nếp, bán bàn ghế cho căn hộ nhỏ. Tôi không biết thiết kế.
>
> **Agent** · Mình gợi ý ngành Nội thất và địa chỉ `/s/nep-home`. Khách của bạn thường cần biết món đồ có vừa nhà trước khi xem màu. Bạn có ảnh phòng đã bài trí chưa?
>
> **Lựa chọn nhanh** · Có ảnh phòng · Chỉ có ảnh sản phẩm · Chưa có ảnh · Chọn giúp tôi
>
> **Chủ shop** · Chỉ có ảnh sản phẩm, thích nền kem.

Sau khi người bán xác nhận thông tin shop, agent hiển thị cùng dữ liệu trên ba phương án.

| Phương án | Nội dung hiện đầu tiên | Khi nào phù hợp | Điểm phải cân nhắc |
| --- | --- | --- | --- |
| A · Vừa căn hộ **(gợi ý)** | Bộ lọc bề ngang, sofa nhỏ, bàn gọn | Khách có giới hạn diện tích, shop đã đo sản phẩm | Cần số đo chuẩn |
| B · Theo phòng | Lối vào phòng khách, phòng ngủ, góc làm việc | Khách muốn xem cả bộ | Khi thiếu ảnh phòng, dùng thẻ chữ và ảnh hàng thật |
| C · Có sẵn hôm nay | Lưới hàng có tồn, điểm nhận, kích thước | Khách cần lấy nhanh | Ít chỗ kể câu chuyện thương hiệu |

> **Chủ shop** · Chọn giúp tôi. Đưa số đo lên trên ảnh chi tiết, giữ nền kem.
>
> **Agent** · Mình chọn A vì bạn bán cho căn hộ nhỏ và đã có ảnh từng món. Mình đã đưa số đo lên trước ảnh trên trang chi tiết. Màu nền và trang chủ giữ nguyên. Bạn có thể xem cả hai khổ màn hình.

Chủ shop bấm **So sánh trước/sau**, **Quay lại**, **Sửa tiếp**, **Dùng bản này** hoặc **Bỏ**. Sau **Dùng bản này**, màn hình báo “Đã lưu nháp”, hiện danh sách điều kiện còn thiếu và nút riêng **Xuất bản**. Không diễn giải lời thoại “đăng luôn đi” thành lệnh xuất bản.

Ví dụ khác để thử cùng quy trình

- **Mây** muốn khách tìm cỡ nhanh. Ba hướng là bộ sưu tập ảnh lớn, lọc cỡ trước, hàng mới trước. Không có bảng số đo thì đề xuất bổ sung, không sinh số đo.
- **Volt** muốn khách phân biệt cấu hình. Ba hướng là tìm theo thông số, so sánh hai máy, duyệt theo hãng. Không tạo cam kết giảm giá, tồn kho hay bảo hành từ mô tả tự do.

- **Góc Phố** bán giày, áo, điện thoại, đồng hồ và cà phê. Gợi ý một shop tổng hợp với ba hướng là món nổi bật, theo danh mục hoặc xem nhanh giá. Khuyến nghị danh mục khi chưa có mặt hàng chủ lực. Hiển thị thuộc tính theo loại, không bắt khách mua điện thoại chọn cỡ giày.

## 3. Luật và trạng thái

- **BR-1 · Tiếp nhận.** Trước khi có shop, dùng một lượt phân loại ngắn, không lưu phiên thiết kế chung không có chủ. Nhận tối đa 2.000 ký tự, gợi ý tên, slug và một ngành trong danh sách hỗ trợ. Khi mơ hồ, hỏi một câu có lựa chọn, cho sửa và xác nhận. Nếu mô tả chứa nhiều nhóm hàng, “tạp hóa”, “bán đủ thứ” hoặc “tổng hợp”, gợi ý `general` kèm danh mục dự kiến. Chủ shop xác nhận một cửa hàng và một địa chỉ. Ngành ngoài danh sách và ngoài phạm vi tổng hợp trả `UNSUPPORTED_INDUSTRY` và giữ nội dung để sửa. Chỉ tạo shop sau khi người bán xác nhận thông tin cơ bản qua PL-01. Với shop có sẵn, cố định ngành.
- **BR-2 · Hỏi vừa đủ.** Ưu tiên mặt hàng và đối tượng. Phong cách, tài sản sẵn có và mục tiêu là tùy chọn. Không hỏi lại ý đã có. Tối đa hai câu làm rõ tùy chọn, luôn cho bỏ qua. Chưa rõ ngành thì chưa tạo shop. Khi chọn hộ, vẫn hiển thị phương án được chọn và hai lựa chọn khác.
- **BR-3 · Đề xuất.** Agent chọn trong cùng mẫu gốc các bố cục tương thích như lọc trước, ảnh lớn hoặc lưới hàng trước. Mỗi bộ có đúng ba cấu hình hợp lệ, một gợi ý kèm lý do. Phải khác ít nhất ở khối chính hoặc thứ tự phần nội dung quan trọng và cách điều hướng mua. Ba màu của cùng một trang bị từ chối. Đổi bộ tạo lượt mới, vẫn xem lại được bộ cũ. Chọn lại phương án có sẵn không gọi mô hình.
- **BR-4 · Dựng thử.** Mỗi phương án chứa cấu hình đủ ba trang. API ghép dữ liệu shop được phép và trình dựng dùng đúng phiên bản mẫu. Không có sản phẩm thì dùng dữ liệu minh họa do hệ thống cung cấp, gắn nhãn từng phần, vô hiệu hóa mua hàng. Không lưu mẫu vào catalog, giỏ, báo cáo hoặc cấu hình công khai.
- **BR-5 · Sửa.** Agent chỉ trả thay đổi theo loại cho phép, ví dụ di chuyển khối, sửa tiêu đề hoặc đổi bảng màu. Máy chủ áp lên bản được chọn, đối chiếu danh sách phần được sửa, kiểm lại toàn bộ cấu hình, lưu phương án mới có cha. Nếu người bán chọn hộ rồi yêu cầu sửa ngay, lấy phương án được gợi ý làm bản cha. Nếu yêu cầu mơ hồ thì hỏi lại trước khi sửa. Phần người bán đã khóa phải giữ nguyên. Hoàn tác bằng chọn bản cũ. Bỏ phiên không thay đổi nháp.
- **BR-6 · Lưu.** Chỉ chủ shop bấm “Dùng bản này” mới chuyển phương án sang nháp qua cùng use case với chỉnh tay. Kiểm lại quyền, shop, phiên, phiên bản nền và nội dung. Nháp đã đổi ở tab khác trả `409 STALE_DRAFT`. Cho xem khác biệt và tạo phiên mới trên nền mới, không tự ghi đè. Chuyển sang sửa tay một phương án cần xác nhận lưu nháp trước.
- **BR-7 · Tác vụ.** Mỗi phiên có một lượt đang chạy, khóa khi nhận yêu cầu. Có thể đóng tab và mở lại, hủy lượt, thử lại có giới hạn hoặc chuyển thủ công. Đến muộn sau hủy, đổi quyền hoặc hết hạn thì bỏ kết quả. Thử lại do mất mạng với cùng khóa và cùng nội dung chỉ trả lượt cũ. Lỗi thực sự muốn chạy lại dùng khóa mới và trừ hạn mức mới.

```text
Phiên      open → applied | discarded | expired
Lượt       queued → running → succeeded | failed | cancelled
           queued → cancelled
Phương án  bộ 3 ban đầu → chọn một → 0..n lần chỉnh, mỗi lần tạo 1 phương án con
Trang thật chỉ đổi qua thao tác xuất bản riêng ở PL-04
```

## 4. API dự kiến

Các lệnh đã có theo [hợp đồng 024](../../../specs/024-store-assistant/contracts/store-assistant-http.md) và [hợp đồng áp phương án](../../../specs/025-assistant-studio/contracts/apply-http.md). Bản chạy thật khác bảng dưới ở bốn điểm: `apply` trả 200, mở phiên là đã gửi lượt đầu và trả 202, phương án kèm luôn cấu hình nên không có đường `preview`, phiên quá hạn trả 404.

Base `/api/v1`. `B = /stores/:storeId/design-sessions`. Các lệnh tạo và lưu dùng `Idempotency-Key` theo [quy ước đích](../architecture.md). ID là chuỗi. Chỉ cho chủ shop mở phiên của chính mình.

| Lệnh | Dữ liệu cần thiết | Kết quả |
| --- | --- | --- |
| `POST /store-intake` | `description` | Gợi ý thông tin đăng ký hoặc câu hỏi, không ghi shop. Giới hạn theo account và IP. |
| `POST B` | `baseRevisionId, brief, preferences` | 201 với `sessionId, expiresAt` và phiên bản nền do server kiểm |
| `POST B/:id/runs` | `kind=options` hoặc `kind=refine, parentCandidateId, instruction, lockedPaths` | 202 với `runId, status`. Lệnh refine chỉ nhận cha cùng phiên. |
| `GET B/:id` | Không gửi lịch sử do client tự dựng | Trạng thái, lượt, lý do, danh sách phương án và cờ gợi ý để tiếp tục |
| `GET B/:id/candidates/:candidateId/preview` | Khổ màn hình do UI chọn | Cấu hình, nguồn dữ liệu thật/mẫu, thay đổi so với cha. Private, không cache chung. |
| `POST B/:id/runs/:runId/cancel` | ID lượt | Hủy đúng lượt còn chạy, kết quả đến trễ bị chặn |
| `POST B/:id/apply` | `candidateId, expectedVersion` | 201 với `draftRevisionId, version`. Cùng giao dịch đổi phiên thành `applied`. |
| `POST B/:id/discard` | ID phiên | Hủy lượt còn chạy, đóng phiên, giữ nháp và bản live |

Ví dụ **một** phương án đã được API kiểm và chuẩn hóa trong bộ ba, rút gọn phần hiển thị. Mọi định danh và đường dẫn do server cấp hoặc đối chiếu. `config` theo [hợp đồng phiên bản 2](../../../specs/011-storefront-contract/contracts/storefront-config.md).

```json
{
  "candidateId": "231",
  "title": "Vừa căn hộ",
  "recommended": true,
  "reason": "Ưu tiên bề ngang vì khách ở căn hộ nhỏ.",
  "tradeoff": "Cần đo chiều rộng từng món.",
  "config": {
    "schemaVersion": 2,
    "palette": "cream",
    "fontPair": "book",
    "home": [
      { "type": "hero", "style": "plain", "title": "Vừa vặn từng mét vuông" },
      { "type": "finder", "title": "Nhà bạn còn bao nhiêu chỗ?", "field": "widthCm" },
      { "type": "products", "title": "Có sẵn hôm nay", "source": "available", "limit": 8 }
    ],
    "listing": { "layout": "wide", "facets": ["widthCm", "room", "material"] },
    "detail": { "layout": "specsFirst" }
  }
}
```

## 5. Ranh giới, chi phí và lỗi

- Các công cụ chỉ đọc do API cấp gồm danh sách mẫu tương thích, lược đồ khối và tập tham chiếu ảnh/danh mục/sản phẩm của shop. Không cho agent gọi SQL, mở URL, chạy script hoặc thao tác quyền, giá, tồn, chính sách hay thanh toán. Nội dung do chủ shop nhập là dữ liệu. Từ chối trường lạ, HTML, đường dẫn ngoài, tuyên bố giao dịch không có nguồn và tham chiếu chéo.
- Chỉ gửi tóm tắt yêu cầu đã lọc, cấu hình và dữ liệu mô tả tối thiểu. Không gửi hồ sơ khách, đơn, bí mật hay nội dung chat mua hàng. Hiển thị thông báo xử lý AI trước khi gửi. Đề xuất giữ phiên và phương án tối đa 7 ngày, xóa sớm khi bỏ, giữ riêng bản nháp đã chấp nhận và nhật ký kỹ thuật tối thiểu.
- Đề xuất tối đa 5 lượt tiếp nhận/tài khoản/giờ, 10 lượt thiết kế/shop/ngày, một tác vụ đồng thời/shop, 45 giây/lượt tính cả tối đa một lần sửa đầu ra lỗi. Toàn lượt ≤ 8.000 token đầu vào và 4.000 đầu ra cộng dồn. Giữ chỗ ngân sách trước khi chạy, không tự lặp vô hạn. Hết hạn mức trả 429 kèm thời điểm thử lại. Lỗi provider trả trạng thái thất bại có mã chung, giữ bản trước.
- Khi AI tắt, hết hạn mức hoặc không tạo được bộ hợp lệ, cho dùng ba bố cục có sẵn theo ngành và tiếp tục thủ công. Ghi rõ “Mẫu có sẵn”. Không trình bày kết quả dự phòng là do AI vừa tạo.

## 6. Nghiệm thu

| Mã | Tình huống | Kỳ vọng |
| --- | --- | --- |
| AI1 | Người bán chưa có shop nói “Bán bàn gỗ cho căn hộ nhỏ, chọn giúp tôi” | Gợi ý nội thất, xác nhận thông tin, xem ngay bản khuyến nghị và hai hướng khác. Không vào thư viện chọn mẫu. |
| AI2 | Chưa có hàng, mở cả ba trang và đổi khổ màn hình | Có dữ liệu mẫu gắn nhãn, không phát sinh SKU, click mua bị chặn, không xuất bản được. |
| AI3 | Chọn B, sửa “giữ màu, đưa thông số lên đầu”, rồi quay lại | Chỉ chi tiết thay đổi. Bản B còn nguyên. Chọn lại không tăng chi phí mô hình. |
| AI4 | Người bán bỏ phiên, yêu cầu đăng bằng chat, hoặc lưu phương án khi bản live là R1 | R1 vẫn hiển thị đến khi chủ shop bấm xuất bản một nháp hợp lệ. |
| AI5 | Hai tab cùng sửa, retry apply, trả kết quả muộn | Tối đa một nháp mỗi lần áp dụng hợp lệ. Phiên cũ báo xung đột, không mất chỉnh sửa. |
| AI6 | Trả sai cấu hình, ID shop khác, lệnh vượt quyền, hết quota, timeout | Không rò dữ liệu, không thay trang, có hướng sửa tay. Lượt lỗi có mã truy vết. |
| AI7 | Shop B thử mở preview của A hoặc quản lý chi nhánh thử apply | Từ chối, không trả nội dung hoặc đường dẫn riêng. |
| AI8 | Mất kết nối sau khi tạo lượt, đóng tab và mở lại | Đọc lại đúng phiên, không nhân lượt. Hủy trong khi đang chạy thì không nhận kết quả muộn. |
| AI9 | Chủ shop nói “tôi bán giày dép, quần áo và điện thoại cùng cửa hàng” | Đề xuất `general`, ba hướng, một nháp, một shop. Mỗi nhóm ra đúng thuộc tính. Không nhân thêm shop khi đổi nhóm. |

Cần review hạn mức, thời gian giữ phiên và chi phí trần trước khi thử bằng mô hình thực. Bộ test dùng provider giả lập và hợp đồng cố định.
