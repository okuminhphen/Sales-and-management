# Kết quả xử lý các module còn lại — 19/10/2026

Kết quả bổ sung ngày 20/10, các lỗi sửa tiếp và phần còn chờ: [báo cáo tiếp nối](remaining-module-continuation-2026-10-20.md). Các số liệu bên dưới được giữ làm lịch sử ngày 19/10.

Phạm vi người dùng đã chốt: hoàn thiện và kiểm thử chức năng hiện có; trang chủ không hứa tính năng chưa hỗ trợ; giữ quyền hủy đơn, voucher, refund và quyền đánh giá hiện tại. Tài liệu này đối chiếu 63 ID của [kịch bản ban đầu](remaining-module-scenarios-2026-10-19.md). Báo cáo yêu thích/đánh giá/giỏ hàng ở [đợt trước](favorites-reviews-cart-implementation-2026-10-19.md).

## Thay đổi đã triển khai

- Trang chủ có retry catalog, fallback ảnh và đường dẫn banner nội bộ an toàn. Ba lối vào dùng danh sách sản phẩm/sắp xếp thực; bỏ mác Mới theo vị trí, lời hứa cá nhân hóa, form newsletter giả và lời hứa giao hàng/đổi trả chưa hỗ trợ.
- Checkout dùng arithmetic DECIMAL cùng giỏ hàng; giữ phần lẻ và số tiền lớn. Có retry điểm nhận/capabilities, giữ draft, chặn submit khi giỏ chưa đồng bộ hoặc điểm nhận chưa hợp lệ. Sửa ảnh lỗi và tràn ngang mobile do tên điểm nhận dài.
- Bỏ qua phản hồi cũ của tồn kho, nhân viên, đơn hàng, yêu cầu kho và phiếu chuyển khi đổi phạm vi hoặc đã có mutation mới. Chi tiết chi nhánh đổi context sẽ có form riêng, không để kết quả A đóng form B.
- Khóa đồng bộ thao tác lưu/xóa danh mục, kích thước, sản phẩm, banner, tạo yêu cầu kho và xác nhận/hủy đơn. Không dựa riêng vào việc React kịp render nút disabled.
- Lưu sản phẩm nhiều bước báo rõ ID/phần đã lưu và tình trạng compensation; đợi các lệnh variant kết thúc trước compensation. Giữ dấu kết quả chưa rõ để chặn tạo lại mù quáng trong cùng tab; dừng các bước tiếp khi đổi phiên quản trị.
- Yêu cầu kho mất acknowledgement giữ dấu riêng theo chi nhánh qua reload. Danh sách có tải lại/đối chiếu và xác nhận mở khóa thủ công; acknowledgement cũ không xóa dấu của lệnh mới. Đây không phải idempotency phía máy chủ.
- Logout không lặp và không xóa phiên mới bởi phản hồi phiên cũ. Notification tách scope/generation, chống mark-read lặp và giữ đường retry.
- Bot giữ nội dung khi lỗi và chặn submit lặp. Chat realtime lọc đúng hội thoại, hợp nhất history/live không làm mất tin, tham gia lại phòng khi reconnect, giữ client message key khi retry, giới hạn 5.000 ký tự và cho retry lỗi load/EC.
- Dashboard và biểu đồ dùng cùng tháng theo `Asia/Ho_Chi_Minh`, tổng tiền vẫn chính xác; giữ định nghĩa doanh thu từ đơn COMPLETED. Ảnh lịch sử đơn và ảnh preview banner có fallback.

Các file sản xuất chính nằm ở `apps/web/src/components/{Home,PaymentPage,Navigation,NotificationInbox,ChatBot,ChatRealTime,ManageProducts,ManageBanners,ManageOrders}`, `pages/{OrderDetailsPage,CategoryPage,SizePage,BranchDetail,StockRequestCreatePage,StockRequestPage}`, `store/slices/{inventory,employee,order,stockRequest,transferReceipt,product}Slice.ts`, `services/{productService,stockRequestService,catalogMutationError,stockRequestRecovery}.ts` và các mapper/biểu đồ dashboard. Không thêm dependency, migration hoặc thay public REST/Socket contract.

## Cách đọc bằng chứng

`W` = test tại `apps/web/tests/unit/` (React/jsdom, Redux, service và HTTP adapter điều khiển được). `U` = `apps/api/tests/unit/`. `D` = `apps/api/tests/integration/` chạy với MySQL/Redis thật khi được yêu cầu. Một số HTTP test dùng repository/provider giả; tên D không tự có nghĩa mọi dependency là thật. `B` = smoke test bằng trình duyệt thật, mô tả bên dưới.

