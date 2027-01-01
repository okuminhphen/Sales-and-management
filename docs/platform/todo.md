# Checklist dự kiến · HappyShop Platform

Cập nhật 2026-12-25 · [Kế hoạch](plan.md) · [Kiểm thử M1a](studio-m1a.md)

## M1a · Nháp riêng tư trên database thử

- [x] **S01** · Hợp đồng v1 cho bốn mã giải pháp, ba bố cục và bốn bảng màu. DTO strict chặn trường mở rộng trái phép.
- [x] **S02** · Migration 0007, manifest bổ sung, registry và startup gate. Thử chạy lại trên MySQL 8.4.
- [x] **S03** · Tạo và liệt kê shop của chủ, đọc và sửa nháp, retry, xung đột, thu hồi quyền khi ngưng shop.
- [x] **S04** · Web đăng nhập, chọn giải pháp, xem trước và lưu. Đã thử trình duyệt với phiên thử và dữ liệu tổng hợp.
- [x] **S05** · Gợi ý mẫu có sẵn trên thiết bị. Kiểm tra mô tả đa ngành, hỏi lại, ba hướng, xem thử danh sách và chi tiết, chỉnh bằng lời, hoàn tác, so sánh, bỏ và lưu nháp. [Bằng chứng](studio-m1a.md).

Danh mục thật và danh sách shop theo quyền đã có từ T10, chuyển shop trên web từ T11. Mở bán có từ T14 và T15. S05 chỉ thực hiện phần dự phòng của T20 và T23. Phiên, lượt và worker trên server có từ T19–T22. Studio dùng được phương án của trợ lý từ T23 và T24, khi trợ lý tắt thì dùng mẫu có sẵn.

Ký hiệu vùng thay đổi dự kiến gồm `API` tại `apps/api/src/modules`, `DB` tại `apps/api/src/database/v2`, `Web` tại `apps/web/src`, `AI` tại `apps/ai-service/app`. Test đặt ở `apps/*/tests`. Mỗi dòng là một kết quả kiểm chứng. Các dòng lặp theo module, bảng hoặc ngành thực hiện từng phần nhỏ và kiểm tra lại trước khi tích hợp. Các số sau mũi tên trái chỉ phụ thuộc trực tiếp.

## Chốt thiết kế

- [x] **T01** · Product. Đã chốt quyền nhân viên (2026-12-24), 18 loại hàng, chỉ bán hàng mới, 4 bảng màu, hạn mức AI theo spec sản phẩm và [vòng đời đơn](../adr/0006-order-lifecycle.md) (2026-12-25). Việc đọc lại PRD với hai chủ shop thật chuyển sang T37, vì cần người thật.
- [x] **T02 ← 01** · Contracts. Chốt cấu hình trang phiên bản 2, biểu mẫu 18 loại hàng và bốn shop mẫu. [Spec](../../specs/011-storefront-contract/spec.md), test mọi loại hàng [và mẫu sai](../../apps/api/tests/unit/productSpec.test.ts), mọi [loại khối](../../apps/api/tests/unit/storefrontConfig.test.ts).
- [x] **T03 ← 01** · DB. Lệnh `db:rehearse` sao lưu, phục hồi và đối chiếu từng cột. Chưa có dữ liệu thật, nên thử với dữ liệu do test của bản cũ tạo ra. Khi có dữ liệu thật phải chạy lại. Cùng spec với T34.

**Mốc 0** · Duyệt phạm vi, schema đề xuất và dữ liệu thử trước khi chuyển luồng bán hàng hiện tại sang nhiều shop.

## Tách dữ liệu shop

