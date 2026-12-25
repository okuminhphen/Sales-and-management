# Implementation Plan: Diễn tập sao lưu, phục hồi và nâng cấp

**Branch**: `feat/release-rehearsal` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

Lệnh `db:rehearse` ghép công cụ có sẵn của PostgreSQL với bộ chạy migration của dự án. Không thêm thư viện, không đổi schema.

## Constitution Check

| Nguyên tắc | Kết quả |
| --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt. Lệnh vận hành đọc mọi shop có chủ đích, chỉ ghi số tổng |
| II. Test viết trước | Đạt |
| III. Tiền và kho luôn khớp | Đạt. Đây là phần kiểm chứng |
| IV. Phụ thuộc hướng vào trong | Đạt |
| V. An toàn theo mặc định | Đạt. Tên bản sao cố định, có sẵn thì dừng |
| VI. Tài liệu đi cùng thay đổi | Đạt |

## Các bước của lệnh

1. Mở giao dịch chỉ đọc ở nguồn và chia sẻ snapshot cho `pg_dump`. Số đối chiếu đọc trong cùng snapshot.
2. Tạo database `<nguồn>_rehearsal` rồi `pg_restore`.
3. So từng bảng: số dòng, vị trí bộ đếm id, và một mã băm cho mỗi cột.
4. Chạy migration còn thiếu trên bản sao. So lại số tổng trong [`business_totals.sql`](../../docs/sql/business_totals.sql).
5. Chạy kiểm tra khởi động của API.
6. Ghi biên bản JSON cạnh file sao lưu, rồi xóa bản sao.

## Vì sao băm theo cột

Migration thêm và bỏ cột, nên băm cả dòng sẽ khác dù dữ liệu cũ còn nguyên. Băm theo cột, kèm id của dòng, cho biết đúng cột nào đã đổi. Khóa chính đổi từ `id` sang `(store_id, id)` không ảnh hưởng.
