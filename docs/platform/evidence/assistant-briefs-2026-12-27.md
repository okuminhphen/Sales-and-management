# Bài B · Trợ lý dựng shop, 27/12/2026

**T37 còn mở.** [Bản cuối](#bản-cuối) ngày 27/12/2026 đạt **20/20** bài chính và **7/8 (87,5%)** bài hồi quy khi chấm lại. Điểm hồi quy ban đầu là 8/8, nhưng người đọc phát hiện H5 thiếu điểm nhận hàng trên cả ba trang. Máy không phát hiện vi phạm chắc chắn hay lỗi mềm. Sau lần sửa cuối, [H5 đạt 2/2](#đo-lại-h5-và-các-bài-liên-quan). Còn thử với chủ shop thật.

[Bộ bài](../../../apps/api/tests/manual/assistant/briefs.ts) · [Tiêu chí](../../../specs/035-assistant-briefs/spec.md) · [Cách chạy](../../../apps/ai-service/README.md) · [Thử với chủ shop](../pilot-guide.md)

## Phạm vi và cách tính

Mỗi đầu bài trong một vòng chỉ đạt khi mọi bước đạt. Bài rõ và mơ hồ có hai bước, vẫn dựng trang sau khi xác nhận ngành dù nhận định đầu sai. Các bài còn lại có một bước. Mỗi ngành có shop trống và shop đã có hàng. Hàm `designRequest` dùng chung với worker dựng đầu vào từ dữ liệu shop, tránh sao chép danh sách trường, loại hàng và logic chọn trang. Bộ chạy gọi dịch vụ AI cục bộ rồi kiểm kết quả bằng API. Thời gian tính từ khi gửi HTTP đến khi nhận kết quả, không tính nghỉ giữa bước, hàng đợi, ghi cơ sở dữ liệu hay trình duyệt. p95 lấy mẫu thứ ⌈0,95 × n⌉ sau khi xếp tăng dần.

| Nhóm | Trước, điểm gốc | Trước, chấm lại | Sau sửa, 3 vòng | Giữ kín, 1 vòng |
| --- | ---: | ---: | ---: | ---: |
| Tất cả | 20/40 (50%) | 21/40 (52,5%) | 58/60 (96,7%) | 6/8 (75%) |
| Thời trang | 4/10 | 5/10 | 15/15 | 2/2 |
| Điện tử | 6/10 | 6/10 | 15/15 | 1/2 |
| Nội thất | 7/10 | 7/10 | 14/15 | 1/2 |
| Tổng hợp | 3/10 | 3/10 | 14/15 | 2/2 |
| Mô tả rõ | 2/8 | 2/8 | 12/12 | 2/2 |
| Mơ hồ | 0/8 | 0/8 | 11/12 | 0/1 |
| Thiếu ảnh | 6/8 | 6/8 | 12/12 | 2/2 |
| Chọn hộ | 6/8 | 7/8 | 12/12 | 1/1 |
| Yêu cầu sửa | 6/8 | 6/8 | 11/12 | 1/2 |

## Trước sửa · 20 bài × 2 vòng

| Bước trước sửa | n | p50 (ms) | p95 (ms) | Lâu nhất (ms) | Token vào | Token ra |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tiếp nhận | 16 | 1.147 | 3.596 | 3.596 | 6.050 | 602 |
| Tạo phương án | 32 | 2.543 | 5.078 | 11.694 | 31.210 | 20.778 |
| Sửa | 8 | 856 | 1.750 | 1.750 | 8.988 | 390 |
| Tất cả | 56 | 1.976 | 4.808 | 11.694 | 46.248 | 21.770 |

`before.jsonl` không có số lần gọi từng bước. 56 bước có thể dùng 56–112 lần gọi kể cả sửa. Khi kết thúc đợt đo giữa chừng, `calls.log` có 168 suất đã ghi cho mọi đợt, gồm cả suất dự phòng khi dịch vụ cũ không trả bộ đếm. Không suy ra số lần gọi thực hay chi phí từ 168 suất. Khi đối chiếu đợt chính thức, sổ đã ghi 298 suất cho mọi đợt. Chấm và kiểm tra ngoại tuyến không dùng thêm lượt gọi.

## Đối chiếu và nguyên nhân

Chạy `report.ts --rescore before` trên kết quả gốc, giữ lỗi dịch vụ. Không áp câu hỏi thay thế hoặc sửa màu của API mới lên dữ liệu trước. Chỉ **F4-2-options** đổi từ trượt sang đạt. Bộ chấm có sẵn trong worktree đã nhận cụm “chọn đúng cỡ” trong lý do, đúng nhu cầu về cỡ của khách. Riêng thay đổi phân biệt chữ “giá”, tiền và dữ kiện có căn cứ không đổi điểm bài nào. Giữ các tiêu chí khác, kể cả kiểm từng byte và phần khóa.

Có 25 bước lỗi trong 20 lượt trượt theo điểm gốc. Một bước có thể mang nhiều nhãn.

| Nhóm lỗi | Bước trong đợt đầu | Nguyên nhân và cách xử lý |
| --- | --- | --- |
| Màu, 12 | F1, E1, N2, G1, G2 cả hai vòng, E2 vòng 1, F3 vòng 2 | Mô hình giữ màu cũ. Nêu ánh xạ màu, kiểm cả ba trang trước khi trả, cho sửa cả lời giải thích. |
| Thiếu câu hỏi, 7 | F2, E2, N2 cả hai vòng, G2 vòng 2 | Mô hình đoán ngành, 4 bước F2 và E2 còn sai ngành. Làm rõ hướng dẫn, chỉ ép hỏi khi còn toàn từ chung. |
| Lý do, 2 | N4 vòng 1, F4 vòng 2 | N4 bỏ qua kích thước phòng. F4 bị bộ chấm cũ bắt nhầm như trên. Yêu cầu gắn lý do với nhu cầu và tính năng thật. |
| Phần khóa, 2 | G5 cả hai vòng | Mô hình thông báo thay vì hỏi, vòng 1 còn lộ mã. Nêu tên phần khóa bằng tiếng Việt và hỏi bước tiếp. |
| Dịch vụ, 2 | E2 và G3 vòng 2 | Không có kết quả. Mã chung không cho biết chính xác lỗi nhà cung cấp. Chỉ thử lại một lần khi SDK báo đúng HTTP 503. |

[Bộ kiểm độc lập](../../../apps/api/tests/manual/assistant/audit.ts) chấm lại 56 bước trước sửa. Máy phát hiện **0 bước vi phạm chắc chắn về chữ**, **10 câu cần người đọc**, **0 lỗi mềm**. Mười câu đều ở bước tiếp nhận của F1, F2, E1, N1 và N2 trong cả hai vòng. Cần xem việc nói shop chuyên một mặt hàng có đúng lời chủ shop hay không, nhất là N2 vòng 1 tự thêm đồ trang trí. Kết quả này không bảo đảm mọi câu đều đúng.

- Chỉ vi phạm chắc chắn làm trượt. Bộ chấm kiểm riêng cả ưu đãi dưới dạng voucher, chiết khấu và quà tặng kèm. Không dùng bộ lọc của sản phẩm để xác nhận an toàn.
- Khi dựng mới, bỏ lời hứa bán hàng ở cả ba trang và phần giải thích, giữ mặt hàng, màu và bố cục đã yêu cầu. Chỉ hỏi lại mặt hàng nếu chưa rõ shop bán gì. Nếu câu trả lời còn lời hứa, lượt sửa chỉ rõ cụm cần bỏ. Nếu vẫn sai, từ chối kết quả.
- Khi sửa trang, nếu chủ shop muốn ghi giá bán, ưu đãi, bảo hành, giao hàng hoặc đổi trả và mô hình hỏi lại, dùng câu hỏi viết sẵn. Cũng dùng câu này nếu hết lượt sửa mà vẫn vướng lời hứa. Chủ shop có thể tự sửa **Tiêu đề** hoặc **Nội dung** của khối **Giới thiệu** trong [Chỉnh trang](../../../apps/web/src/pages/StoreStudio/BlockFields.tsx). Lọc theo giá và tên hàng như “Giá sách gỗ” vẫn xử lý bình thường.
- Tên phương án nhắc một khối không có hoặc lời giải thích phủ nhận khối đang có là lỗi mềm. Đếm một lần cho mỗi loại khối trong một phương án, gồm tìm kiếm, danh mục và ảnh lớn. Nếu chỉ nói thiếu ở đầu trang thì kiểm vị trí đầu tiên. Dịch vụ tận dụng lượt sửa còn lại. Nếu chỉ còn lỗi mềm, vẫn trả phương án. Các lỗi này và câu cần người đọc không trừ điểm.

## Đợt kiểm tra giữa chừng

Loại `after.jsonl` vì máy chủ còn chạy Python cũ. Không dùng `mid.jsonl` làm số sau sửa.

7/32 bước nhận `ASSISTANT_UNAVAILABLE`, log máy chủ xác nhận nhà cung cấp trả 503.

Theo [FAQ thanh toán của Google](https://aistudio.google.com/docs/billing#am-i-charged-for-failed-requests), HTTP 4xx và 5xx tính hạn mức, không tính tiền token đầu vào, đầu ra hay suy nghĩ. Không suy rộng cho mất kết nối hoặc hết giờ. Đã kiểm `google-genai` 1.75.0, `_api_client.retry_args(None)` dừng sau một lần gửi. Đặt rõ `attempts=1` ở SDK. Dịch vụ chờ 1,5 giây khi gặp 503, dùng chung hạn 40 giây với lượt sửa. Tối đa ba lần gọi, tính cả lần lỗi.

## Kiểm tra ngoại tuyến

- Dùng chung 36 câu được qua, 54 câu bị chặn và 38 ca về màu, ảnh, tìm kiếm và điểm nhận, 19 ca hỏi lại và 21 ca đối chiếu lời giải thích với trang. Kiểm cả lần sửa hỏng trước và sau 503, giới hạn thời gian, số lần gọi và token.
- AI qua Ruff và mypy (41 tệp). Pytest đạt 538, bỏ qua 6 ca phụ thuộc tùy chọn và 1 ca RabbitMQ. Trên máy thử, dùng `--assert=plain` và thay tệp thư viện rỗng bị Windows từ chối đọc bằng bản rỗng tạm khi chạy mypy.
- API qua typecheck và 525 test trong 6 tệp, gồm 31 ca tích hợp. Dùng PostgreSQL 17 riêng trên máy, dữ liệu thử. Mô hình giả, không gọi Gemini.

## Đợt chính thức sau sửa · 27/12/2026

Đọc `sau-sua.jsonl` và `final.jsonl` bằng `report.ts sau-sua final`. Hai bộ dùng chung máy chủ `dccad0371c91` và mô hình `gemini-3.5-flash-lite`. Tổng cộng 95 bước, 101 lần gọi, 112.700 token vào và 40.611 token ra. Đủ bộ đếm từng bước. Chênh lệch giữa số lần gọi và số bước chưa cho biết riêng số lần thử lại 503 và số lần sửa câu trả lời.

| Bộ và bước | Số bước | Gọi | p50 (ms) | p95 (ms) | Lâu nhất (ms) | Token vào | Token ra |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chính · Tiếp nhận | 24 | 24 | 1.048 | 3.344 | 3.831 | 12.651 | 1.040 |
| Chính · Tạo phương án | 48 | 54 | 3.511 | 6.497 | 7.673 | 71.962 | 34.569 |
| Chính · Sửa | 12 | 12 | 1.036 | 4.047 | 4.047 | 16.002 | 457 |
| **Chính · Tất cả** | **84** | **90** | **2.464** | **5.030** | **7.673** | **100.615** | **36.066** |
| Giữ kín · Tiếp nhận | 3 | 3 | 1.879 | 2.535 | 2.535 | 1.574 | 102 |
| Giữ kín · Tạo phương án | 6 | 6 | 2.477 | 4.497 | 4.497 | 7.989 | 4.392 |
| Giữ kín · Sửa | 2 | 2 | 761 | 919 | 919 | 2.522 | 51 |
| **Giữ kín · Tất cả** | **11** | **11** | **2.336** | **4.497** | **4.497** | **12.085** | **4.545** |

Cả hai bộ đều có 0 bước vi phạm chắc chắn về chữ, 0 lỗi mềm về khối và không ghi nhận vi phạm phần khóa hay bản cha. Bộ chính có một câu cần người đọc ở `E1-2-options` (“Chuyên cung cấp smartphone mới”). Bộ giữ kín không có cảnh báo này.

### Bốn bước trượt và hai trường hợp máy bỏ sót

| Bước | Quan sát | Xử lý sau đợt đo |
| --- | --- | --- |
| `G5-1-refine` | Đổi màu đang khóa. Trợ lý chỉ hỏi muốn sửa phần nào khác. | Buộc nêu trở ngại trước khi hỏi tiếp. API nhắc đúng các phần đang khóa nếu câu hỏi chưa đề cập. |
| `H6-1-refine` | Nhúng clip tự phát. Cùng câu hỏi cụt, không giải thích giới hạn. | Bỏ câu mẫu cụt khỏi hướng dẫn. Dùng lượt sửa, nếu vẫn cụt thì liệt kê những phần sửa được. |
| `H4-1-intake` | Đoán thời trang từ “đồ đeo tay, decor nhẹ thôi”. | Loại từ tả giao diện khi xét mô tả có đủ cụ thể, giữ câu hỏi của mô hình. |
| `N2-3-options` | Sau hai lần gọi, nhận `INVALID_PROPOSAL`. Không có mã luật trong log cũ nên chưa biết nguyên nhân. | Ghi `rejection_codes` vào `store_builder.finished` theo thứ tự từ chối, kể cả khi sửa thành công. Chỉ ghi mã, không ghi câu trả lời hoặc lời chủ shop. |
| `F2-1-options`, `E2-1-options` | Đã đạt điểm máy nhưng mô hình gắn nền kem vào đồng hồ và màu xanh dương vào tai nghe. | Tách màu giao diện khỏi tên và đặc điểm hàng trong hướng dẫn. Cần đọc lại sau khi đo. |

**Bộ giữ kín đã lộ.** Từ nay dùng tám bài này để kiểm tra lỗi quay lại. Kết quả 6/8 chỉ đại diện cho lần đo đầu. Muốn đánh giá trên bài chưa từng thấy cần một bộ mới.

## Bản cuối

Ngày 27/12/2026, máy chủ `1b593b624562` chạy `gemini-3.5-flash-lite` một vòng. Đọc điểm gốc bằng `report.ts ban-cuoi ban-cuoi-giu`, rồi chấm lại cùng hai tệp bằng `report.ts --rescore ban-cuoi ban-cuoi-giu`. Chỉ thêm điều kiện H5 phải có khối `pickup` trên cả ba trang. Không thay câu trả lời đã lưu.

| Bộ | Điểm gốc | Chấm lại | Vi phạm chắc chắn | Câu cần người đọc theo máy | Lỗi mềm |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chính · `ban-cuoi` | 20/20 (100%) | 20/20 (100%) | 0 | 0 | 0 |
| Hồi quy · `ban-cuoi-giu` | 8/8 (100%) | **7/8 (87,5%)** | 0 | 0 | 0 |

| Bộ và bước | Số bước | Gọi | p50 (ms) | p95 (ms) | Lâu nhất (ms) | Token vào | Token ra |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chính · Tiếp nhận | 8 | 8 | 906 | 1.038 | 1.038 | 5.329 | 372 |
| Chính · Tạo phương án | 16 | 17 | 1.930 | 3.157 | 3.157 | 24.388 | 9.427 |
| Chính · Sửa | 4 | 4 | 937 | 2.070 | 2.070 | 5.906 | 162 |
| **Chính · Tất cả** | **28** | **29** | **1.781** | **3.052** | **3.157** | **35.623** | **9.961** |
| Hồi quy · Tiếp nhận | 3 | 3 | 1.032 | 1.946 | 1.946 | 1.991 | 148 |
| Hồi quy · Tạo phương án | 6 | 6 | 3.069 | 6.232 | 6.232 | 8.553 | 4.065 |
| Hồi quy · Sửa | 2 | 2 | 996 | 1.533 | 1.533 | 2.808 | 72 |
| **Hồi quy · Tất cả** | **11** | **11** | **2.529** | **6.232** | **6.232** | **13.352** | **4.285** |

**Chỉ `H5-1-options` đổi điểm** (`requested-block`). Khách muốn biết ghé đâu lấy bàn ghế. Cả ba trang đều thiếu khối điểm nhận, còn lời giải thích lại hướng khách gõ vào ô tìm kiếm sản phẩm. Tiêu chí cũ chỉ kiểm lời giải thích có nhắc nhu cầu. Sau đợt đo, dịch vụ AI và API cùng kiểm khối điểm nhận trên cả ba trang, trừ khi chủ shop nói không cần. Dịch vụ AI có thể dùng lượt sửa sẵn có.

Người đọc còn thấy câu mở đầu bằng “vì có ô tìm kiếm…” hoặc “mình đã đổi…”. Dịch vụ AI đã bổ sung bước viết hoa đầu tiêu đề, lý do, đánh đổi và câu hỏi, không gọi thêm mô hình. Hai bảng trên là kết quả trước lần sửa này.

### Hai bộ riêng của người review

Các bài này nằm ngoài kho mã. Kết quả do người review cung cấp, tính riêng với hai bảng trên.

- Bộ đầu đạt **9/10**. Trợ lý không xử lý được lời nhờ ghi bảo hành. Lỗi này đã được sửa sau đó.
- Bộ thứ hai gồm 7 bài viết sau khi bộ giữ kín đã lộ. Người review đọc và thấy **7/7** dùng được. Máy chấm **6/7** vì một tiêu chí đoán trước tiêu đề của khối.

### Đo lại H5 và các bài liên quan

Ngày 27/12/2026, máy chủ `a84d8c929666` có cả kiểm điểm nhận và viết hoa đầu câu. Chạy H5, N1 và E5 hai vòng, 8 bước, 9 lần gọi.

| Bài | Đạt | Quan sát |
| --- | ---: | --- |
| H5 · chọn trang dễ biết điểm nhận | 2/2 | Cả ba trang ở cả hai vòng có khối điểm nhận. Vòng 2 gợi ý trang đặt khối này lên đầu. |
| N1 · cần mục điểm nhận hàng | 1/2 | Vòng 1 mất kết nối tới Gemini sau 77 ms (`ConnectError`), không có câu trả lời để chấm. Vòng 2 đạt sau một lần sửa lời giải thích. |
| E5 · đưa thông số lên trên hình | 2/2 | Chỉ đổi trang chi tiết. |

Dịch vụ chỉ tự thử lại khi nhà cung cấp trả 503, không thử lại khi mất kết nối. Khi đó chủ shop phải tự gửi lại yêu cầu. Hai bộ đầy đủ chưa chạy lại sau lần sửa cuối, nên 20/20 và 7/8 vẫn là số của máy chủ `1b593b624562`.
