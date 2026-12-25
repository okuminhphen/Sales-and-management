# Research: Chốt biểu mẫu hàng và cấu hình trang

## R1. Cấu hình có khối là phiên bản 2

- **Decision**: `schemaVersion: 2`. Phiên bản 1 giữ nguyên nghĩa. Có hàm chuyển 1 → 2.
- **Rationale**: Phiên bản 1 (`headline`, `layout`, `palette`) đã nằm trong database và các revision không sửa được. `studio-m1a.md` đã quy định không diễn giải
  lại phiên bản 1. Ví dụ trong `store-builder.md` ghi số 1 vì được viết trước khi M1a chạy.
- **Alternatives considered**: Mở rộng phiên bản 1 bằng trường tùy chọn: một con số có hai nghĩa, và bản cũ sẽ hiển thị khác đi mà không ai hay.

## R2. Khai báo loại hàng trong code

- **Decision**: 18 loại là dữ liệu trong module `catalog`. Bộ kiểm, danh sách bộ lọc và khối dùng được đều suy ra từ đó.
- **Rationale**: Thêm loại hàng chỉ là thêm khai báo (C5 của [industry-catalog](../../docs/platform/specs/industry-catalog.md)). Nơi lưu trong `industry_profiles`
  do T12 quyết định khi có bảng cần dùng.
- **Alternatives considered**: JSON Schema trong `contracts/` làm nguồn chung: cần thêm thư viện ở ba ứng dụng, và không diễn đạt được "SKU chọn đúng một giá trị
  cho mỗi lựa chọn đã khai báo". Dự án đã dùng cách file mẫu chung cho [chatbot](../../docs/ai/ag01-contracts.md).

## R3. Loại hàng thay cho `deviceType`

- **Decision**: Bỏ thuộc tính `deviceType` trong bản thiết kế cũ. `productKind` là nguồn duy nhất.
- **Rationale**: Hai trường cùng nói "đây là điện thoại" có thể mâu thuẫn.

## R4. Đơn vị nằm trong tên ô

- **Decision**: Hàng đóng gói dùng ba lựa chọn `weightG`, `volumeMl`, `pieceCount`, cần ít nhất một. Không có ô "đơn vị" riêng.
- **Rationale**: Giống `widthCm`, `ramGb`. So sánh và lọc luôn cùng đơn vị. Nước 500 ml lốc 6 chai là hai lựa chọn đi cùng nhau. 1 kg lưu là 1000, màn hình tự rút gọn.
- **Alternatives considered**: `packSize` kèm `packUnit`: lọc 250 trả cả 250 g lẫn 250 ml.

## R5. Phân loại dùng mã, tên lựa chọn dùng chữ

- **Decision**: Phòng và chất liệu chọn từ danh sách có mã cố định, có mục "Khác". Màu, cỡ, hoàn thiện, thương hiệu là chữ của chủ shop, so sánh không phân biệt hoa thường.
- **Rationale**: Lọc chỉ diễn ra trong một shop nên chữ của chính chủ shop đủ nhất quán. Bắt chọn màu từ danh sách thì mất tên như "Kem vani".

## R6. RAM không tạo SKU

- **Decision**: `ramGb` là thông tin chung của sản phẩm. Máy 8 GB và 12 GB là hai sản phẩm.
- **Rationale**: Đúng bản thiết kế, và giống quy tắc kích thước nội thất. Nếu người bán thấy phiền khi thử nghiệm thì mở thêm lựa chọn ở phiên bản hồ sơ sau.

## R7. Mẫu nằm trên revision, không nằm trong cấu hình

- **Decision**: Cấu hình không có trường `template`. Ngành và phiên bản mẫu lấy từ `storefront_revisions.template_version_id`.
- **Rationale**: Database đã giữ và có khóa ngoại chặn mẫu khác ngành. Thêm vào cấu hình thì có hai nguồn, và client có thể tự khai ngành khác.

## R8. Một khối tìm theo thông số cho mọi ngành

- **Decision**: Khối `finder` nhận tên thông tin cần tìm (cỡ, bề ngang, hãng). Không làm riêng `widthFinder`, `sizeFinder`.
- **Rationale**: Ngành nào tìm được theo gì đã có trong khai báo loại hàng. Thêm ngành không phải thêm khối.

## R9. Quy tắc nội dung chỉ dành cho AI

- **Decision**: Hợp đồng chung chặn HTML và chỉ cho liên kết tới trang trong shop. Việc chặn "giảm giá", "miễn phí" hay địa chỉ web viết trong câu chữ để cho T19, T22.
- **Rationale**: Chủ shop được tự viết quảng cáo của mình, còn AI thì không được bịa. Chặn ở đây sẽ làm nháp phiên bản 1 đã lưu không chuyển được.

## R10. Thông báo lỗi là mã kèm vị trí

- **Decision**: Lỗi giữ `path` của Zod, quy tắc riêng dùng mã ngắn như `duplicate_choice`. File mẫu chỉ ghi vị trí, không ghi câu chữ của thư viện.
- **Rationale**: Pydantic báo lỗi bằng câu khác nhưng cùng vị trí, nên một file mẫu dùng được cho cả hai.