- [x] **T04** · DB. Migration 0008 gắn `store_id` cho 43 bảng, FK ghép, unique theo shop. Checksum, registry và startup gate theo revision 5. Bỏ phụ thuộc T03 vì chưa có dữ liệu thật ([ADR-0003](../adr/0003-multi-store-platform.md)).
- [x] **T05 ← 04** · DB. Dữ liệu và quyền chi nhánh cũ thuộc `happyshop`. Đã thử nâng cấp từ 6 và 7 migration có dữ liệu, chạy lại không đổi gì. [Test hai shop](../../apps/api/tests/integration/multiStoreSchema.test.ts) từ chối FK chéo.
- [x] **T06 ← 05** · API identity-access. Lệnh `db:claim-store` gán chủ riêng cho `happyshop`. Hồ sơ và quyền phân giải theo từng shop. [Test S2](../../apps/api/tests/integration/storeAccess.test.ts) với người mua, chủ shop và nhân viên bị thu hồi quyền. Phần ngắt realtime của S2 đã xong ở T08c.
- [x] **T06b ← 06** · API và khu quản trị. `PUT /stores/:storeId/staff/:employeeId/grants` để chủ shop cấp một trong ba vai trò cho nhân viên, liên kết tài khoản bằng email. Nhân viên bán hàng và kho có menu riêng. [Spec](../../specs/010-staff-grants/spec.md), test hai shop [trên API](../../apps/api/tests/integration/staffGrants.test.ts) và test [màn hình](../../apps/web/tests/unit/admin-operations/staffAccess.test.tsx).

**Sau T06** · Chặn mọi đường thiếu shop trước khi bật fixture bán hàng thứ hai trên môi trường dùng chung.

- [x] **T07 ← 06** · API. Chuyển từng repository, route, thống kê và callback sang scope. Test đọc, ghi và count của A không tác động B. Từ chối chi nhánh hoặc sản phẩm của shop khác trong URL. Từ T07c, mỗi phần có spec, plan và tasks theo [Spec Kit](../process/spec-kit.md).
  - [x] **T07a** · Danh mục, sản phẩm, biến thể, ảnh, banner. [Test hai shop](../../apps/api/tests/integration/storeScopeCatalog.test.ts) kiểm đọc, đếm, ghi, ID của shop khác và outbox.
  - [x] **T07b** · Chi nhánh, nhân viên, tồn kho, yêu cầu hàng, chuyển kho. [Test hai shop](../../apps/api/tests/integration/storeScopeInventory.test.ts) chạy trọn phiếu chuyển kho ở cả hai shop, kiểm đọc, đếm, ghi, ID của shop khác và khóa thao tác trùng.
  - [x] **T07c** · Khách hàng, giỏ, voucher, đơn, giữ hàng cho đơn và worker hết hạn giữ hàng. [Spec](../../specs/001-store-scope-orders/spec.md), [test hai shop](../../apps/api/tests/integration/storeScopeOrders.test.ts) đặt đơn cùng khóa và cùng voucher ở hai shop, kiểm gửi lại, xác nhận, hủy, hết hạn và hồ sơ khách.
  - [x] **T07d** · Thanh toán, callback VNPay, đọc hoàn tiền, nhập lại hàng trả, phiếu giao. [Spec](../../specs/002-store-scope-payments/spec.md), [test hai shop](../../apps/api/tests/integration/storeScopePayments.test.ts) trả tiền cùng khóa và cùng mã giao dịch ở hai shop, kiểm gửi lại, shop tạm ngưng, nhập lại hàng và phiếu giao. Tạo phiếu trả và hoàn tiền chưa có, thuộc các phần sau.
  - [x] **T07e** · Đánh giá, yêu thích, lượt xem, hội thoại, tin nhắn và thông báo. [Spec](../../specs/003-store-scope-engagement/spec.md), [test hai shop](../../apps/api/tests/integration/storeScopeEngagement.test.ts) dùng một tài khoản ở hai shop, kiểm thông báo, chat cùng khóa, đánh giá công khai và danh sách yêu thích. Chưa có báo cáo doanh thu nên chưa có gì để tách ở phần thống kê.
- [x] **T08 ← 06** · Workers, Socket.IO, Redis, AI. Kiểm từng kênh với event trùng và thiếu scope. Đóng kết nối chưa tách được.
  - [x] **T08a** · Sự kiện và worker. Sự kiện gửi đi có `storeId`, chỉ phát loại đã có nơi nhận. [Spec](../../specs/004-store-scope-events/spec.md), [test hai shop](../../apps/api/tests/integration/storeScopeEvents.test.ts) kiểm phát lại, sự kiện đơn hàng chưa ai nhận và dọn ảnh. Redis chỉ giữ dữ liệu của nền tảng nên không đổi.
  - [x] **T08b ← 08a** · AI service. Chat, gợi ý và chỉ mục chỉ dùng dữ liệu của một shop, API gửi shop khi gọi AI. Sự kiện hỏng hoặc thiếu shop vào hàng cách ly. [Spec](../../specs/005-store-scope-ai/spec.md), test hai shop [trên HTTP](../../apps/ai-service/tests/test_store_scope.py), [trên PostgreSQL](../../apps/ai-service/tests/test_store_scope_integration.py) và [cho chỉ mục](../../apps/ai-service/tests/test_catalog_index.py).
  - [x] **T08c** · Socket.IO. Kết nối gắn với một shop, tên phòng có shop. Quyền kiểm lại mỗi 30 giây, mất quyền thì ngắt (phần còn lại của S2), và khung chat tự nối lại hoặc báo cho khách. [Spec](../../specs/006-store-scope-realtime/spec.md), [test hai shop](../../apps/api/tests/integration/storeScopeRealtime.test.ts) với kết nối thật.