“Đã kiểm” chỉ xác nhận những assertion được liệt kê, không tự đồng nghĩa mọi bước của kịch bản hai trình duyệt đã chạy end-to-end. Những điều chỉnh phạm vi và phần chưa xác minh được ghi riêng.

## Đối chiếu 63 ID

| ID | Kết quả và bằng chứng cụ thể | Giới hạn/điều chỉnh |
| --- | --- | --- |
| TC01 | Đã sửa; W `storefront/homeRecovery.test.tsx`: retry tải catalog; B ngắt API thật rồi phục hồi bằng nút thử lại | Không cần reload toàn trang |
| TC02 | Điều chỉnh theo lựa chọn người dùng; W `storefront/homeRecovery.test.tsx`; B vào URL `sort=name-asc`, select hiển thị Tên A–Z | Không thêm schema bộ sưu tập |
| TC03 | Đã bỏ nhãn Mới theo vị trí và tiêu đề cá nhân hóa; W `storefront/homeRecovery.test.tsx` | Không triển khai recommendation mới |
| TC04 | Bỏ form thu email không có dịch vụ, thay link liên hệ; W `storefront/home.test.tsx`; B không có email input | Không phát sinh subscription/email |
| TC05 | Đã sửa fallback hero và kiểm URL; W `storefront/homeRecovery.test.tsx`, U `catalogBannerCommandV2Service.test.ts` | Home giữ điều hướng nội bộ, URL ngoài về `/products` |
| TC06 | W `storefront/homeRecovery.test.tsx`: empty/error/loading; B mobile/desktop không tràn | Danh mục trống kiểm bằng fixture component |
| AUTH01 | Bổ sung U `otpExpiryAndResend.test.ts`: TTL 5 phút challenge, TTL 10 phút token, resend vô hiệu challenge pending cũ; D `otpConcurrency.test.ts` gồm Redis | Không gọi email/reCAPTCHA thật, không giả định resend thu hồi mọi token đã xác minh trước đó |
| AUTH02 | Bổ sung D `remainingAuthSecurityHttp.test.ts`: hai token hợp lệ đăng ký cùng email, HTTP 200/409, một account/customer/grant, release claim bên thua; W `registerOtp.test.tsx` | Hai request HTTP đồng thời, không phải hai cửa sổ browser |
| AUTH03 | W `apiSessionBoundary.test.ts`, `sessionDataIsolation.test.ts`, `commerce/accountSessionExpiry.test.tsx`; U `v2AuthMiddleware.test.ts` | Tách admin/customer và bỏ 401 cũ; chưa chạy lại mọi tổ hợp hai tab trên browser |
| AUTH04 | Đã sửa; W `logoutOwnershipRecovery.test.tsx`: một lệnh, giữ phiên khi lỗi, response cũ không logout phiên mới; B login/logout fixture thành công | Không bổ sung logout mọi thiết bị |
| PAY01 | Đã sửa; W `commerce/checkoutCases.test.tsx`: `0.1001 × 3`, số tiền lớn; B `129000.1001 × 6 = 774000.6006`; D `databaseV2OnlinePickupCheckout.test.ts` | Server quyết định tổng cuối |
| PAY02 | Đã sửa; W `commerce/checkoutCases.test.tsx`: retry branches/capabilities, giữ người nhận/voucher, chặn giỏ lỗi; B capability tắt chặn đặt hàng | Không có cấu hình VNPay live tại local |
| PAY03 | D `databaseV2InventoryReservation.test.ts`, `databaseV2PaidHoldLifecycle.test.ts`, `databaseV2OnlinePickupCheckout.test.ts`; W checkout giữ draft khi lỗi | Kiểm concurrency/hold tại DB; không mô tả là browser hai khách đồng thời |
| PAY04 | W `checkoutRecovery*.test.ts`, `commerce/paymentStatus.test.tsx`; D `databaseV2PaymentAttempt.test.ts`, `databaseV2PaidHoldLifecycle.test.ts` | Callback/redirect giả lập, không thanh toán thật |
| PAY05 | D `databaseV2VoucherClaim.test.ts`, U `voucherPricingV2*.test.ts`; W `commerce/paymentPage.test.tsx` | Giữ claim/release và refund hiện có; provider giả lập |
| ORD01 | D `orderV2Http.test.ts`, `databaseV2OrderQuery.test.ts`: scope DB/customer và không lộ detail khác chủ; W `orderV2Contract.test.ts` | Bổ sung bảo vệ reducer trong `resourceContextRaces.test.ts`; không coi đây là browser B mở mọi URL của A |
| ORD02 | Bổ sung W `commerce/orderPaginationRecovery.test.ts`: trên 100 đơn, lỗi page 2 phải thất bại toàn bộ và retry; W `commerce/ordersPage.test.tsx`, `sessionDataIsolation.test.ts` | Back/filter UX hiện có được giữ, chưa đo mọi tổ hợp browser |
| ORD03 | Đã sửa ảnh; W `commerce/orderDetailMediaRecovery.test.tsx`, `commerce/orderDetailsPage.test.tsx`, `resourceContextRaces.test.ts` | Không thêm polling/hủy đơn cho khách |
| CHAT01 | Đã sửa; W `botFailureRecovery.test.tsx`; D `chatbotRoutes.test.ts`: proxy riêng, lỗi provider an toàn | Bot là API stateless; không hứa DB message/client-key cho bot |
| CHAT02 | D `databaseV2ConversationHandoff.test.ts`, `databaseV2ConversationMessage.test.ts`, các socket authorization tests | Staff claim/handoff UI chưa có; không thêm workflow mới. Kiểm ownership/handoff API hiện có |
| CHAT03 | Đã sửa; W `chatRealtimeRecovery.test.tsx`, `chatRealtimeSocket.test.tsx`; D `databaseV2ConversationMessage.test.ts` | History/live/reconnect điều khiển được; DB dedupe được kiểm riêng |
| CHAT04 | W `botFailureRecovery.test.tsx`, `chatRealtimeRecovery.test.tsx`: tiếng Việt/script dưới dạng text và maxlength; W `chatAccountSwitch.test.tsx` | Không có browser mobile gửi chat đến nhân viên thật |
| NOTI01 | Đã sửa; W `notificationInboxRecovery.test.tsx`: dedupe, lỗi trang sau/retry, đóng/mở; D `databaseV2Notification.test.ts`: cursor timestamp/ID | Concurrency được kiểm ở component/DB |
| NOTI02 | W `notificationInboxRecovery.test.tsx`: mark-read lỗi giữ retry và chống lặp; D `databaseV2Notification.test.ts`: mark-read idempotent | Không gọi hệ thống push ngoài |
| NOTI03 | Đã sửa; W `notificationInboxRecovery.test.tsx`, `notificationReadiness.test.ts`, `apiSessionBoundary.test.ts`; D `databaseV2Notification.test.ts`: owner | Không chỉ dựa vào ẩn menu |
| INFO01 | W `storefront/contentPages.test.tsx`; B About/Contact ở 375/1280px, href mailto/tel và Tab từ email sang phone, Xem sản phẩm điều hướng đúng | Không gọi điện/gửi mail thật |
| INFO02 | **Chưa xác nhận thông tin kinh doanh ngoài repo**: email, số điện thoại, giờ và SLA phản hồi đang là nội dung hard-code | Cần chủ shop xác nhận; không tự tạo giá trị hoặc backend ticket |
| DASH01 | D `databaseV2OrderQuery.test.ts`, U `orderQueryV2Service.test.ts`; W `admin/adminNavigation.test.ts` | Scope số liệu kế thừa truy vấn order; không phải kiểm browser từng KPI của hai branch |
| DASH02 | Bổ sung W `admin-operations/dashboardPartialLoadUi.test.tsx`: lỗi một nguồn không giả thành dữ liệu đầy đủ, retry cả hai | Có state session tests chung |
| DASH03 | Đã sửa; W `admin-operations/dashboardVietnamBoundary.test.ts`, `admin/dashboardMappers.test.ts` và biểu đồ | Tháng VN thống nhất; không đổi revenue/refund policy |
| CAT01 | Đã sửa; W `admin-operations/productPartialMutation.test.ts`, `productCreateRecovery.test.ts`: retained ID, compensation được xác nhận/mất ack, reload chặn POST mới | Client guard trong cùng tab; không thay chuỗi REST bằng transaction phân tán |
| CAT02 | Đã sửa; cùng W trên và `manageProducts.test.ts`: ID/phần metadata đã commit, form giữ lỗi/draft; dừng bước sau đổi admin | Phải đọc lại sản phẩm để đối chiếu phần đã lưu |
| CAT03 | D `catalogV2Http.test.ts`, `databaseV2CartMutation.test.ts`, `databaseV2CartQuery.test.ts`; B sản phẩm ngừng bán cảnh báo và checkout disabled | Snapshot lịch sử kiểm qua W `orderV2Contract.test.ts`; không hard delete |
| CAT04 | D `catalogV2Http.test.ts`; U `catalogProductMediaV2Service.test.ts`: sai quyền/bytes, rollback và commit-ack loss | Cloudinary giả lập; không upload provider thật |
| META01 | U `catalogSizeCommandV2Service.test.ts`, D `catalogV2Http.test.ts`: validation/conflict theo policy; W form giữ lỗi | Category không có policy cấm mọi tên trùng; không thêm unique constraint mới. Chưa thêm race hai admin nhập cùng tên ở UI |
| META02 | D `catalogV2Http.test.ts`: size đang tham chiếu không xóa; category hierarchy/reference giữ policy | Không chuyển restrict thành cascade; stale-delete browser chưa kiểm độc lập |
| META03 | Đã sửa; W `admin-operations/categorySubmission.test.tsx`, `sizeSubmissionRace.test.tsx`: hai submit cùng render chỉ một write | Dialog chặn đóng khi pending; không giả lập click xuyên modal như hành vi browser hợp lệ |
| INV01 | U `inventoryBranchQueryV2Service.test.ts`, `inventoryAdjustmentV2Service.test.ts`; D `inventoryV2Http.test.ts`; W `admin-operations/inventoryPage.test.ts` | Scope API/DB được kiểm; chưa làm browser manager A gọi từng endpoint B |
| INV02 | D `databaseV2InventoryAdjustment.test.ts`: replay movement, giảm không vượt active hold, cạnh tranh chỉ một thắng; `databaseV2InventoryBalanceQuery.test.ts` | Trang Inventory hiện chỉ đọc, không có form adjustment để test UI |
| INV03 | Đã sửa W `resourceContextRaces.test.ts`: A chậm không thay B, clear bỏ response cũ | Phần draft adjustment không áp dụng UI hiện có |
| REQ01 | Đã sửa; W `stockRequestSubmissionRace.test.tsx`, `stockRequestUncertain.test.ts`, `stockRequestReconciliation.test.tsx`; U `stockRequestV2Service.test.ts`, D `databaseV2StockRequest.test.ts` | Lệnh create chưa có server idempotency; phải đối chiếu khi mất ack, không tự POST lại |
| REQ02 | Đã sửa list race trong W `resourceContextRaces.test.ts`; D `databaseV2StockRequest.test.ts`: chỉ pending/creator, approve rồi sửa/xóa bị 409 | Chưa chạy browser song song sửa-vs-duyệt; service transition được kiểm |
| REQ03 | D `databaseV2StockRequest.test.ts`: duyệt đồng thời chỉ một linked transfer; `databaseV2TransferReservation.test.ts`: cạnh tranh last unit | Duyệt request tạo transfer PENDING; reservation ở bước duyệt transfer, không đổi policy |
| REQ04 | U `stockRequestV2Service.test.ts`; D `databaseV2StockRequest.test.ts`: scope/creator/reason audit; W `stockRequestAdmin.test.ts`, `stockRequestLifecycle.test.tsx` | Note theo DTO 1..500; không khẳng định browser đã kiểm mọi độ dài |
| TRF01 | D `databaseV2TransferApproval.test.ts`, `databaseV2TransferReservation.test.ts`: xuất một lần, debit/movement/hold đúng, rollback nhiều dòng | Không có hai browser dispatch thật |
| TRF02 | Bổ sung W `admin/transferReceivingBoundaries.test.tsx`: âm/lẻ/tổng lệch bị chặn, 8+1+1 và ghi chú giữ sau 409; D `databaseV2TransferApproval.test.ts` | UI conflict giả lập; DB credit/loss kiểm riêng |
| TRF03 | D `databaseV2TransferApproval.test.ts`: người lập không tự duyệt qua HTTP, hai approver chỉ một nhập kho; W `admin/transferLifecycleActions.test.tsx` | Không thêm vai trò/quyền mới |
| TRF04 | Đã sửa W `resourceContextRaces.test.ts`: late detail/list không phục hồi phiếu cũ; D transfer tests; W lifecycle actions | Không bao trùm mọi modal state ở browser |
| AORD01 | D `orderV2Http.test.ts`, `databaseV2OrderQuery.test.ts`; U `orderCancellationV2Service.test.ts`; W reducer scope | Kiểm API vượt quyền, không chỉ menu |
| AORD02 | D `databaseV2OnlinePickupCheckout.test.ts`, `databaseV2PaidHoldLifecycle.test.ts`, `databaseV2PaymentAttempt.test.ts`: cancel khi payment terminal, giữ hold cho unknown/late callback | Không thêm refund và không coi cancel là đã hoàn tiền; chưa riêng Promise.all cancel-vs-callback |
| AORD03 | Đã sửa W `resourceContextRaces.test.ts`, `admin-operations/adminOrderSubmissionRace.test.tsx`; D `orderLifecycleV2Http.test.ts` | UI hiện hỗ trợ PENDING→CONFIRMED/CANCELLED; không thêm COMPLETED từ admin form |
| BNR01 | Bổ sung W `admin-operations/bannerRecoveryUi.test.tsx`: 503 giữ name/url/dialog; D `databaseV2T28Http.test.ts`, U `catalogBannerMediaLifecycle.test.ts` | Provider fake và commit-loss thật ở DB test |
| BNR02 | U `catalogBannerCommandV2Service.test.ts`; W home safe URLs; B link từ Home giữ origin | Không thay policy URL ngoài của banner administration |
| BNR03 | Đã sửa W `bannerRecoveryUi.test.tsx`: ảnh preview 404 được bỏ, draft giữ; khóa submit lặp | Stale delete/route-unmount không được gọi là browser đã kiểm |
| VCH01 | Bổ sung W `admin-operations/voucherDirectoryUi.test.tsx`: 105 hàng, null unlimited, 12.5%, tìm kiếm; U voucher directory/pricing tests | Directory public không bị giới hạn 100 dòng theo code hiện tại; expiry do server quyết định |
| VCH02 | W `voucherDirectoryUi.test.tsx`: retry lỗi và không có CRUD; W admin navigation; U `voucherDirectoryV2Service.test.ts` | `/voucher/read` là public active-online discovery theo thiết kế; không tự thêm 403 cho manager |
| ORG01 | W `admin-operations/branchManager.test.tsx`, `branchDetail.test.ts`; U `branchV2Service.test.ts` | Mã bất biến, nullable và 400 giữ draft; chưa browser mọi contact field |
| ORG02 | D `identityV2Http.test.ts`: link account/transfer employee, duplicate409 và bỏ grant cũ; `databaseV2RoleManagement.test.ts` | Chưa bổ sung hai admin link cùng lúc trong browser |
| ORG03 | Bổ sung D `remainingAuthSecurityHttp.test.ts`: JWT cũ bị chặn sau deactivation thật qua HTTP dù assignment còn; `databaseV2Employee.test.ts` giữ lịch sử | Không cascade lịch sử; không thêm policy manager cuối |
| ORG04 | Đã sửa W `resourceContextRaces.test.ts`, `admin-operations/branchDetailSaveContext.test.tsx`: employee/branch A không thay/đóng form B | Sử dụng context key và guard completion |
| RBAC01 | U `roleManagementV2Service.test.ts`, D `identityV2Http.test.ts`, `databaseV2AccessContext.test.ts`, W navigation | Grants DB là thẩm quyền, JWT role hint không được tin |
| RBAC02 | D `databaseV2RoleManagement.test.ts`, U `roleManagementV2Service.test.ts`: protected/referenced roles, mapping atomic | Chưa có policy optimistic version cho hai admin edit; giữ last-writer hiện có |
| RBAC03 | Bổ sung D `remainingAuthSecurityHttp.test.ts`: thu hồi grant trong MySQL rồi dùng lại JWT đã cấp, read/write bị chặn; W `apiSessionBoundary.test.ts` | Không biến test interceptor thành bằng chứng revocation; hai lớp được kiểm riêng |

