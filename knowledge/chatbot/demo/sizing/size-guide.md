---
document_id: happyshop-demo-sizing-guide
version: 0.1.0
status: demo
synthetic: true
language: vi
topic: sizing
created_at: 2026-10-20
effective_from: null
effective_until: null
---

# Hướng dẫn chọn size — dữ liệu giả lập

Tài liệu và bảng số liệu đi kèm là dữ liệu hư cấu để thử chatbot. Không có số đo thử mặc, nguồn nhà cung cấp hoặc bảo đảm vừa người thật.

## Phạm vi bảng mẫu [SIZE-SCOPE]

Bảng `demo-unisex-regular-top-v1` chỉ áp dụng trong demo cho áo thun unisex người lớn, form regular, mã sản phẩm hư cấu `demo-tee-regular-001`. Không áp dụng cho trẻ em, quần, váy, form slim/oversize, áo khoác hoặc mọi sản phẩm chỉ vì cùng nhãn S/M/L/XL.

Chưa liên kết bảng với sản phẩm thật trong MySQL. Khi khách hỏi về một sản phẩm thật chưa có mapping bảng size, phải nói chưa có bảng áp dụng; không dùng bảng demo như bảng chung của shop.

## Bảng chiều cao và cân nặng giả lập [SIZE-TABLE]

Nguồn số liệu chuẩn cho demo là `size-charts.json`, chart `demo-unisex-regular-top-v1`, phiên bản `0.1.0`. Bảng bên dưới là bản trình bày cùng số liệu; khi sửa phải đồng bộ hai file.

| Size demo | Chiều cao (cm) | Cân nặng (kg) |
| --- | --- | --- |
| S | 150–165 | 40–50 |
| M | 160–172 | 50–60 |
| L | 165–178 | 60–70 |
| XL | 170–185 | 70–80 |

Cả hai điều kiện chiều cao VÀ cân nặng phải đồng thời đúng. Các đầu mút đều được tính vào khoảng; khoảng chồng nhau có chủ đích để thử tình huống cần làm rõ. Không làm tròn số đo để ép vào một size và không ngoại suy ra XXL hoặc size trẻ em.

## Cách hỏi và chuẩn hóa thông tin [SIZE-INPUT]

Trong demo, xác định sản phẩm/bảng đang áp dụng trước. Nếu chưa biết chiều cao hoặc cân nặng thì hỏi phần còn thiếu, ưu tiên một câu hỏi ngắn. Chuẩn hóa `1m68` thành `168 cm`, `60kg` thành `60 kg`; thông tin như `168 60` chưa rõ đơn vị thì cần xác nhận.

Không bắt khách khai tuổi, số điện thoại hoặc lưu chiều cao/cân nặng lâu dài để nhận tư vấn. Số đo là dữ liệu hội thoại cần thiết cho lượt tư vấn; việc lưu vào hồ sơ sau này cần lựa chọn rõ của người dùng.

## Cách chọn kết quả [SIZE-MATCH]

Trong demo, code đối chiếu số với JSON, không dùng vector similarity để quyết định size. Một kết quả: đưa size gợi ý ban đầu kèm hai khoảng đã đối chiếu. Nhiều kết quả: nêu các lựa chọn và hỏi khách thích mặc vừa hay rộng; không tự coi một size là chắc chắn. Nếu câu trả lời vẫn chưa đủ phân biệt, cần số đo trang phục/nhà cung cấp hoặc nhân viên; không tự tạo ngưỡng vòng ngực/eo.

Không có kết quả: nói bảng hiện tại chưa bao phủ cặp số đo, hỏi thêm hoặc chuyển hỗ trợ. Không lấy size gần nhất chỉ dựa cân nặng. Sở thích mặc rộng không tự động tạo ra bằng chứng rằng size lớn hơn chắc chắn vừa.

Ví dụ demo: 168 cm, 60 kg khớp cả M và L; phải làm rõ. 168 cm, 63 kg chỉ khớp L. 180 cm, 55 kg không khớp size nào trong bảng này.

## Kiểm tra size đang bán và tồn kho [SIZE-STOCK]

Size gợi ý từ bảng chưa đồng nghĩa sản phẩm có biến thể đó hoặc còn hàng. Cần tra variant của đúng sản phẩm rồi kiểm tra tồn khả dụng bằng API hiện có. Nếu chưa đọc được tồn, thông báo chưa kiểm tra được; nếu hết size L thì không tự khẳng định M hoặc XL thay thế sẽ vừa.

Không lưu lượng tồn hoặc giá trong bảng hướng dẫn để embedding. Việc thêm giỏ/checkout tiếp tục dùng kiểm tra nghiệp vụ của hệ thống.

## Cách diễn đạt câu trả lời [SIZE-ANSWER]

Trong demo, nói rõ đang đối chiếu bảng giả lập của mẫu áo regular. Mẫu câu một kết quả: “Với 168 cm và 63 kg, bảng demo gợi ý L, tương ứng 165–178 cm và 60–70 kg. Đây là gợi ý thử nghiệm; mình cần kiểm tra size đang bán và tồn trước khi xác nhận có hàng.”

Không nói “chắc chắn vừa”, không suy ra tình trạng sức khỏe hoặc ngoại hình từ chiều cao/cân nặng. Chỉ đưa các thuộc tính có trong bảng; không bịa chất liệu, độ co giãn hoặc số đo cơ thể.
