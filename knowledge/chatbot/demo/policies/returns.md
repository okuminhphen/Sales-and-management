---
document_id: happyshop-demo-returns
version: 0.1.0
status: demo
synthetic: true
language: vi
topic: returns
created_at: 2026-10-20
effective_from: null
effective_until: null
---

# Chính sách đổi trả HappyShop — dữ liệu giả lập

Đây là chính sách hư cấu để phát triển và demo chatbot, không có hiệu lực với đơn hàng thật. Các mốc ngày và điều kiện dưới đây do AI tạo theo yêu cầu giả lập.

## Phạm vi áp dụng [RET-SCOPE]

Trong kịch bản demo, chính sách áp dụng cho quần áo người lớn mua trực tiếp trên website HappyShop. Chưa mô phỏng đồ lót, đồ bơi, sản phẩm cá nhân hóa, đơn mua từ sàn khác hoặc tại cửa hàng. Những trường hợp ngoài phạm vi cần nhân viên hỗ trợ, chatbot không tự suy diễn điều kiện.

Chính sách demo cho phép đổi size khi đáp ứng điều kiện; nhận trả và xem xét hoàn tiền đối với hàng giao sai hoặc lỗi được shop xác nhận. Chính sách demo không hỗ trợ trả chỉ vì đổi ý.

## Thời hạn gửi yêu cầu [RET-WINDOW]

Trong demo, khách gửi yêu cầu đổi size hoặc báo hàng lỗi/giao sai trong 7 ngày dương lịch kể từ khi nhận hàng. Hạn cuối là 23:59:59 ngày nhận hàng cộng 7 ngày, theo múi giờ Asia/Ho_Chi_Minh. Ví dụ nhận ngày 01/10/2026 thì hạn gửi là hết ngày 08/10/2026.

Đây là thời hạn gửi yêu cầu, không phải thời hạn shop phải nhận được hàng gửi lại. Sau khi yêu cầu được chấp nhận, khách gửi hàng trong 3 ngày dương lịch kể từ ngày chấp nhận; hạn cuối được tính theo cùng quy tắc cuối ngày. Quá hạn hoặc chưa rõ thời điểm nhận/chấp nhận thì chuyển nhân viên kiểm tra, không tự bảo đảm quyền đổi trả.

## Điều kiện đổi size [RET-SIZE]

Trong demo, đổi size cần gửi yêu cầu trong 7 ngày dương lịch từ ngày nhận và đáp ứng đồng thời các điều kiện: sản phẩm chưa mặc sử dụng, chưa giặt, còn tem nhãn, không có mùi hoặc hư hỏng do khách, có mã đơn để đối chiếu. Mỗi sản phẩm trong đơn được đổi size tối đa một lần.

Chỉ đổi sang size khác của cùng mẫu, tùy tồn khả dụng khi nhân viên xử lý; không giữ hàng chỉ vì chatbot đã tư vấn. Nếu hết size, nhân viên hỗ trợ phương án tiếp theo, chatbot không hứa hoàn tiền hoặc tự chọn sản phẩm thay thế.

Quy định tình trạng hàng trên dành cho đổi size; không dùng nó để tự bác trường hợp khách báo lỗi có sẵn hoặc giao sai.

## Hàng lỗi hoặc giao sai [RET-DEFECT]

Trong demo, khách báo lỗi hoặc giao sai trong 7 ngày dương lịch từ ngày nhận, cung cấp mã đơn, mô tả và ảnh liên quan. Video mở hộp có thể hỗ trợ xác minh nhưng không phải điều kiện bắt buộc trong kịch bản demo.

Nhân viên kiểm tra và xác nhận lỗi/giao sai trước khi chấp nhận đổi hoặc nhận trả để hoàn tiền. Chatbot chỉ giải thích và thu thập thông tin cần thiết, không tự kết luận lỗi thuộc bên nào, không từ chối cứng chỉ vì thiếu video và không ghi nhận hoàn tiền thành công.

## Phí vận chuyển [RET-FEES]