## Kiểm thử trình duyệt thật

Web `localhost:5180`, API `127.0.0.1:8085`, MySQL `sale_and_managements_db_test` cổng 4306. Dùng tài khoản/sản phẩm fixture, không thay `.env`, không dùng tài khoản khách thực.

1. Trang chủ ở viewport 1280 và 375: không tràn ngang, không có form thu email; ba lối vào đúng URL; sắp xếp theo tên hiển thị Tên A–Z.
2. Dừng API test, reload Home thấy lỗi/nút retry; bật lại API, bấm retry và catalog phục hồi mà không reload toàn trang. Ảnh banner lỗi có fallback.
3. About/Contact 375 và 1280: heading/link dùng được, không tràn; href email/phone đúng code, Tab từ email sang phone; link Xem sản phẩm mở catalog. Không gửi email/gọi điện.
4. Đăng nhập fixture; giỏ có product inactive hiển thị cảnh báo và khóa checkout. Bật đúng fixture active, reload và vào checkout: `129000.1001 × 6 = 774000.6006`, ảnh hỏng có placeholder. VNPay chưa cấu hình nên không gửi lệnh đặt hàng.
5. Checkout 375 ban đầu có scrollWidth 514 > 375 do select intrinsic width; sau sửa CSS còn 360 ≤ 375, không có phần tử checkout vượt viewport. Đã chụp lại kết quả.
6. Logout về login; khôi phục fixture inactive, reset viewport, đóng tab và dừng hai server test tạm. Docker hạ tầng được giữ chạy.

