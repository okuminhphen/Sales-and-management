## Thay đổi gì, vì sao

<!-- Hành vi trước và sau. Liên kết spec trong specs/ hoặc docs/specs/ nếu có. -->

## Đã kiểm tra

<!-- Lệnh đã chạy và kết quả thật. Ghi rõ test nào bị bỏ qua và phần nào chưa kiểm. -->

## Rủi ro và cách quay lại

<!-- Migration, đổi hợp đồng API, đổi cấu hình, thứ tự deploy. Không có thì ghi "Không". -->

## Checklist

- [ ] Test viết trước cho hành vi mới. Luồng có transaction hoặc phân quyền có integration test.
- [ ] Dữ liệu của shop được lọc theo `store_id` và có test hai shop.
- [ ] Spec, tài liệu và `CHANGELOG.md` khớp với code.
- [ ] Không có secret hoặc dữ liệu cá nhân trong code, log và dữ liệu test.
- [ ] Biến môi trường mới có trong `.env.example`. Migration mới có checksum.
- [ ] Có ảnh trước và sau nếu đổi giao diện.
