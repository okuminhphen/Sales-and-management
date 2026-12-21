# ADR-0003 — Tách shop, hồ sơ ngành và phiên bản trang bán hàng

## Trạng thái

Proposed — 2026-12-18. Chờ review. [ADR-0002](0002-database-v2-fresh-cutover.md) vẫn mô tả runtime V2 hiện hành.

## Bối cảnh

HappyShop cần phục vụ nhiều chủ shop, mỗi shop có thể có nhiều điểm bán. Cùng một tài khoản có thể mua ở nhiều nơi. Có bốn giải pháp gồm thời trang & phụ kiện, điện tử, nội thất và tổng hợp. Một shop có thể bán nhiều loại sản phẩm. Người bán có thể nhờ agent tạo trang và muốn xem trước khi công khai.

## Quyết định đề xuất

1. Dùng mô hình nhiều shop trong cùng schema PostgreSQL ([ADR-0004](0004-postgresql.md)) với store_id, FK ghép và kiểm quyền theo shop. Giữ branch là địa điểm vận hành. Tách quyền nền tảng khỏi quyền chủ shop.
2. Tách hồ sơ ngành, mẫu đã đánh phiên bản và cấu hình riêng của từng shop. Dùng SKU theo tổ hợp có giá tùy chọn. Dữ liệu hàng hóa độc lập với giao diện.
3. Dùng chung trình dựng cho chỉnh tay, xem thử AI và live. Agent đưa đề xuất có cấu trúc. Người bán lưu vào nháp và chủ động xuất bản. Tách phiên thiết kế khỏi chatbot người mua.
4. Giữ các runtime hiện có, đưa tác vụ tạo phương án vào worker. Dùng lộ trình chuyển đổi có đối soát lịch sử thay vì tái sử dụng quy trình reset local của ADR-0002.

5. Tách landing tĩnh ra host và vòng phát hành độc lập. Gắn hồ sơ thuộc tính vào danh mục để một shop tổng hợp bán nhiều nhóm sản phẩm. Mọi shop giữ chức năng bán lẻ online hiện có và cấu hình nhận tiền riêng.

## Phương án đã cân nhắc

| Phương án | Lợi ích | Lý do chưa chọn |
| --- | --- | --- |
| Mỗi shop một DB và một deployment | Cô lập hạ tầng rõ | Vận hành, migration và cập nhật mẫu tăng theo số shop. Có thể xét lại cho khách cần hạ tầng riêng. |
| Mỗi shop là một branch V2 | Ít thay đổi ban đầu | Catalog, giỏ và quyền global vẫn chung. Không biểu diễn được nhiều chi nhánh trong một shop. |
| Tách codebase theo ngành | Linh hoạt trình bày | Sửa thanh toán, kho và phân quyền phải lặp lại. |
| Agent sinh trang bằng mã tùy ý | Ít giới hạn về bố cục | Khó kiểm quyền, kiểm thử giao dịch, chỉnh tay, nâng cấp và rollback nhất quán. |

## Hệ quả

Phải kiểm tra mọi truy vấn, cache, job và read model theo shop trước khi mở rộng. FK ghép tăng chi phí index. Mẫu cũ cần chính sách hỗ trợ. Agent bị giới hạn bởi thư viện khối, vì vậy khối mới phải có schema, renderer và test trước khi được đề xuất. Đánh giá lại quyết định khi cần phân vùng theo khách lớn, khi cần giao dịch khác mô hình SKU, hoặc khi tỷ lệ từ bỏ do thiếu linh hoạt tăng cao.

Chi tiết nằm ở [kiến trúc](../platform/architecture.md), [mô hình dữ liệu](../platform/database.md) và [kế hoạch](../platform/plan.md).