- [x] **T09 ← 07,08** · Web routes, services, store. Thử hai tab, đổi account, trả phản hồi trễ và deep link cũ với hai shop. Chat công khai và kết nối Socket.IO gửi shop của trang đang xem, và lời dẫn của trợ lý dùng tên shop thay cho HappyShop.
  - [x] **T09a** · Trang mua hàng. Mỗi shop có địa chỉ `/s/{slug}` và API `/shops/{slug}`. Phiên, giỏ, chat và tên trên trang theo shop. Khách có tài khoản đăng nhập được ở shop mới. [Spec](../../specs/007-store-scope-web/spec.md), test hai shop [trên API](../../apps/api/tests/integration/storeScopeWeb.test.ts) và [trên web](../../apps/web/tests/unit/shop/shopStorefront.test.tsx).
  - [x] **T09c ← 09a** · Khu quản trị theo `storeId`. Chủ shop vào đúng shop của mình, nhân viên không thấy shop khác. Trang `/admin` cũ vẫn là của HappyShop. [Spec](../../specs/008-store-scope-admin/spec.md), test hai shop [trên API](../../apps/api/tests/integration/storeScopeAdmin.test.ts) và [trên web](../../apps/web/tests/unit/shop/storeAdmin.test.tsx).

- [x] **T09b ← 07,08** · DB. Bỏ mặc định `store_id = happyshop` trong DB và trong `shopScope()` để mọi lệnh ghi thiếu shop đều lỗi. Schema lên revision 6. [Spec](../../specs/009-store-scope-required/spec.md), test trên [mọi bảng](../../apps/api/tests/integration/multiStoreSchema.test.ts) và [mọi model](../../apps/api/tests/unit/databaseV2ShopScope.test.ts).

**Mốc 1b** · Đạt bài A ở các module đã mở. Chưa bật đăng ký bên ngoài.

## Tạo và phát hành thủ công

- [x] **T10 ← 02,09** · API stores. Tạo shop, ngành mặc định, điểm vào trang nháp. Shop mới có sẵn danh mục theo giải pháp, `GET /me/stores` kèm vai trò. Schema lên revision 7. [Spec](../../specs/012-store-create/spec.md), test [S1, S4, lệnh trùng đồng thời và danh sách shop](../../apps/api/tests/integration/storeCreate.test.ts).
- [x] **T11 ← 10** · Web studio. Thẻ ngành, lỗi slug ngay tại ô, chuyển shop bằng một lần đăng nhập và tiếp tục sau đăng nhập. [Spec](../../specs/013-store-switcher/spec.md), test [danh sách và form](../../apps/web/tests/unit/storePortfolio.test.tsx), [hết phiên](../../apps/web/tests/unit/shop/storeStudioSession.test.tsx) và [khu quản trị](../../apps/web/tests/unit/shop/storeSwitcher.test.tsx).
- [x] **T11b ← 10** · DB. Index cho danh sách đơn và sản phẩm của một shop. Đo cho thấy chỉ thêm hai index thì đơn của chi nhánh ít bán chậm đi, nên bốn index mới thay bốn index cũ. Schema lên revision 8. [Spec](../../specs/014-shop-lists/spec.md), [số đo](../../specs/014-shop-lists/research.md), test [kế hoạch của từng danh sách](../../apps/api/tests/integration/storeListIndexes.test.ts).
- [x] **T11c ← 11b** · DB. Khóa chính của 44 bảng thuộc shop mở đầu bằng `store_id`. `account_roles` giữ khóa `id` vì vai trò toàn nền tảng không thuộc shop nào. Mã thanh toán, vận chuyển và sự kiện vẫn duy nhất toàn hệ thống. `id` còn một unique riêng cho tới T12b. Schema lên revision 9. [Spec](../../specs/015-shop-primary-keys/spec.md), [ADR-0005](../adr/0005-shop-primary-keys.md), test [dạng khóa](../../apps/api/tests/integration/multiStoreSchema.test.ts).
- [x] **T12 ← 10,11c** · API catalog, inventory-transfer. Sản phẩm của cả bốn hồ sơ có lựa chọn, SKU có giá riêng, chi nhánh bật hoặc tắt nhận hàng, API nhập tồn và danh sách công khai lọc theo SKU. Schema lên revision 10. [Spec](../../specs/016-product-options/spec.md), [hợp đồng](../../specs/016-product-options/contracts/product-api.md), test [C1, C2, C3, C4, C6](../../apps/api/tests/integration/storeProducts.test.ts).
- [x] **T12b ← 12** · API, AI. Mọi câu SQL nêu shop cho từng bảng. Test tích hợp đỏ khi một câu quên, câu cố ý đọc mọi shop phải ghi lý do. Bỏ unique riêng của `id` ở 42 bảng, hàng đợi sự kiện có index theo loại. Schema lên revision 11. [Spec](../../specs/017-shop-in-every-query/spec.md), [số đo](../../specs/017-shop-in-every-query/research.md), [kiểm tra](../../apps/api/tests/integration/support/shopScope.setup.ts).