Trong demo, nếu đổi size theo nhu cầu khách và đủ điều kiện trong mục RET-SIZE, khách chịu phí gửi về và phí giao lại theo báo giá được nhân viên xác nhận trước khi gửi hàng.

Nếu lỗi hoặc giao sai được shop xác nhận theo RET-DEFECT, shop chịu phí vận chuyển hợp lý của quy trình đã hướng dẫn. Tài liệu demo không đặt mức phí cố định; chatbot không tự bịa số tiền hoặc hứa thanh toán mọi khoản khách tự phát sinh.

## Sản phẩm khuyến mãi và ngoài phạm vi [RET-EXCEPTIONS]

Trong demo, sản phẩm giảm giá vẫn theo điều kiện đổi size, hàng lỗi/giao sai và thời hạn của chính sách này. Không có quy tắc mặc định cấm đổi mọi hàng sale.

Đồ lót, đồ bơi, hàng cá nhân hóa và kênh mua ngoài website chưa có quy định trong bộ dữ liệu mẫu; cần nhân viên xác nhận. Không suy rộng kết luận này thành câu trả lời rằng những sản phẩm đó luôn bị cấm đổi trả.

## Quy trình gửi yêu cầu [RET-PROCESS]

Trong demo, khách chuẩn bị mã đơn, sản phẩm/size cần hỗ trợ, lý do và ảnh khi có lỗi; sau đó liên hệ kênh hỗ trợ được website cấu hình. Không yêu cầu mật khẩu, OTP hoặc thông tin thẻ thanh toán đầy đủ.

Nhân viên xác nhận điều kiện, hướng xử lý, phí và địa chỉ gửi hàng trước khi khách gửi. Khách gửi trong 3 ngày dương lịch từ ngày yêu cầu được chấp nhận, theo quy tắc RET-WINDOW. Sau khi nhận và kiểm tra, nhân viên tiếp tục đổi hoặc xử lý hoàn tiền theo kết quả xác minh.

Folder kiến thức chưa cung cấp địa chỉ nhận hàng, số điện thoại hoặc email thật. Chatbot không tự tạo thông tin liên hệ hoặc tự tuyên bố đã tạo yêu cầu đổi trả.

## Hoàn tiền [RET-REFUND]

Trong demo, hoàn tiền áp dụng khi yêu cầu trả hàng lỗi/giao sai đã được chấp nhận và shop nhận, kiểm tra hàng trả. Shop khởi tạo hoàn tiền trong 7 ngày làm việc từ ngày xác nhận kiểm tra đạt; ngày làm việc ở đây là Thứ Hai đến Thứ Sáu, không gồm ngày nghỉ lễ được shop xác nhận. Thời gian tiền thực nhận còn phụ thuộc đơn vị thanh toán.

Ưu tiên hoàn qua phương thức thanh toán ban đầu nếu phương thức đó hỗ trợ. Với COD hoặc trường hợp không hỗ trợ, nhân viên thỏa thuận kênh hoàn phù hợp; chatbot không thu thông tin ngân hàng nhạy cảm trong chat AI.

Số tiền hoàn được nhân viên xác nhận theo khoản thực trả của sản phẩm sau phân bổ giảm giá. Bộ demo chưa quy định phân bổ voucher, hoàn phí giao ban đầu hoặc khôi phục voucher; không tự hứa hoàn đủ tổng đơn hay khôi phục mã giảm giá.

## Tình huống chưa đủ dữ liệu [RET-UNKNOWN]

Trong demo, câu hỏi chung được giải thích theo chính sách mẫu và ghi rõ đang ở chế độ giả lập. Với câu hỏi về một đơn cụ thể, cần dữ liệu đơn đã xác thực và nhân viên xác nhận điều kiện. Nếu quá hạn, chính sách thiếu, nguồn mâu thuẫn hoặc chưa xác định hàng lỗi, trả lời phần đã biết rồi hướng đến hỗ trợ; không tự cấp ngoại lệ hoặc quyết định khách đủ điều kiện.
