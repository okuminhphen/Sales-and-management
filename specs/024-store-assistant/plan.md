# Implementation Plan: Trợ lý dựng cửa hàng, phần máy chủ

**Branch**: `feat/store-assistant` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Dịch vụ AI có hai lệnh nội bộ: tiếp nhận mô tả và đề xuất. API giữ phiên, lượt và phương án trong PostgreSQL. Một worker riêng lấy lượt, gọi AI, kiểm kết quả rồi lưu.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, Python 3.12

**Primary Dependencies**: Không thêm thư viện

**Storage**: PostgreSQL 17, schema revision 13, ba bảng `design_sessions`, `design_runs`, `design_candidates`

**Testing**: Vitest trên PostgreSQL thật, pytest với mô hình giả, cùng một bộ mẫu JSON

**Project Type**: `apps/api`, `apps/ai-service`, `apps/web` (chỉ form tạo shop)

**Constraints**: 45 giây mỗi lượt. Tắt mặc định bằng `STORE_ASSISTANT_ENABLED`

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Khóa chính và khóa ngoại của ba bảng gồm `store_id`. AI chỉ nhận mã nhóm và sản phẩm của shop đó, API kiểm lại khi nhận |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Trợ lý không chạm giá, tồn hay đơn |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Mô hình đứng sau một port |
| V. An toàn theo mặc định | Đạt | Đạt. Khóa dịch vụ bắt buộc, đầu ra của mô hình là dữ liệu không tin cậy |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt |

## Lựa chọn

| Việc | Chọn | Lý do |
| --- | --- | --- |
| Hàng đợi | Chính bảng `design_runs`, worker lấy bằng `FOR UPDATE SKIP LOCKED` | Bản thiết kế cũ đi qua outbox và RabbitMQ. Ở đây trạng thái lượt đã nằm trong bảng, thêm hàng đợi chỉ thêm chỗ để lệch. Cùng cách với worker hết hạn giữ hàng |
| Một lượt mỗi shop | Chỉ mục duy nhất có điều kiện trên `store_id` | Hai yêu cầu cùng lúc không thể cùng lọt |
| Lượt treo | Hạn chót nằm trong hàng, đọc hoặc quét đều chuyển thành thất bại | Đúng cả khi worker không chạy |
| Mở phiên và lượt đầu | Một lệnh | Không có phiên rỗng, chỉ cần một khóa chống trùng |
| Sửa bằng lời | Mô hình trả danh sách thay đổi có loại | Phần không nhắc tới không thể đổi |
| Khóa phần | `palette`, `fontPair`, `home`, `listing`, `detail` | Đủ cho AI3, người dùng hiểu được |
| Dữ liệu xem thử | Trả cả cấu hình trong phiên | Khung xem thử đã nhận cấu hình qua `postMessage`, không cần đường riêng |
| Kết quả chưa rõ | Không gọi lại | Lần gọi có thể đã tốn tiền |

## Project Structure

```text
contracts/store-builder.v1.json                                   mẫu đúng và sai dùng chung
apps/ai-service/app/application/contracts/store_page.py           cấu hình trang
apps/ai-service/app/application/contracts/store_builder.py        yêu cầu và kết quả
apps/ai-service/app/application/store_builder.py                  gọi mô hình, kiểm, sửa một lần
apps/ai-service/app/infrastructure/gemini_store_designer.py       Gemini
apps/ai-service/app/api/store_builder_routes.py                   hai đường nội bộ
apps/api/src/database/v2/migrations/0016-store-assistant.ts       ba bảng
apps/api/src/modules/store-builder/                               phiên, lượt, worker
apps/api/src/workers/run-store-assistant.ts                       tiến trình nền
apps/web/src/pages/StoreStudio/CreateStore.tsx                    gợi ý từ mô tả
```

**Structure Decision**: Module API mới vì `stores` không cần biết tới trợ lý. Hợp đồng ở [contracts/store-assistant-http.md](contracts/store-assistant-http.md).

## Complexity Tracking

Không có ngoại lệ.
