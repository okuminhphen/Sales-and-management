# Research: Tạo shop có sẵn danh mục theo ngành

## R1. Biểu mẫu hàng gắn vào danh mục ngay từ bây giờ

- **Decision**: Thêm `categories.catalog_profile_id`, bắt buộc, trỏ `industry_profiles`.
- **Rationale**: Chỉ lúc tạo shop mới biết chắc "Giày dép" của shop tổng hợp dùng biểu mẫu thời trang. Để tới T12 thì phải đoán lại theo tên. Cột này đã có trong
  [thiết kế đích](../../docs/platform/target-schema.dbml).
- **Alternatives considered**: Để trống nghĩa là theo giải pháp của shop: mọi nơi đọc phải nhớ quy tắc ngầm. Lưu mã chữ: mất phiên bản của hồ sơ.

## R2. Danh mục gợi ý vẫn nằm trong hồ sơ giải pháp

- **Decision**: Migration đổi `categories` trong manifest từ danh sách tên thành danh sách `{name, profile}`. `GET /industries` vẫn trả danh sách tên.
- **Rationale**: Studio gợi ý và lệnh tạo đọc cùng một chỗ, không thể lệch nhau. Web không phải đổi.
- **Alternatives considered**: Khai báo trong code: phải giữ hai danh sách khớp nhau. Hồ sơ phiên bản 2: phải tạo lại mẫu trang và chuyển shop cũ dù tên nhóm không đổi.

## R3. Mã và địa chỉ của danh mục ban đầu

- **Decision**: Mã `BASE_01`, `BASE_02`… và địa chỉ là tên bỏ dấu, ví dụ `giay-dep`.
- **Rationale**: Danh mục đọc theo thứ tự mã. Mã này giữ thứ tự của Studio và đứng trước nhóm tự thêm (`CAT_…`). Shop còn trống nên địa chỉ không cần đuôi ngẫu nhiên.
- **Giải pháp ngừng nhận shop mới**: Biểu mẫu của nó vẫn dùng cho danh mục trong shop tổng hợp, chỉ không tạo được shop thuộc giải pháp đó.

## R4. Danh sách shop đọc bằng một truy vấn

- **Decision**: Một câu SQL lấy shop sở hữu và shop có hồ sơ nhân viên đang hoạt động kèm vai trò được cấp. Câu SQL đi từ tài khoản ra, không quét mọi shop.
- **Rationale**: Dựng lại toàn bộ quyền cho từng shop tốn nhiều truy vấn chỉ để lấy một nhãn. Test đối chiếu danh sách với cổng khu quản trị để hai quy tắc không lệch.
- **Alternatives considered**: Đọc từ JWT: quyền đã thu hồi vẫn còn hiện.

## R5. Giữ cách chống trùng của M1a

- **Decision**: Không đổi. Khóa tài khoản khi ghi, unique `(owner_account_id, creation_key)`, hash nội dung và unique của `slug`.
- **Rationale**: Đã đúng. Phần này thêm bước ghi danh mục vào cùng giao dịch và thêm test cho từng bước hỏng.