**Mốc 2a** · Chủ shop mở được nháp thật và có sản phẩm với tồn đúng.

- [x] **T13a ← 11,12** · Web. Form sản phẩm dựng từ hồ sơ của 18 loại hàng, SKU tự lập, sửa tồn tại chỗ, danh sách tìm ở máy chủ. [Spec](../../specs/018-product-form/spec.md), test [luật của form](../../apps/web/tests/unit/products/productForm.test.ts) và [màn hình](../../apps/web/tests/unit/products/productPage.test.tsx).
- [x] **T13b ← 13a** · API, Web. Trang chủ, danh sách, chi tiết, giỏ và đơn theo SKU, bộ lọc lấy từ hàng đang bán. [Spec](../../specs/019-shop-by-sku/spec.md), test [danh sách](../../apps/web/tests/unit/commerce/productsPage.test.tsx), [chi tiết](../../apps/web/tests/unit/commerce/productDetails.test.tsx) và [API](../../apps/api/tests/integration/storeProducts.test.ts).
- [x] **T13c ← 13b** · API, DB, Web. Bỏ API sản phẩm theo cỡ kiểu cũ, `product_variants.size_id` và bảng `sizes`. Tồn kho, yêu cầu nhập hàng và phiếu chuyển nêu đủ lựa chọn của SKU. Schema lên revision 12. [Spec](../../specs/020-remove-sizes/spec.md), test [migration](../../apps/api/tests/integration/dropSizesMigration.test.ts) và [kho](../../apps/api/tests/integration/storeProducts.test.ts).
- [x] **T13d ← 13b** · API, Web. Trang chủ dựng từ khối, bốn bảng màu, hai cặp chữ, bốn kiểu danh sách và hai kiểu chi tiết theo cấu hình trang phiên bản 2. [Spec](../../specs/021-storefront-blocks/spec.md), test [trang chủ](../../apps/web/tests/unit/storefront/shopPage.test.tsx), [màu](../../apps/web/tests/unit/ui/themes.test.ts) và [API](../../apps/api/tests/integration/storeScopeWeb.test.ts).
- [x] **T14 ← 13d** · API storefront. Lưu revision, kiểm version, publish và restore. [Spec](../../specs/022-publish-shop/spec.md), [test F2, F3 và lỗi trước commit](../../apps/api/tests/integration/storefrontPublish.test.ts).
- [x] **T15 ← 14** · Web studio và API stores. Kiểm điều kiện mở, ngưng, gỡ trang và khôi phục qua link public. Cùng spec 022, test [S3 và F4](../../apps/api/tests/integration/storefrontPublish.test.ts), [màn hình soạn](../../apps/web/tests/unit/studioEditor.test.tsx), [trang xem thử](../../apps/web/tests/unit/shop/shopPreview.test.tsx). F1 trên cả bốn giải pháp kiểm lại ở T18.

**Mốc 2b** · Mở được shop Mây không cần mô hình AI và không cần deploy mới.

## Các giải pháp còn lại

