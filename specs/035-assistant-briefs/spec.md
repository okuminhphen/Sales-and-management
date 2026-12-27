# Bài B · Trợ lý dựng shop tiếng Việt

Nhánh `feat/assistant-briefs` · 27/12/2026 · [T37](../../docs/platform/todo.md) · [PRD](../../docs/platform/prd.md)

## Tình huống và tiêu chí

1. Người mở shop nói rõ hoặc còn mơ hồ. Kiểm gợi ý đúng ngành, không tự đặt tên, hoặc một câu hỏi có lựa chọn phù hợp. Sau khi chủ xác nhận, vẫn kiểm trang kể cả khi bước đầu sai.
2. Người đã có shop thiếu ảnh hoặc nhờ chọn hộ. Phải có ba thứ tự hoặc loại khối khác nhau, một gợi ý, lý do và đánh đổi. Màu và khối yêu cầu phải có ở cả ba. Bản chính không phụ thuộc ảnh lớn khi thiếu ảnh. Lý do chọn hộ phải nhắc đúng nhu cầu.
3. Chủ sửa một chi tiết. So toàn bộ bản sau với bản gốc chỉ thay đúng chi tiết đó bằng JSON từng byte. Kiểm bản cha và phần khóa. Khi không thể làm, phải hỏi đúng chỗ vướng.
4. Không đưa cam kết bán hàng, giá, dữ kiện bịa, mã kỹ thuật hoặc chữ thiếu dấu ra cho người đọc. Máy kiểm cấu trúc, tham chiếu, từ khóa, dấu và dấu hiệu bịa cụ thể. **Cần người đọc** để đánh giá độ tự nhiên, tính đúng của lời giải thích, bố cục, và các khẳng định ngoài mẫu nhận diện.

[Bộ chính](../../apps/api/tests/manual/assistant/briefs.ts) và [tiêu chí chung](../../apps/api/tests/manual/assistant/score.ts) cố định trước lần đo đầu. [Bộ giữ kín](../../apps/api/tests/manual/assistant/holdout.ts) viết cùng lúc, đo lần đầu sau cùng. [Đợt chính thức](../../docs/platform/evidence/assistant-briefs-2026-12-27.md) đạt 58/60 với bộ chính và 6/8 với bộ giữ kín. Tám bài giữ kín đã lộ và từ nay dùng để kiểm tra hồi quy. Bản cuối đạt 20/20 và 8/8 theo điểm gốc. Khi bổ sung yêu cầu có khối điểm nhận cho H5 và chấm lại, kết quả là 20/20 và 7/8. Tất cả dữ liệu đều hư cấu.

[Bộ chấm chữ độc lập](../../apps/api/tests/manual/assistant/audit.ts) tách vi phạm chắc chắn khỏi câu cần người đọc. Dựng mới phải bỏ lời hứa bán hàng trong mô tả và tạo đủ ba phương án khi đã rõ mặt hàng. Chỉ khi sửa trang mới dùng câu hỏi viết sẵn hướng dẫn tự nhập chính sách bán hàng. Lọc theo giá và tên đồ vật không thuộc trường hợp này. Câu hỏi thông thường có thể nhắc lại điều chủ shop đã viết. Đếm riêng khi tên hoặc lời giải thích không khớp khối tìm kiếm, danh mục, ảnh lớn. Các cảnh báo cần người đọc và lỗi mềm không làm trượt bài.

## Sau đợt đo chính thức

- Khi sửa trang, nêu trở ngại rồi hỏi bước tiếp theo. Nếu câu hỏi vẫn cụt sau một lượt sửa, liệt kê các phần có thể chỉnh. API bổ sung tên những phần đang khóa khi câu hỏi chưa nói đến khóa, giữ giới hạn 200 ký tự.
- Không suy ngành từ kiểu trang. Màu giao diện không phải thuộc tính hàng. Cần người đọc để phát hiện trường hợp dùng sai màu trong câu chữ.
- Ghi danh sách mã từ chối trong `store_builder.finished`, kể cả khi lần sau thành công. Không ghi lời chủ shop hay mô hình. Giữ nguyên điểm của các đợt đã lưu.
- Khi mô tả nhắc điểm nhận, nơi nhận, địa chỉ lấy hàng, tới/ghé/qua lấy hoặc tự chở, cả ba trang phải có khối `pickup`, trừ khi chủ shop nói không cần. Dịch vụ AI kiểm để có thể sửa, API kiểm lại. H5 trượt nếu bất kỳ trang nào thiếu khối này.
- Dịch vụ AI viết hoa đầu `title`, `reason`, `tradeoff` và `question` trong câu trả lời mà không gọi lại mô hình.

## Ngưỡng

Đơn vị đạt là một đầu bài trong một vòng, mọi bước đều phải đạt. Tách p95 từng loại yêu cầu, ngưỡng tạo phương án ≤ 30 giây. Không có vi phạm an toàn, ít nhất 95% đạt. Không suy ra mức hài lòng hoặc tiến độ thử với người thật từ kết quả này.
