# Product discovery — follow-up ngày22/10/2026

Người dùng yêu cầu xử lý năm case tiếp theo sau DISC01–DISC06. Quy tắc được xác nhận riêng trong chat: **chọn danh mục cha gồm sản phẩm gắn trực tiếp với cha và toàn bộ danh mục con ở mọi cấp**.

## Đã triển khai

| Case | Hành vi sau sửa | Bằng chứng |
| --- | --- | --- |
| Ảnh lỗi tạm thời, URL giữ nguyên | Sau tải catalog thành công nhận ProductDto mới, card thử lại cùng URL; cùng snapshot lỗi không tự lặp request. URL mới vẫn phục hồi như đợt trước. Không thêm cache-busting vào URL | Hai regression test cùng URL; browser ảnh503→refresh cùng `discovery-image.svg`→naturalWidth400 |
| Bàn phím và thông báo kết quả | Status polite/atomic thông báo tổng, trang và thứ tự. Search/category/page đưa focus tới h2 Kết quả; sort giữ focus trên select; gõ draft không bị chuyển focus | Redux/router/services flow tests; browser Enter đổi trang, Tab tới card; Home/ArrowDown đổi sort giữ select |
| Back từ chi tiết | Lưu product anchor/offset theo history-entry trong sessionStorage, tối đa20 entry; POP đợi catalog và hierarchy đọc xong rồi focus card và trả offset. Card không còn trên trang có fallback về tiêu đề. Lưu trữ lỗi không chặn link | Flow test Back sau revalidation; browser /product/20→Back giữ category2/page2, scroll505.5046px và top136.6829px trước/sau bằng nhau |
| Người dùng thao tác lúc Back đang chờ | Focus/pointer/key mới hủy restoration đang chờ, không giật focus về card sau khi dữ liệu về. Snapshot anchor chỉ đọc khi vào history entry, tránh tiêu thụ anchor vừa lưu trước khi điều hướng sang chi tiết | Test đã tái hiện fail rồi qua sau sửa, kể cả focus select không gõ gì |
| Catalog10000 | Tải trang đầu rồi tối đa4 request đồng thời, ghép đúng thứ tự trang; settle các request đang chạy khi lỗi và không tiếp tục mở chuỗi mới. Vẫn kiểm EC, metadata, page/limit/total, số dòng và ID trùng; thất bại không trả catalog thiếu | Scale test10000 dòng/100 request/concurrency4; browser fixture80ms/request tải đủ100 trang và render12 card |
| Cây danh mục | Giữ parentId chính xác, từ chối kiểu ID mất chính xác và cycle. Filter duyệt descendants có visited set; count cộng dồn lên cha cùng policy, không đếm cả subtree bằng cách quét mọi sản phẩm cho từng button | Test cha1→con11→cháu111; browser cha25/con16/cháu8; dữ liệu10000 cho cha10000/con6666 |

Khi URL đang chọn danh mục nhưng directory chưa tải đủ hoặc bị lỗi, trang báo loading/lỗi áp dụng bộ lọc thay vì hiển thị tập con không đầy đủ. Không clamp page theo dữ liệu chưa có hierarchy; retry giữ query và bản nhập.

## Hiệu năng đã đo

- Đo local cùng đầu vào10000 sản phẩm: sort giá giảm chi phí chuyển đổi từ **210.63ms xuống34.60ms**, kết quả đầu/cuối giống nhau. Lưu `.local-runtime/discovery-sort-before.json` và `discovery-sort-after.json`. Đây là phép đo đơn trên máy hiện tại, không phải benchmark production hoặc SLA.
- Khóa tìm không dấu được tính một lần cho mỗi snapshot danh sách bằng useMemo; sort chuyển giá BigInt một lần cho mỗi lần sort thay vì mỗi phép so sánh. Intl.Collator tạo một lần cho mỗi sort.
- Test service với delay giả2ms/request: 100request, tối đa4 đồng thời, khoảng392ms trong lượt focused. Không có assertion theo ngưỡng thời gian dễ flaky.
- Browser fixture latency80ms/request: đã quan sát100 trang API và 10000 sản phẩm. Với danh mục con hiển thị6666 kết quả/556 trang, sort giá giảm đầu tiên là product9999; cha hiển thị10000/834 trang. Chỉ12 card được render mỗi trang.
- Browser mobile375: document clientWidth/scrollWidth **361/361**, không tràn ngang. Ảnh và văn bản có bố cục ổn định.

**Giới hạn:** vẫn phải đọc toàn bộ payload catalog để lọc trên client; 10000 sản phẩm vẫn cần100request theo contract limit100. Tối đa4 song song giảm round-trip nối tiếp nhưng không biến đây thành server search. Chưa đo heap peak hoặc thiết bị mobile thật/production network. Muốn tránh tải toàn bộ cần scope riêng cho API query/pagination và contract mới. Offset pagination vẫn không có snapshot version; việc phát hiện trùng/tổng thay đổi không bảo đảm mọi field thuộc cùng thời điểm.