- [x] **T16 ← 15** · Catalog và Web furniture. Đăng sofa không size, lọc 180 cm và xem điểm nhận. Thử C2. [spec 023](../../specs/023-four-solutions/spec.md).
- [x] **T17 ← 15** · Catalog và Web electronics. Hai cấu hình, đổi giá, bảng so sánh và bảo hành 0 tháng. Thử C3. Cùng spec 023, [khối so sánh](../../apps/web/tests/unit/storefront/shopPage.test.tsx).
- [x] **T18 ← 16,17** · Catalog và Web general. Chọn hồ sơ theo danh mục và đổi bộ lọc. Kiểm C1–C7, F1 trên cả bốn giải pháp, gồm ảnh lỗi và hết hàng. Cùng spec 023, [C1–C7](../../apps/api/tests/integration/storeProducts.test.ts), [F1](../../apps/api/tests/integration/storefrontPublish.test.ts).

**Mốc 3** · Thêm ngành không thay code tính tiền.

## Agent thiết kế

- [x] **T19 ← 02** · Contracts, AI và API. Fixture dùng chung, parser Pydantic/Zod. Chặn thuộc tính lạ và dữ liệu sai kiểu.
- [x] **T20 ← 19,11** · AI intake và Web. Mô tả ngắn, hỏi lại, chọn hộ, xác nhận shop. Thử AI1, AI9 và ngành chưa hỗ trợ.
- [x] **T21 ← 19,14** · API store-builder. Tạo phiên, lệnh, hạn mức và hủy. Bảng lượt là hàng đợi, không dùng outbox. Kiểm quyền, chống trùng và lease với AI7–8.

**Mốc 4a** · Mọi thao tác nền đều có chủ, shop, deadline và giới hạn.

- [x] **T22 ← 21** · AI và worker. Tạo bộ ba hoặc một bản sửa. Test provider giả lập, đổi thứ tự khối, mất quyền, timeout, AI6. [Spec 024](../../specs/024-store-assistant/spec.md).
- [x] **T23 ← 18,20,22** · Web studio. Chọn phương án, xem trước, sửa một vùng và quay lại. Thử AI2–3.
- [x] **T24 ← 23** · API storefront và Web. Áp dụng giao dịch có version, xem thay đổi và sửa tay tiếp. Thử AI4–5. Bài B và C cần người dùng thật nên làm ở T35. [Spec 025](../../specs/025-assistant-studio/spec.md).

**Mốc 4b** · Agent không có quyền xuất bản, sửa dữ liệu kinh doanh hoặc truy cập shop khác.

## Từ đặt đến nhận hàng

- [x] **T25 ← 15** · Web cart và API commerce. Giỏ theo shop và SKU, gửi lại không cộng hai lần, hai tab không ghi đè nhau. Shop đã đóng còn cho khách cũ xem đơn. [Spec](../../specs/026-shop-cart/spec.md), test [giỏ trên PostgreSQL](../../apps/api/tests/integration/databaseV2CartMutation.test.ts), [gộp giỏ](../../apps/web/tests/unit/guestCartSessionMerge.test.ts), [shop đã đóng](../../apps/web/tests/unit/shop/closedShop.test.tsx).
- [x] **T26 ← 25** · API commerce. Báo giá và checkout theo chi nhánh, voucher, price_override và hold. Khách chọn trả tiền mặt khi nhận hoặc VNPay. Schema lên revision 14. [Spec](../../specs/027-quote-checkout/spec.md), test [báo giá và đặt hàng](../../apps/api/tests/integration/quoteCheckout.test.ts).
- [x] **T27 ← 26** · Web checkout. Xử lý đổi giá, thiếu hàng, hết hạn và xác nhận lại. Kiểm không tạo đơn đôi. Test [trang đặt hàng](../../apps/web/tests/unit/commerce/checkoutPage.test.tsx).

**Mốc 5a** · Một SKU cuối chỉ giữ cho một khách.

- [x] **T28 ← 26** · API commerce. Thêm nhánh cash_pickup, xác nhận và sẵn sàng. Kiểm đơn cũ chưa phân loại bị chặn an toàn.
- [x] **T29 ← 28** · API commerce, payment, inventory-transfer. Thu tiền và bàn giao nguyên tử. Thử O3, cả tổng 0đ.
- [x] **T30 ← 28** · Worker expiry. Tự hủy đơn bỏ dở và nhả voucher. Thử O4, tranh chấp xác nhận và hết hạn.

