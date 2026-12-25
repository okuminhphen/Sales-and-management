# Implementation Plan: Nghiệm thu hai shop và chuẩn bị vận hành

**Branch**: `feat/release-acceptance` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

Một test nghiệm thu qua HTTP, một lệnh kiểm tra cho người trực, một bộ thử tải viết bằng Node. Không thêm thư viện. Thử tải tìm ra một truy vấn đọc dữ liệu của mọi shop, nên có thêm migration 0021 cho một chỉ mục.

## Constitution Check

| Nguyên tắc | Kết quả |
| --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt. `ops:check` đếm trên mọi shop có chủ đích |
| II. Test viết trước | Đạt |
| III. Tiền và kho luôn khớp | Đạt. Đây là phần kiểm chứng |
| IV. Phụ thuộc hướng vào trong | Đạt |
| V. An toàn theo mặc định | Đạt |
| VI. Tài liệu đi cùng thay đổi | Đạt |

## Quyết định

- **Cảnh báo bằng lệnh, không bằng worker.** Worker đã chết thì không tự báo được. Lệnh dùng chung [`open_exceptions.sql`](../../docs/sql/open_exceptions.sql) với buổi diễn tập, nên hai nơi không lệch nhau. Bộ lập lịch của máy chủ chạy lệnh mỗi 5 phút.
- **Thử tải viết bằng `fetch` của Node.** Đủ để tìm truy vấn chậm và lỗi khóa. Không thêm công cụ phải cài.