Ảnh bằng chứng ở `.local-runtime/remaining-{home-desktop,home-mobile,home-offline,home-recovered,contact-mobile,about-mobile,inactive-cart,checkout-desktop,checkout-mobile}.png`. Đây là ảnh dữ liệu test. Browser không chạy lại đầy đủ toàn bộ 63 hành trình, đặc biệt các phiên quản trị song song và provider thật.

## Lệnh và kết quả cuối

- `npm test --workspace @sales/api -- --testTimeout=30000 --hookTimeout=60000 --reporter=json --outputFile=../../.local-runtime/remaining-full-api.json`: **701/701 pass, 0 skipped**. Bật cả `RUN_DATABASE_V2_TESTS=true`, `RUN_INFRASTRUCTURE_TESTS=true`, migration target và MYSQL_DATABASE trùng `sale_and_managements_db_test`; Docker MySQL/Redis thật. OTP/AI/email/media/payment provider mô phỏng có ghi rõ trong test.
- `npm test --workspace @sales/web -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/remaining-full-web.json`: **414/414 pass, 108 file, 0 skipped**, gồm test acknowledgement cũ không mở khóa lệnh mới. Lượt cuối bắt đầu 21:22 ngày 19/10/2026 (giờ Việt Nam).
- `npm run typecheck`: pass cả API thường/strict và web.
- `npm run build`: pass; warning chunk React khoảng 530 kB đã tồn tại, không phải build failure.
- `git diff --check`: pass sau các sửa source và được kiểm lại sau cập nhật tài liệu bàn giao.

