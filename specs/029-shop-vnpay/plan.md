# Implementation Plan: VNPay riêng của từng shop

**Branch**: `feat/shop-vnpay` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

Một cổng `ShopGateways` trả lời hai câu: shop này nhận tiền bằng cấu hình nào, và khoản này đã ký bằng cấu hình nào. Mọi chỗ ký hoặc kiểm VNPay đi qua cổng đó, không đọc biến môi trường trực tiếp nữa.

## Technical Context

Express, Zod, PostgreSQL 17, React 19, `node:crypto` (AES-256-GCM). Không thêm thư viện.

**Schema revision 15**: bảng `store_payment_configs`, cột `payments.payment_config_id`, bỏ cột `stores.vnpay_binding_ref` chưa từng dùng.

**Biến môi trường**: thêm `PAYMENT_CONFIG_KEY` và `VNP_API_URL`. `VNP_TMN_CODE` và `VNP_HASH_SECRET` không còn bắt buộc, nhưng phải có cả hai hoặc không có cái nào.

## Constitution Check

| Nguyên tắc | Kết quả |
| --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt. FK ghép shop, khóa mã hóa gắn với shop |
| II. Test viết trước | Đạt |
| III. Tiền và kho luôn khớp | Đạt. Khoản cũ kiểm bằng khóa cũ |
| IV. Phụ thuộc hướng vào trong | Đạt |
| V. An toàn theo mặc định | Đạt. Chưa kiểm được thì không bật |
| VI. Tài liệu đi cùng thay đổi | Đạt |

## Dữ liệu

`store_payment_configs`: `store_id`, `id`, `tmn_code`, `secret_ciphertext`, `is_active`, `created_by_account_id`, `verified_at`, `retired_at`, `created_at`, `updated_at`. Khóa chính `(store_id, id)`. Unique `store_id` với dòng đang dùng. Không xóa dòng.

`payments.payment_config_id` tham chiếu `(store_id, id)`. NULL là tiền mặt hoặc khoản ký bằng khóa trong biến môi trường.

## Hợp đồng

Dưới `/api/v1/stores/:storeId`. HappyShop gọi không kèm `/stores/:storeId`. Cần `payment.manage.global` trong shop.

| Đường | Body | Kết quả |
| --- | --- | --- |
| `GET /payment-config/vnpay` | | `{ "data": { "available": true, "source": "shop", "tmnCode": "ABCD1234", "verifiedAt": "…", "ipnUrl": "…" } }` |
| `PUT /payment-config/vnpay` | `{ "tmnCode": "ABCD1234", "hashSecret": "…" }` | như trên, sau khi VNPay xác nhận |
| `DELETE /payment-config/vnpay` | | như trên, `source` là `null`, hoặc `platform` với HappyShop |

| Lỗi | Khi nào |
| --- | --- |
| 400 `INVALID_INPUT` | Sai dạng |
| 403 `FORBIDDEN` | Không có quyền trong shop |
| 422 `VNPAY_REJECTED` | VNPay không nhận mã kết nối hoặc khóa |
| 429 `RATE_LIMITED` | Quá 10 lần trong một giờ |
| 503 `VNPAY_UNREACHABLE` | Không hỏi được VNPay |
| 503 `PAYMENT_CONFIG_DISABLED` | Máy chủ chưa đặt `PAYMENT_CONFIG_KEY` |

`GET /payment-capabilities` trả `vnPayEnabled` theo shop của địa chỉ.

## Lựa chọn

- **Xác nhận bằng truy vấn giao dịch.** Hỏi VNPay về một giao dịch không tồn tại. Trả 91 nghĩa là mã và khóa đúng, 02 hoặc 97 nghĩa là sai. Không cần khoản thu thật.
- **Một địa chỉ IPN cho mọi shop.** Mã khoản là duy nhất toàn hệ thống. API tìm khoản, lấy khóa của khoản rồi mới kiểm chữ ký. Chưa kiểm xong thì chỉ đọc.
- **Không gọi VNPay trong giao dịch cơ sở dữ liệu.** Hỏi trước, ghi sau.
