# Implementation Plan: Kết nối realtime trong một shop

**Branch**: `feat/store-scope-realtime` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

Kết nối Socket.IO phân giải quyền theo shop ngay lúc bắt tay. Phòng có tên shop. Mỗi 30 giây máy chủ kiểm lại và ngắt kết nối mất quyền.
Web tự nối lại hoặc báo cho khách. Không đổi schema và API HTTP.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, React 19

**Primary Dependencies**: Socket.IO 4.8, `@socket.io/redis-adapter`

**Storage**: PostgreSQL 17 (đọc quyền), Redis (chuyển tin giữa các replica)

**Testing**: Vitest, PostgreSQL thật trên database `_test`, client `socket.io-client` thật. Thử tay với hai API replica và Redis

**Target Platform**: Container Linux, trình duyệt

**Project Type**: `apps/api` và `apps/web` trong monorepo

**Performance Goals**: Một lượt đọc quyền cho mỗi tài khoản đang mở trong 30 giây, chạy lần lượt

**Constraints**: Web bản cũ vẫn kết nối được với API mới

**Scale/Scope**: 1 file máy chủ, 1 component web

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. Phòng, quyền và truy vấn đều theo shop |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Không liên quan | Không liên quan |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Service chỉ đưa shop cho hàm phát tin, không biết Socket.IO |
| V. An toàn theo mặc định | Đạt | Đạt. Sai shop hoặc không đọc được quyền thì từ chối kết nối mới |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/socket-v2.ts                                               bắt tay, phòng, kiểm định kỳ
apps/api/src/modules/communication-ai/application/conversation-message-v2.service.ts   phát tin kèm shop
apps/web/src/components/ChatRealTime/ChatRealTime.tsx                   nối lại, thông báo
```

**Structure Decision**: Giữ một file `socket-v2.ts`. Không có `data-model.md` vì không thêm dữ liệu.

## Complexity Tracking

Không có vi phạm cần giải trình.