Các báo cáo RED/GREEN trong `.local-runtime/` giữ bằng chứng tái hiện trước sửa: home/checkout, communication, admin reproduction, state reproduction, stock uncertain/reconciliation, admin-last-races và last-review. Báo cáo RED là lịch sử phát hiện, không phải trạng thái lỗi cuối.

## Phần không tuyên bố đã hoàn thành ngoài bằng chứng

- INFO02 cần chủ shop xác nhận email/phone/hours/SLA; repo không thể chứng minh các thông tin thực tế này.
- Không có thanh toán VNPay live, gửi email/reCAPTCHA thật, Cloudinary thật, AI thật hoặc browser hai nhân viên claim hội thoại. Các workflow chưa có được giữ ngoài phạm vi theo lựa chọn người dùng.
- Không có server idempotency mới cho catalog/stock-request create. Guard `sessionStorage` chỉ bảo vệ cùng tab; mất acknowledgement phải đối chiếu dữ liệu máy chủ, không có bảo đảm exactly-once giữa thiết bị/tab khác nhau. Yêu cầu kho có UI mở khóa sau đối chiếu; catalog có ID giữ lại thì sửa sản phẩm đó, kết quả POST chưa có ID cần kiểm tra vận hành trước một lần tạo mới.
- Kịch bản ban đầu có các phần quá rộng so với chức năng thật: Inventory chỉ đọc; request approval chưa reserve; bot không lưu message vào DB; voucher directory là public; role edit chưa có version policy. Không thêm tính năng/schema hoặc đổi quyền để làm cho đề xuất ban đầu “pass”.
- Các bước browser chưa thực hiện được ghi từng dòng ở bảng. Bộ test tự động đạt không được diễn giải thành mọi hành trình end-to-end hoặc mọi race liên thiết bị đều đã chạy.

Nhánh `develop`, working tree có nhiều thay đổi từ các đợt trước. Không commit, push, PR hoặc deploy; giữ nguyên thay đổi không liên quan.
