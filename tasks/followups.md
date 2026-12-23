# Follow-up không chặn Database V2 cutover

## Resend Email và OTP

- [ ] Chạy OTP concurrency/infrastructure suite với Redis thật và database `_test`; suite không được skip.
- [ ] Kiểm chứng live delivery Resend tới recipient test được người dùng cấu hình rõ ràng; không gửi
  email thật tới địa chỉ tùy ý và không ghi recipient/secret vào source hoặc log.

Hai mục này được chuyển từ plan OTP ngày 2026-09-23 theo phê duyệt của người dùng. Chúng không
chặn Database V2 compatibility-first nhưng vẫn phải hoàn thành trước khi tuyên bố email production-ready.

## Dependency security debt

Cập nhật 2026-12-23. `npm audit --omit=dev` giảm từ 20 gói (1 critical, 9 high) còn 4 gói. Advisory mới của `axios` và
`domutils` (qua `resend` 4) công bố ngày 2026-12-23 đã được vá. Hai advisory
`cloudinary` và `multer-storage-cloudinary` ghi ngày 2026-09-23 không còn trong kết quả. CI chạy
`npm audit` ở job `dependency-audit`.

- [ ] Nâng `react-router-dom` 6 lên 7 (1 high, 1 moderate). Có advisory open redirect qua `<Link>` và
  `useNavigate`. Đây là breaking change nên cần test lại điều hướng. Xong thì đổi mức audit của Web
  trong CI từ `critical` sang `high`.
- [ ] Theo dõi `sequelize`/`uuid` (2 moderate). Lỗi nằm ở UUID v3, v5, v6, còn Sequelize chỉ gọi v1 và v4.
  Không chạy `npm audit fix --force`: lệnh này hạ Sequelize về bản 3.
- [ ] Nâng `vitest` 3 lên 5 và `jsdom` 26 lên 29 trở lên. Advisory (2 critical, 2 high, 1 moderate) chỉ nằm trong công cụ
  test, không vào bản chạy.
- [ ] Bỏ override `semver` của `@rushstack/node-core-library` trong `package.json` khi `umzug` phát hành
  bản không còn ghim `semver` cũ.

`@dbml/core@10.1.1` và `@dbml/parse@10.1.1` được thêm ở T02 không xuất hiện trong advisory report.
