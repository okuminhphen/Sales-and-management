# Implementation Plan: Chọn phương án của trợ lý trong Studio

**Branch**: `feat/assistant-studio` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

API thêm lệnh áp phương án và đường mở lại phiên. Studio có màn hình trợ lý mới, dùng khung xem thử là trang thật. Khi shop chưa có hàng, khung đó tự dùng hàng minh họa.

## Constitution Check

| Nguyên tắc | Đánh giá |
| --- | --- |
| I. Một shop cho mỗi dữ liệu | Đạt. Phương án, phiên và nháp cùng shop, có khóa ngoại ghép |
| II. Kiểm chứng trước | Đạt. Test tích hợp cho áp, trùng lệnh và hai tab. Test giao diện cho mọi trạng thái |
| III. Lỗi không làm hỏng dữ liệu | Đạt. Áp cùng giao dịch với đổi trạng thái phiên |
| IV. Dữ liệu ngoài không đáng tin | Đạt. Kiểm lại cả trang và tham chiếu lúc áp |
| V. Đơn giản | Đạt. Dùng lại `change()` của kho nháp và khung xem thử, bỏ bản vẽ mẫu riêng |

## Decisions

- **Áp đi qua cùng lệnh đổi nháp.** `StudioRepository` có sẵn khóa, phiên bản, chống trùng và nhật ký. Thêm một hành động, không viết đường ghi thứ hai.
- **Hàng minh họa nằm ở lớp đọc hàng của web.** Trang danh sách, chi tiết và mọi khối đều đọc qua một chỗ, nên cả ba trang có dữ liệu mà không khối nào phải biết. Thay `SamplePreview`, vốn vẽ một trang riêng không giống trang thật.
- **Mở lại phiên bằng server.** Không lưu mã phiên trong trình duyệt, vì đóng tab là mất.
- **Phiên cũ không áp lên nháp mới.** Chủ shop mở phiên mới trên nháp mới, đúng BR-6.