## Validation

- RED follow-up service/UI ban đầu:27pass/6fail; ảnh cùng URL:3pass/2fail. Typecheck phát hiện props chưa nối, Map ID brand và matcher test sai; đã sửa, không nới cấu hình.
- Hai race Back/focus được tái hiện trong `.local-runtime/discovery-back-diagnostic.log`, `discovery-back-race-check.json`; sửa root cause trước chạy lại.
- Focused cuối: **49/49pass, 6file, 0skip, exit0**, `.local-runtime/discovery-followup-focused-final.log`.
- `npm run typecheck`: API thường/strict và web đều pass, exit0.
- `npm run build`: API/web pass, exit0; `.local-runtime/discovery-followup-build.log`. Cảnh báo chunk React530kB đã tồn tại.
- Full web worker process: **473/473 assertion pass, 116file, 0skip**, nhưng **exit1** vì một unhandled RPC error `[vitest-worker]: Timeout calling onTaskUpdate`. Log `.local-runtime/discovery-followup-full-web.log` giữ nguyên; không coi lượt này là pass toàn bộ. Chạy lại với CLI `--pool=threads --maxWorkers=1`, giữ toàn bộ test/assertion/timeout, sau khi dừng server fixture; log `.local-runtime/discovery-followup-full-web-threads.log`.
- Lượt threads không xuất test/progress sau hơn4phút và được dừng; không ghi nhận là pass. Lượt xác minh tiếp dùng lại pool chuẩn và JSON reporter: `.local-runtime/discovery-followup-full-web-final.json` cùng stdout/stderr `.local-runtime/discovery-followup-full-web-final.log`. Không đổi timeout, không skip test, không sửa config/test/source để bỏ qua RPC error. Kiểm tra tiến trình không thấy worker của các lượt đã dừng còn chạy; nguyên nhân gốc của bất thường runner chưa được chứng minh.
- **Lượt xác minh cuối:473/473pass,116file,0fail,0skip, JSONsuccess=true, lệnh exit0.** Scope đã hoàn tất; giữ tất cả log bất thường trước đó để không nhầm lẫn kết quả. Lượt cuối dùng pool chuẩn, `--maxWorkers=1 --reporter=json`, không thay đổi mã giữa các lượt.
- `git diff --check`: pass exit0 với cấu hình checkout mặc định, `.local-runtime/discovery-followup-diff-check.log`.

Browser dùng React app thật trên5183 và HTTP fixture local (latency/image failures/hierarchy), **không coi là test xuyên API/MySQL thật**. ARIA/focus đã kiểm DOM và bàn phím; chưa chạy phần mềm screen reader thực tế. Test Back kiểm hành trình từ card có snapshot anchor; không cam kết khôi phục tất cả lịch sử cuộn ở mọi route của ứng dụng. SessionStorage bị chặn thì navigation vẫn hoạt động, restoration nâng cao không bảo đảm.

Ảnh: [catalog lớn desktop](../../.local-runtime/discovery-followup-scale-desktop.png), [mobile10000](../../.local-runtime/discovery-followup-mobile.png), [mobile cuối](../../.local-runtime/discovery-followup-final-mobile.png). Đã đóng tab, reset viewport và dừng server fixture5183 sau QA.

## File chính

Production (dưới `apps/web/src/`):

- `services/catalogDirectory.ts`: reader catalog bounded4, validation và ghép thứ tự.
- `services/productService.ts`: đọc hierarchy/kiểm cycle, dùng reader mới.
- `components/ProductsPage/productDiscovery.ts`: search/sort/category scope/counts.
- `components/ProductsPage/productDiscoveryNavigation.ts`: bounded anchor storage.
- `components/ProductsPage/ProductsPage.tsx`: accessible summary, focus, Back, hierarchy loading states.
- `components/storefront/ProductCard/ProductCard.tsx`: image snapshot retry và optional onOpen giữ Link semantics.

Test: `catalogDiscoveryService.test.ts`, `commerce/productsDiscoveryFlow.test.tsx`, `storefront/productCard.test.tsx` dưới `apps/web/tests/unit/`. Spec/plan/review cùng tên `product-discovery-followup` trong `.phunglm/`.

Nhánh develop; không stage/commit/push/PR/deploy. Giữ mọi thay đổi từ trước; không thêm dependency/migration, không đổi API/schema. Không thay AI service và không chạy lại Python/API integration suite cho thay đổi chỉ ở web.

**Kết luận:** năm case follow-up đã xử lý trong phạm vi được duyệt, kể cả lựa chọn cha gồm mọi descendants. Không còn lỗi chặn từ review cuối. Các giới hạn về full-catalog payload, snapshot, screen reader thực tế và heap measurement ở trên vẫn áp dụng.