**Mốc 5b** · Đối chiếu order, payment, hold và movement sau cả thành công lẫn lỗi.

- [x] **T31 ← 29,30** · API payment. Cấu hình VNPay riêng từng shop, kiểm IPN cũ, callback khác merchant, đối soát trễ và hoàn thủ công. Thử O4 với event lặp. Tài khoản riêng của từng shop: schema revision 15, [spec](../../specs/029-shop-vnpay/spec.md), test [hai shop hai tài khoản](../../apps/api/tests/integration/shopVnPay.test.ts). Hoàn tiền, đơn có sự cố và đối soát: schema revision 16, [spec](../../specs/030-refund-reconcile/spec.md), test [hoàn và đối soát](../../apps/api/tests/integration/refunds.test.ts). Chưa thử với tài khoản VNPay thật.
- [x] **T32 ← 31** · Web admin. Danh sách cần xử lý, bàn giao và hoàn. Kiểm đúng quyền từng chi nhánh. [Spec](../../specs/031-orders-reports/spec.md), test [danh sách và báo cáo](../../apps/api/tests/integration/shopOperations.test.ts).
- [x] **T33 ← 27,32,18** · Reports và Web. Tổng hợp theo fulfilled_at, so sánh với dữ liệu mẫu ở biên ngày. Cùng spec và test với T32. Bài D chạy trọn trong T35.

**Mốc 5c** · Có doanh số đúng đơn đã giao và đường xử lý ngoại lệ.

## Thử kín và phát hành

Ngày 29/12/2026 · [Biên bản kiểm tra](evidence/audit-2026-12-29.md) và [kế hoạch R01–R09](audit-plan-2026-12-29.md) bổ sung cho T37–T39. [Đã kiểm tra cục bộ 8 mục kỹ thuật](evidence/r01-r09-2026-12-29.md). R07 còn chờ hai chủ shop và 20 người mới.

- [x] **T34 ← 24,33** · DB và vận hành. Diễn tập từ revision 4 tới 17 giữ nguyên mọi số tổng. Bản cũ chạy lại được trên bản sao lưu và bị chặn trên database đã nâng cấp. [Spec 032](../../specs/032-release-rehearsal/spec.md), [biên bản](evidence/release-rehearsal-2026-12-26.md), [test](../../apps/api/tests/integration/releaseRehearsal.test.ts).
- [x] **T35 ← 34** · QA. Bài A, C, D, E, F, G đạt. Bài B mới xong phần ca lỗi, 20 đầu bài với Gemini thật và chủ shop chuyển sang T37. [Biên bản](evidence/acceptance-2026-12-26.md), [spec 033](../../specs/033-release-acceptance/spec.md).
- [x] **T36 ← 35** · Vận hành. Lệnh `ops:check` báo giao dịch chưa rõ, bộ thử tải, runbook tắt riêng AI và một shop. Landing chạy được khi mọi phần khác dừng. Còn phải chọn hạ tầng thật cho landing và kênh báo. Cùng spec với T35.

**Mốc 6a** · Không có lỗi cách ly dữ liệu, thất thoát tiền hoặc xuất bản trái ý.

- [ ] **T37 ← 36** · Product. Bài B với Gemini thật đạt 58/60 bài chính và 6/8 bài giữ kín. Bản cuối đạt 20/20 bài chính. Tám bài đã lộ dùng để kiểm tra hồi quy, đạt 8/8 theo tiêu chí cũ và 7/8 khi kiểm cả khối điểm nhận ở H5. Sau khi sửa, H5 đạt 2/2. [Số liệu](evidence/assistant-briefs-2026-12-27.md) · [Hướng dẫn thử](pilot-guide.md). Đọc lại PRD với hai chủ shop thật (chuyển từ T01), rồi thử với 20 người theo PRD, lưu số đo và vướng mắc theo ngành.
- [ ] **T38 ← 37** · Vận hành. Chỉ sau khi duyệt phát hành, mở lần lượt từng shop trong danh sách pilot và kiểm tra lỗi.
- [ ] **T39 ← 38** · Product và kỹ thuật. Review kết quả 14 ngày, chốt ưu tiên P1 và điều kiện M5.

**Mốc cuối** · Có quyết định tiếp tục, sửa hoặc dừng dựa trên kết quả thử nghiệm.
