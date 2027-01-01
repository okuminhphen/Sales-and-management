> Biên bản khắc phục và kiểm chứng: [frontend-fixes-2027-01-01.md](frontend-fixes-2027-01-01.md).

# Audit và Kế hoạch Frontend HappyShop · 2026-12-29

- **Nhánh đối chiếu:** `develop` · **Commit:** `3b04ac3`
- **Ngày thực hiện:** `2026-12-29`
- **Phạm vi đã đọc:** `apps/web/src/**`, `apps/web/public/**`, `apps/web/tests/**`, `apps/landing/**`, `scripts/landing/demo.test.cjs` và tài liệu nền trong `docs/platform/**`.
- **Ranh giới tuân thủ:** Chỉ phân tích tĩnh mã nguồn và bộ test trong phạm vi được giao; **không chạy lại bộ test web** (sử dụng kết quả chạy Vitest do Codex cung cấp), không sửa mã nguồn, không commit, không đổi nhánh, không cài gói, không đọc `.env`/bí mật, không đụng cơ sở dữ liệu và không gọi dịch vụ thật.

---

## 1. Tóm tắt điều hành

Nền tảng frontend HappyShop trên `develop` có kiến trúc tách shop tương đối kỷ luật: `config/shop.ts` neo `shopBase`/`shopApiPath`/`shopKey` theo từng lần tải trang, `store.ts` có `signOut` và `sessionGuard` ngăn rò rỉ dữ liệu giữa phiên khách và quản trị, `AdminCommandPalette` lọc vai trò và bẫy focus đúng chuẩn, nhóm đối soát tiền (`OrderMoney`, `PaymentSettings`, `SalesReport`) tính số tiền bằng `BigInt`/`DECIMAL(19,4)` chính xác theo ngày Việt Nam, còn `apps/landing` vận hành hoàn toàn ngoại tuyến (phông chữ cục bộ, không gọi mạng ngoài và thoát chuỗi qua `safe()`).

Tuy nhiên, đợt audit trên cả **7 luồng trọng tâm** phát hiện **37 nhóm lỗi chắc chắn** (gồm **3 lỗi P0**, **18 lỗi P1**, **14 lỗi P2**, **2 nhóm P3** đã đối chiếu trực tiếp từng tệp và dòng mã) cùng **13 giả thuyết/rủi ro** cần xác minh thêm với backend, log lỗi chi tiết hoặc trình duyệt thực. Ba vấn đề chặn luồng cấp bách nhất trước pilot T37 với chủ shop thật gồm:

### 1.1. Bằng chứng chạy Vitest từ Codex (Cập nhật bàn giao 2026-12-29)

| Cấu hình chạy (Codex) | Kết quả | Tệp trượt / Timeout | Phân tích đối chiếu mã nguồn |
| --- | --- | --- | --- |
| `VITE_API_ORIGIN=""` và `VITE_SOCKET_URL=""` | **1014 / 1015 đạt** | Trượt `apps/web/tests/unit/studioEditor.test.tsx:412` (`preview:page`) | **Đã xác minh vị trí trượt:** Dòng `412` kiểm tra `expect(post).toHaveBeenLastCalledWith({ type: "preview:page", page: draft.config }, window.location.origin)` ngay sau `ready({ origin: window.location.origin, source: contentWindow })` trên `<iframe src="/stores/42/preview">`. Xem phân tích chi tiết và các nguyên nhân cần đối chiếu log Expected/Received tại `HYP-13`. |
| Cấu hình local mặc định (có biến môi trường ở gốc dự án) | **Timeout trên 3 tệp shop** | `storeAdmin.test.tsx`, `shopPreview.test.tsx`, `shopStorefront.test.tsx` | **Đã xác minh nguyên nhân gốc chắc chắn (`FE-37`):** `apps/web/vite.config.ts:5` đặt `envDir: "../.."`, làm Vitest nạp `VITE_API_ORIGIN` từ `.env` gốc vào `API_BASE_URL` (`constants.ts:1-2`). Ba tệp test này (cùng `storeSwitcher.test.tsx`, `closedShop.test.tsx`) so khớp chính xác chuỗi `url === "/api/v1/..."` nên adapter rơi vào nhánh mặc định `{ EC: 0, DT: [] }`, `ShopProvider` báo lỗi mãi và chờ hết hạn timeout. |

1. **Khách vãng lai không vào được `/cart`** (`FE-01`) vì route `/cart` bị đặt bên trong `<PrivateRoutes />`, trái với thiết kế giỏ khách trên thiết bị (`store-access.md`) và toàn bộ mã `localStorageCart`/`cartSlice`/`Nav`.
2. **`AdminDialog` cướp tiêu điểm bàn phím sau mỗi phím gõ** (`FE-02`) do `useEffect(..., [onClose, open])` chạy lại mỗi lần component cha re-render với `onClose` inline — làm hỏng nhập liệu trên hơn 8 hộp thoại quản trị (hủy đơn, banner, chi nhánh, nhân viên, danh mục, yêu cầu kho, phiếu chuyển kho) và hộp thoại `NotificationInbox`, `PublishPanel`, `StoreAssistant`.
3. **Mất `checkoutRecovery` (`checkoutKey`) khi gặp `INVALID_INPUT` trong chế độ khôi phục đơn chưa rõ** (`FE-03`), cộng với việc `PaymentPage` không kiểm tra định dạng số điện thoại trước khi gửi, có thể làm đứt cơ chế chống đặt trùng đơn.

### Bảng phân bố phát hiện theo 7 luồng

| Luồng kiểm tra | P0 | P1 | P2 | P3 | Giả thuyết | Nổi bật nhất |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1. Đăng nhập & Phiên | 0 | 1 | 1 | 0 | 1 | `FE-04` (`userService` ném `TypeError` khi `EC !== 0`), `FE-21` (returnPath theo `userId` cũ, OTP cũ) |
| 2. Chuyển shop & Cô lập | 0 | 3 | 0 | 0 | 3 | `FE-05` (`getManagedShop`/`getPreviewShop` kẹt màn lỗi khi 404/403), `FE-13` (3 khóa `sessionStorage` thiếu `shopKey`), `FE-37` (`envDir` nạp `VITE_API_ORIGIN` làm timeout bộ test shop) |
| 3. Studio & Ảnh | 0 | 4 | 3 | 0 | 5 | `FE-06` (tự gọi lại AI & đốt hạn mức), `FE-07` (polling tự xóa phiên), `FE-08` (Hero `plain` giữ ảnh ẩn), `FE-09` (thiếu validate ảnh & retry sai), `HYP-13` (trượt `studioEditor.test.tsx:412`) |
| 4. Giỏ & Đặt hàng | 2 | 4 | 3 | 0 | 3 | `FE-01` (`/cart` khóa khách), `FE-03` (xóa `checkoutKey`), `FE-10` (race `quoteToken`), `FE-11` (khóa `cart-add` nuốt lượt thêm), `FE-12`, `FE-14`, `FE-15` |
| 5. Quản trị | 1 | 3 | 4 | 1 | 3 | `FE-02` (`AdminDialog` cướp focus), `FE-16` (lỗi CRUD xóa sạch bảng), `FE-17` (`/admin/stock-request`), `FE-18` (`STORE_OWNER` & nút Duyệt phiếu), `FE-30`, `FE-31` |
| 6. Landing (`apps/landing`) | 0 | 1 | 1 | 1 | 2 | `FE-19` (`Tự chọn mẫu` chạy nhầm `manual=false`, nền `"den"` độ tương phản 1,05:1, thay `root.innerHTML` mất focus/`aria-live`), `FE-32` |
| 7. Mobile, Bàn phím & Trợ năng | 0 | 1 | 2 | 0 | 1 | `FE-20` (`NotificationInbox` chìm dưới chat, radio sao mất focus, `ChatRealTime` vỡ 360px, thiếu `/no-image.png`), `FE-33`, `FE-34` |
| **Tổng (không tính trùng chéo)** | **3** | **18** | **14** | **2** | **13** | **37 lỗi chắc chắn · 13 giả thuyết cần xác minh** |

> Lưu ý: Một số lỗi ảnh hưởng chéo nhiều luồng (ví dụ `FE-02` ảnh hưởng cả Quản trị, Studio và Bàn phím; `FE-12` ảnh hưởng cả Đăng nhập và Giỏ hàng); mỗi lỗi được gắn một mã duy nhất ở luồng gốc và đối chiếu ở bảng tổng hợp.

---

## 2. Phần A — Lỗi chắc chắn (Đã xác minh trực tiếp trên mã nguồn)

### Nhóm P0 — Chặn luồng chính hoặc hỏng thao tác cốt lõi

#### FE-01 · [P0 · Giỏ & Đặt hàng] Khách vãng lai không mở được `/cart` vì route nằm trong `<PrivateRoutes />`
- **File & dòng:**
  - `apps/web/src/routes/AppRoutes.tsx:81-91` (dòng `84`: `<Route path="/cart" element={<StorePage><Cart /></StorePage>} />` nằm trong `<Route element={<PrivateRoutes />}>`)
  - `apps/web/src/routes/PrivateRoutes.tsx:4-9`
  - Đối chiếu thiết kế: `docs/platform/specs/store-access.md:25`
- **Bằng chứng:**
  - Spec `store-access.md:25` quy định khách vãng lai được dùng *"Trang đã xuất bản và giỏ trên thiết bị"*, chỉ chặn checkout và dữ liệu cá nhân.
  - Toàn bộ tầng ứng dụng đều đã hỗ trợ giỏ khách: `App.tsx:64-66` (`loadLocalStorageCart()`), `Nav.tsx` hiển thị link `/cart` và badge số lượng cho khách, `ProductDetails.tsx` cho khách thêm hàng vào `localStorage`, `cartSlice.ts` có nhánh `!userId`, và `Cart.tsx:118-119` có `<CartContent key={userId ?? "guest"} />`.
  - Nhưng `AppRoutes.tsx:81-84` đặt `/cart` bên trong `<PrivateRoutes />`, đẩy mọi khách chưa đăng nhập sang `/login`.
- **Luồng tái hiện:**
  1. Mở trang cửa hàng (HappyShop hoặc `/s/{slug}`) ở trạng thái chưa đăng nhập.
  2. Vào `/product/:id`, bấm **Thêm vào giỏ hàng** → hiện thông báo thêm thành công, biểu tượng giỏ trên thanh điều hướng hiện số `1`.
  3. Bấm vào biểu tượng giỏ (`/cart`).
  4. `PrivateRoutes` lập tức chuyển hướng về `/login` thay vì mở giỏ hàng.
- **Ảnh hưởng:** Khách vãng lai hoàn toàn không thể xem giỏ, chỉnh số lượng hoặc xóa sản phẩm trên thiết bị trước khi đăng nhập.
- **Cách sửa:** Đưa `<Route path="/cart" element={<StorePage><Cart /></StorePage>} />` ra ngoài `<Route element={<PrivateRoutes />}>` (vẫn nằm trong khối `managedStoreId === null && !preview` ở `AppRoutes.tsx:76-94`). Giữ `/payment` trong `<PrivateRoutes />` để khi bấm **Tiến hành thanh toán**, khách được chuyển sang `/login` kèm `state.from = "/payment"` và tự động gộp giỏ khách.
- **Test cần có:** Thêm test cấp route trong `apps/web/tests/unit/commerce/appRoutes.test.ts` hoặc `cartPage.test.tsx`: render `AppRoutes` ở trạng thái chưa đăng nhập tại `/cart`, xác nhận hiển thị sản phẩm từ `localStorage`, sửa/xóa được dòng hàng, và bấm thanh toán chuyển sang `/login` với đích quay lại `/payment`.

---

#### FE-02 · [P0 · Quản trị / Studio / Bàn phím] `AdminDialog` cướp focus bàn phím sau mỗi phím gõ trên 8+ hộp thoại form và làm hỏng khôi phục tiêu điểm
- **File & dòng:**
  - Nguyên nhân gốc: `apps/web/src/components/admin/AdminOperations/AdminOperations.tsx:205-239`
  - Các hộp thoại chịu ảnh hưởng (truyền `onClose` inline/không memo hóa):
    - `apps/web/src/components/ManageOrders/OrderStepDialog.tsx:66-69` (Hủy đơn / Báo sự cố; `data-autofocus` ở nút `"Quay lại"`)
    - `apps/web/src/components/ManageBanners/ManageBanners.tsx:174` (Thêm/Sửa banner; `data-autofocus` ở `"Hủy"`)
    - `apps/web/src/pages/BranchManagerPage/BranchManager.tsx:128, 228` (Thêm/Sửa chi nhánh; `data-autofocus` ở `"Hủy"`)
    - `apps/web/src/pages/BranchDetail/BranchDetail.tsx:199-203` (Thêm/Sửa nhân viên; `data-autofocus` ở `"Hủy"`)
    - `apps/web/src/pages/CategoryPage/Category.tsx:149` (Thêm/Sửa danh mục; `data-autofocus` ở `"Hủy"`)
    - `apps/web/src/pages/StockRequestPage/StockRequestPage.tsx:171, 254` (Sửa yêu cầu kho; nhảy focus về nút `"Đóng hộp thoại"`)
    - `apps/web/src/pages/StockRequestAdminPage/StockRequestAdminPage.tsx:102` (Từ chối yêu cầu kho; `data-autofocus` ở `"Hủy"`)
    - `apps/web/src/pages/TransferReceiptPage/TransferReceiptPage.tsx:139` (Từ chối phiếu chuyển; `data-autofocus` ở `"Hủy"`)
    - `apps/web/src/components/NotificationInbox/NotificationInbox.tsx:69` (Re-render khi đánh dấu đã đọc / tải thêm)
    - `apps/web/src/pages/StoreStudio/PublishPanel.tsx:63-66` và `apps/web/src/pages/StoreStudio/StoreAssistant.tsx:182-185` (Hộp thoại xác nhận bị cướp focus nếu cha re-render khi tải nền xong)
- **Bằng chứng:**
  - `AdminOperations.tsx:205-239`: `useEffect` có mảng phụ thuộc `[onClose, open]`, ghi lại `previouslyFocused = document.activeElement`, đặt `window.setTimeout(() => { initial?.focus(); }, 0)` mà **không lưu ID để `clearTimeout` khi cleanup**, và trong cleanup gọi `previouslyFocused?.focus()`.
  - Khi người dùng gõ 1 ký tự trong input bên trong dialog, component cha cập nhật state và re-render với closure `onClose` mới → `useEffect` chạy cleanup rồi chạy lại `setTimeout(..., 0)` → giật focus ra khỏi ô nhập về nút `[data-autofocus]` (`"Hủy"` / `"Quay lại"`). Đồng thời `previouslyFocused` bị ghi đè bằng phần tử bên trong dialog nên khi đóng hộp thoại, focus rơi về `document.body`.
- **Luồng tái hiện:**
  1. Mở bất kỳ hộp thoại nhập liệu nào phía trên (ví dụ `Quản lý banner` → **Thêm banner**, hoặc `Đơn hàng` → **Hủy**).
  2. Click vào ô **Tên banner** hoặc **Lý do hủy**, gõ 1 ký tự (ví dụ `"A"`).
  3. Focus lập tức nhảy sang nút **Hủy** / **Quay lại**. Gõ tiếp phím Cách (`Space`) hoặc `Enter` sẽ kích hoạt nút đó và đóng hộp thoại, mất dữ liệu đang nhập.
- **Ảnh hưởng:** Gần như toàn bộ hộp thoại nhập liệu trong khu quản trị không thể gõ văn bản liên tục bằng bàn phím; hộp thoại thông báo và Studio mất khôi phục focus. Bộ test cũ bỏ lọt vì chỉ gọi `fireEvent.change` một lần với chuỗi hoàn chỉnh mà không kiểm tra focus sau `setTimeout(0)`.
- **Cách sửa:** Lưu `onClose` trong `useRef` (`onCloseRef.current = onClose`), gọi `onCloseRef.current()` trong `handleKeyboard`, rút mảng phụ thuộc `useEffect` về chỉ `[open]`, hủy timer bằng `window.clearTimeout(timer)` trong cleanup, và xử lý trường hợp `document.activeElement` nằm ngoài `dialogRef` trong bẫy phím `Tab`.
- **Test cần có:** Trong `apps/web/tests/unit/admin-operations/adminOperations.test.tsx`, render `<AdminDialog open onClose={() => ...}>` cùng `<input>` có state điều khiển từ cha, chạy fake timers/flush `setTimeout(0)` sau mỗi lần gõ ký tự, khẳng định focus vẫn nằm ở `<input>` và khi đóng dialog focus quay về nút mở ban đầu.

---

#### FE-03 · [P0 · Giỏ & Đặt hàng] `INVALID_INPUT` trong chế độ khôi phục đơn chưa rõ xóa mất `checkoutRecovery` (`checkoutKey`) và `PaymentPage` thiếu validate số điện thoại client-side
- **File & dòng:**
  - `apps/web/src/components/PaymentPage/PaymentPage.tsx:83-85, 95, 105-110`
  - `apps/web/src/services/checkoutService.ts:50-53`
  - `apps/web/src/utils/customerPhone.ts:1-7` (đã dùng ở `Register.tsx:28` và `accountForm.ts:1` nhưng bỏ quên ở `PaymentPage.tsx`)
- **Bằng chứng:**
  - `PaymentPage.tsx:84` chỉ kiểm tra rỗng (`!contact.recipientName || !contact.recipientPhone`), không kiểm tra `isValidCustomerPhone(contact.recipientPhone)`.
  - `checkoutService.ts:51-53` đưa `"INVALID_INPUT"` vào tập `refusals` (giả định máy chủ luôn kiểm tra đơn cũ trước khi trả lỗi này).
  - `PaymentPage.tsx:106-109`: hễ `isRefusal(problem)` là `true` thì gọi ngay `remember(null)`, xóa sạch `checkoutRecovery` (chứa `checkoutKey` gốc).
- **Luồng tái hiện:**
  1. Khách đặt hàng với số điện thoại hợp lệ → `PaymentPage.tsx:95` lưu `checkoutRecovery` (`checkoutKey = K1`, `orderId: null`).
  2. Máy chủ tạo đơn thành công nhưng kết nối rớt trước khi trả phản hồi. Giao diện vào chế độ khôi phục (`"Chưa rõ lần đặt trước đã tạo đơn hay chưa..."`).
  3. Khách tải lại trang (họ tên và SĐT không được lưu trong `CheckoutDraft`), nhập lại tên nhưng gõ nhầm SĐT thiếu số (`"0901234"`) rồi bấm **Gửi lại lần đặt trước**.
  4. `PaymentPage` không chặn SĐT sai ở client; máy chủ kiểm tra schema trả `400 INVALID_INPUT` trước bước đối chiếu idempotency.
  5. `isRefusal` khớp `"INVALID_INPUT"` → `remember(null)` **xóa `checkoutKey = K1`**. Nếu giỏ trong Redux chưa tải lại (còn dòng cũ), sửa SĐT và bấm đặt lại sẽ sinh **`checkoutKey = K2` mới và tạo đơn trùng**; nếu đã reload với giỏ rỗng, khách bị đẩy ra màn hình `"Chưa có sản phẩm để đặt"`.
- **Ảnh hưởng:** Phá vỡ tính chống đặt trùng (idempotency) của checkout chỉ vì một lỗi gõ nhầm SĐT trong bước khôi phục; đồng thời lãng phí vòng gọi API và re-quote khi nhập sai SĐT ở luồng đặt thường.
- **Cách sửa:**
  1. Validate `recipientPhone` bằng `isValidCustomerPhone` ngay tại `PaymentPage.tsx` (hiện `CUSTOMER_PHONE_ERROR` tại `FormField` SĐT) trước khi gọi `placeOrder`.
  2. Không xóa `recovery` đang ở trạng thái chưa rõ (`orderId === null`) khi gặp `INVALID_INPUT` (kiểm tra `isRefusal(problem) && (!recovery || problem.code !== "INVALID_INPUT")`).
- **Test cần có:** Trong `apps/web/tests/unit/commerce/checkoutPage.test.tsx`: (a) SĐT sai định dạng bị chặn ngay tại form với `CUSTOMER_PHONE_ERROR` và không gọi `placeOrder`; (b) khi đang có `recovery` (`orderId: null`) mà `placeOrder` trả `400 INVALID_INPUT`, `checkoutRecovery` vẫn được giữ nguyên và lần gửi lại sau khi sửa SĐT vẫn dùng `checkoutKey` ban đầu.

---

### Nhóm P1 — Lỗi nghiêm trọng (Dữ liệu, phiên, AI quota, chuyển shop, quản trị, landing, a11y)

#### FE-04 · [P1 · Đăng nhập] `userService` ném `TypeError` khi `EC !== 0`, làm chết nhánh đọc `EM` của `userSlice` và báo nhầm lỗi mất kết nối
- **File & dòng:**
  - `apps/web/src/services/userService.ts:23-47, 69-88` (`adaptCustomerSession`, `adaptCustomerProfile`)
  - `apps/web/src/store/slices/userSlice.ts:69-75, 86-94`
  - `apps/web/src/utils/apiMessage.ts:77-80` (`loginErrorMessage`)
  - Đối chiếu cách làm đúng ở `apps/web/src/services/authService.ts:48-51` và mock che lỗi ở `apps/web/tests/unit/commerce/customerLoginRecovery.test.tsx:190`
- **Bằng chứng:**
  - `authService.ts:48` (`loginAdmin`) trả nguyên response khi `+response.data.EC !== 0` trước khi parse DTO, còn `userService.ts:25-28` (`adaptCustomerSession`) và `:35-38` (`adaptCustomerProfile`) ném ngay `TypeError("Invalid V2 customer session/profile response")` khi `Number(response.data.EC) !== 0`.
  - Khi `loginUser` ném `TypeError`, `userSlice.ts:69-71` trở thành mã chết; luồng nhảy vào `catch` gọi `loginErrorMessage(error)` (`apiMessage.ts:78`), thấy `!isAxiosError(error)` nên trả chuỗi `"Không thể kết nối đến máy chủ"` thay vì dịch `EM` (kể cả lỗi reCAPTCHA). Tương tự `updateUserThunk` rơi về chuỗi chung `"Lỗi khi cập nhật thông tin"` thay vì dịch `Username already exists` từ `EM`.
- **Luồng tái hiện:** Bất kỳ phản hồi HTTP 200 nào từ `/login` hoặc `/user/update/:id` có `EC !== 0` (hoặc payload thiếu trường) đều bị biến thành `"Không thể kết nối đến máy chủ"` / lỗi chung thay vì thông báo nghiệp vụ thực tế.
- **Ảnh hưởng:** Sai lệch thông báo lỗi đăng nhập/cập nhật hồ sơ; bộ test `customerLoginRecovery.test.tsx:190` mock trực tiếp `loginUser` trả `{ data: { EC: 1, DT: null, EM: ... } }` nên không phát hiện sự không tương thích giữa `userService` và `userSlice`.
- **Cách sửa:** Giống `authService.ts:48`: trong `adaptCustomerSession` và `adaptCustomerProfile`, nếu `Number(response.data.EC) !== 0` thì trả nguyên `response` cho caller xử lý `EM`; chỉ ném `TypeError` khi `EC === 0` mà dữ liệu `DT` sai hợp đồng.
- **Test cần có:** Thêm unit test gọi thẳng `loginUser` và `updateUserById` với adapter HTTP trả 200 `{ EC: 1, EM: "Xác minh reCAPTCHA thất bại", DT: null }` và `{ EC: 1, EM: "Username already exists", DT: null }`, khẳng định `userSlice` nhận đúng thông điệp thay vì `"Không thể kết nối đến máy chủ"`.

---

#### FE-05 · [P1 · Chuyển shop & Quản trị] `getManagedShop` và `getPreviewShop` không xử lý 404/403, khiến người dùng kẹt ở màn lỗi mạng không có đường về `/studio`
- **File & dòng:**
  - `apps/web/src/services/shopService.ts:25-32` (`getPreviewShop`), `37-43` (`getManagedShop`) — đối chiếu `getShop` ở dòng `12-23`
  - `apps/web/src/providers/ShopProvider.tsx:57-97` (`managed`, `LoadedShop`, `MissingShop`)
- **Bằng chứng:**
  - `ShopProvider.tsx:95-96` trong `<MissingShop />` đã chủ động hiển thị link `<a href="/studio">Về danh sách cửa hàng</a>` khi `storeStudioEnabled && managedStoreId !== null`.
  - Tuy nhiên `getManagedShop` (`shopService.ts:38-43`) không bắt HTTP `404`/`403` (`STORE_NOT_FOUND` / mất quyền) để trả `null` như `getShop` (`shopService.ts:20`). Mọi lỗi 404/403 ném thẳng `AxiosError`, khiến `LoadedShop` (`ShopProvider.tsx:73`) đặt trạng thái `"failed"`, hiển thị *"Chưa mở được cửa hàng — Vui lòng kiểm tra kết nối và thử lại"* chỉ có nút **Thử lại** — không có link `/studio` và không có nút đăng xuất.
  - Tương tự, `getPreviewShop` (`shopService.ts:26-32`) khi gặp 404 (ví dụ mở link preview của shop khác theo bài nghiệm thu F4 hoặc revision không tồn tại) cũng rơi vào `"failed"` báo lỗi mạng thay vì `"missing"`.
- **Luồng tái hiện:** Đang đăng nhập quản trị, mở `/stores/999999/admin` (ID hợp lệ về cú pháp nhưng không tồn tại hoặc không thuộc quyền) hoặc `/stores/999999/preview` → API trả 404/403 → màn hình kẹt ở `"Chưa mở được cửa hàng"` với duy nhất nút **Thử lại** vô hiệu.
- **Ảnh hưởng:** Vi phạm quy tắc `store-access.md` ("URL sai dẫn về danh sách chứ không mở shop khác"); làm người dùng lầm tưởng mất mạng và không có lối thoát về danh sách shop.
- **Cách sửa:** Trong `getManagedShop` và `getPreviewShop`, bắt `404` (hoặc `STORE_NOT_FOUND` / `403` phân biệt với `401`) để trả `null` cho `LoadedShop` hiển thị `<MissingShop />` kèm liên kết `/studio`; đồng thời trên trạng thái `"failed"` khi `managedStoreId !== null && storeStudioEnabled`, bổ sung thêm liên kết phụ về `/studio`.
- **Test cần có:** Mở rộng `apps/web/tests/unit/shop/storeAdmin.test.tsx` và `shopPreview.test.tsx`: giả lập `GET /api/v1/stores/7` trả 404/403 và `GET /storefront/revisions/999/preview` trả 404, khẳng định hiện `"Không tìm thấy cửa hàng"` và liên kết `"Về danh sách cửa hàng"` (`/studio`).

---

#### FE-06 · [P1 · Studio & Ảnh] `StoreAssistant` tự động gọi lại `propose(description)` mỗi khi `session` về `null`, xóa thông báo lỗi và đốt hạn mức AI
- **File & dòng:**
  - `apps/web/src/pages/StoreStudio/StoreAssistant.tsx:100-104`
  - `apps/web/src/pages/StoreStudio/useDesignSession.ts:26, 48, 62, 71`
- **Bằng chứng:**
  - `StoreAssistant.tsx:104`: `useEffect(() => { if (session === null && enough(description)) propose(description); }, [session === null]);` không có cờ một lần (`useRef`).
  - `useDesignSession.ts:26` đặt `setProblem(...)` rồi `setSession(null)` nếu `designs.latest(storeId)` thất bại; dòng `71` đặt `setSession(null)` khi `SESSION_CLOSED` / `SESSION_NOT_FOUND`; dòng `48` đặt `setSession(null)` khi polling gặp bất kỳ lỗi có `code`.
  - Khi `session` chuyển từ đối tượng sang `null` (hoặc từ `undefined` sang `null` do lỗi `latest`), effect ở dòng `104` tự động gọi `propose(description)` → `run()` ở dòng `62` xóa sạch `problem` và gửi `POST /design-sessions` ngoài ý muốn.
- **Luồng tái hiện:**
  1. Tạo shop mới bằng mô tả AI (`description = "Bán bàn ghế"`) → `StoreAssistant` mở với `description` và đã có 3 phương án.
  2. Chờ phiên hết hạn (`404 SESSION_NOT_FOUND`), bấm **Sửa phương án** (hoặc gặp 503 ngay lúc tải `designs.latest`).
  3. `setSession(null)` lập tức kích hoạt `propose(description)` tự chạy lại lượt tạo 3 phương án mới bằng mô tả cũ.
- **Ảnh hưởng:** Xóa sạch cảnh báo hết phiên/lỗi mạng, bỏ qua chỉnh sửa mới nhất trên `brief`, tự động trừ hạn mức AI hằng ngày (`runsLeft`) hoặc dính `409 RUN_IN_PROGRESS`.
- **Cách sửa:** Thêm `const autoAsked = useRef(false);` và tách trạng thái `latestLoadedEmpty` (chỉ tự đề xuất 1 lần duy nhất khi `designs.latest` thành công và trả `null`, không bao giờ tự gọi sau lỗi hoặc sau khi một phiên đã từng tồn tại).
- **Test cần có:** Trong `apps/web/tests/unit/studioAssistant.test.tsx`: (a) `GET /design-sessions` trả 503 phải hiện lỗi, không gọi `POST /design-sessions`; (b) sau khi đã mở phiên với `description`, nhận `404 SESSION_NOT_FOUND` ở bước refine phải giữ thông báo hết phiên và không tự tạo phiên mới.

---

#### FE-07 · [P1 · Studio & Ảnh] `useDesignSession` phá hủy phiên đang mở và dừng polling vĩnh viễn khi gặp bất kỳ mã lỗi backend nào
- **File & dòng:** `apps/web/src/pages/StoreStudio/useDesignSession.ts:45-50` (đối chiếu dòng `71`)
- **Bằng chứng:**
  - Trong `look()` (dòng `47-48`): `const { code, message, details } = studioError(cause); if (code) { setProblem({ code, message, details }); setSession(null); return; }`.
  - Bất kỳ phản hồi lỗi có JSON `error.code` nào (như `503 ASSISTANT_UNAVAILABLE`, `503 SERVICE_UNAVAILABLE`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`) đều thỏa `if (code)` → gọi `setSession(null)` và thoát vòng polling.
- **Luồng tái hiện:** Đang có phiên gồm 3 phương án và gửi yêu cầu sửa (`refine`). Trong lúc polling `GET /design-sessions/:id`, máy chủ tạm trả `503` kèm `{ error: { code: "SERVICE_UNAVAILABLE" } }` → toàn bộ 3 phương án và khung sửa biến mất khỏi màn hình, polling ngừng hẳn dù máy chủ vẫn đang xử lý.
- **Ảnh hưởng:** Mất trạng thái đang làm việc trên UI và vi phạm tiêu chí AI8 (`store-builder.md`) về phục hồi sau lỗi tạm thời.
- **Cách sửa:** Chỉ xóa `session` và dừng polling khi `code` là lỗi kết thúc phiên vĩnh viễn (`SESSION_NOT_FOUND`, `SESSION_CLOSED`, `STORE_NOT_FOUND`, `STORE_SUSPENDED`, hoặc 401/403). Với lỗi tạm (5xx/429/mạng), đặt `setLost(true)` và tiếp tục backoff polling giữ nguyên `session`.
- **Test cần có:** Trong `studioAssistant.test.tsx`: polling nhận `503 { error: { code: "ASSISTANT_UNAVAILABLE" } }` rồi nhận `200 succeeded` ở nhịp kế tiếp phải giữ nguyên phương án hiện có và hoàn tất mượt mà.

---

#### FE-08 · [P1 · Studio & Ảnh] Đổi khối Phần mở đầu (`hero`) từ `"photo"` sang `"plain"` giữ lại `imageAssetId`/`imageAlt` ẩn trong khi gỡ `<PhotoField>`
- **File & dòng:**
  - `apps/web/src/pages/StoreStudio/BlockFields.tsx:50, 113-114`
  - `apps/web/src/pages/StoreStudio/ShopPhotos.tsx:24`
  - `apps/web/src/pages/StoreStudio/pageEditing.ts:71-76, 92`
- **Bằng chứng:**
  - `BlockFields.tsx:50` đổi `style` sang `"plain"` bằng `{ ...block, style }`, giữ nguyên `imageAssetId` và `imageAlt`.
  - `BlockFields.tsx:113` chỉ render `<PhotoField>` khi `block.type === "story" || (block.type === "hero" && block.style === "photo")`.
  - `ShopPhotos.tsx:24` (`selected`) và `pageEditing.ts:92` (`problemsOf`) vẫn đọc `imageAssetId`/`imageAlt` trên khối `hero` dù `style === "plain"`.
- **Luồng tái hiện:**
  1. Ở khối Phần mở đầu, chọn kiểu **Có ảnh**, chọn Ảnh 1 (tùy chọn gõ `"<lỗi>"` vào **Mô tả ảnh**).
  2. Chuyển **Kiểu trình bày** sang **Chỉ có chữ** (`plain`) → khu vực chọn ảnh biến mất.
  3. **Hệ quả A:** Xuống khối Giới thiệu bấm **Xóa ảnh 1** → bị chặn `"Hãy bỏ ảnh khỏi khối đang dùng ảnh này trước khi xóa."` dù không còn khối hiển thị nào dùng ảnh đó.
  4. **Hệ quả B:** Nếu `imageAlt` chứa `<` hoặc `>`, bấm **Lưu bản nháp** báo `"Còn 1 chỗ cần sửa trước khi lưu."` nhưng ô gây lỗi đã bị unmount nên chủ shop không thể sửa.
  5. **Hệ quả C:** Bấm lưu gửi `imageAssetId` ẩn lên `PUT /draft`, có thể bị `400 INVALID_INPUT` hoặc lưu tham chiếu ma khóa xóa ảnh vĩnh viễn (`409 PHOTO_IN_USE`).
- **Ảnh hưởng:** Khóa xóa ảnh, chặn lưu bởi lỗi vô hình hoặc lưu dữ liệu rác vào bản nháp.
- **Cách sửa:** Khi chuyển `hero.style` sang `"plain"` ở `BlockFields.tsx:50`, loại bỏ `imageAssetId` và `imageAlt`; đồng thời trong `tidy()`, `problemsOf()` (`pageEditing.ts`) và `ShopPhotos.selected()` bỏ qua `imageAssetId`/`imageAlt` nếu `block.type === "hero" && block.style === "plain"`.
- **Test cần có:** Trong `apps/web/tests/unit/studioEditor.test.tsx`: chọn ảnh + alt cho Hero `"photo"` → chuyển sang `"plain"` → xác nhận có thể xóa ảnh ở Story, `problemsOf` không báo lỗi alt ẩn, và payload gửi `PUT /draft` không chứa `imageAssetId`/`imageAlt`.

---

#### FE-09 · [P1 · Studio & Ảnh] `ShopPhotos` thiếu kiểm tra loại/dung lượng/giới hạn 100 ảnh phía client và hiện nút `"Thử lại"` cho cả lỗi từ chối vĩnh viễn
- **File & dòng:** `apps/web/src/pages/StoreStudio/ShopPhotos.tsx:113-119, 125-136`
- **Bằng chứng:**
  - `ShopPhotos.tsx:125-129` nhận tệp từ `<input type="file">` và gọi ngay `upload(...)` mà không kiểm tra MIME (`image/jpeg`, `image/png`, `image/webp`), kích thước (`> 0` và `<= 5 MiB`), hay `photos.length >= 100` (trái ngược `ProductPictures.tsx:4-20`).
  - `ShopPhotos.tsx:117` chỉ bỏ `attempt` khi `code === "PHOTO_DELETED"`. Mọi lỗi vĩnh viễn như `PHOTO_TOO_LARGE`, `INVALID_PHOTO`, `PHOTO_LIMIT`, `STORE_SUSPENDED` vẫn giữ nguyên `failure.attempt` và hiện nút **Thử lại**, cho phép gửi lại y hệt tệp sai với cùng `Idempotency-Key`.
- **Luồng tái hiện:** Chọn tệp `.gif` hoặc ảnh 15 MB (qua bộ lọc "All Files") hoặc tải khi đã đủ 100 ảnh → trình duyệt tải toàn bộ tệp lên mạng rồi nhận lỗi từ server và hiện nút **Thử lại** vô nghĩa.
- **Ảnh hưởng:** Tốn băng thông, chờ timeout lâu và gây nhầm lẫn UX rằng bấm Thử lại sẽ thành công.
- **Cách sửa:** Kiểm tra MIME (`image/jpeg`, `image/png`, `image/webp`), `file.size > 0 && file.size <= 5 * 1024 * 1024` và `photos.length < 100` ngay tại `onChange`, báo lỗi tiếng Việt tức thì mà không gắn `attempt`. Trong `catch`, không gắn `attempt` cho các mã lỗi vĩnh viễn (`PHOTO_DELETED`, `PHOTO_TOO_LARGE`, `INVALID_PHOTO`, `PHOTO_LIMIT`, `STORE_SUSPENDED`, `VERIFIED_ACCOUNT_REQUIRED`).
- **Test cần có:** Trong `studioEditor.test.tsx`: kiểm tra từ chối client-side tệp `.gif`, tệp `> 5 MiB`, tệp `0 byte` không gọi `storeStudio.uploadPhoto`; và lỗi server `PHOTO_TOO_LARGE`/`INVALID_PHOTO`/`PHOTO_LIMIT` không hiện nút **Thử lại**.

---

#### FE-10 · [P1 · Giỏ & Đặt hàng] `useCheckoutQuote` có cửa sổ race `loading: false` + `quoteToken` cũ khi đổi lựa chọn, và giữ nguyên báo giá cũ khi báo giá lại thất bại
- **File & dòng:**
  - `apps/web/src/components/PaymentPage/useCheckoutQuote.ts:10-28`
  - `apps/web/src/components/PaymentPage/PaymentPage.tsx:52, 86, 90-91, 188-195, 202`
- **Bằng chứng:**
  - `useCheckoutQuote.ts:10-27` không gắn khóa `(round, text)` vào `state.quote` (khác với mẫu `found?.question !== question` của `ProductsPage.tsx:46-47`).
  - Trong khung render ngay sau khi đổi `branchId`, bỏ voucher hoặc gọi `again()`, `state.loading` vẫn là `false` và `state.quote` vẫn giữ `quoteToken` của lần hỏi trước cho tới khi `useEffect` chạy.
  - Ở nhánh lỗi (`dòng 22`): `setState((before) => ({ ...before, loading: false, failed: true }))` giữ nguyên `before.quote`, nên khi chuyển sang chi nhánh mới mà báo giá lỗi (mất mạng/hết hàng), `CheckoutSummary` và danh sách phương thức thanh toán vẫn hiển thị số tiền và phương thức của chi nhánh cũ.
- **Luồng tái hiện:**
  1. Vào `/payment`, chọn Chi nhánh 2 → báo giá trả `300.000 ₫` + VNPay/Tiền mặt.
  2. Ngắt mạng hoặc đổi sang Chi nhánh 3 gây lỗi `readQuote` → `CheckoutSummary` vẫn hiển thị `Tổng cộng: 300.000 ₫` và radio thanh toán cũ.
  3. Hoặc bấm đặt ngay trong nhịp đổi chi nhánh/bỏ mã → gửi `branchId`/`voucherCode` mới kèm `quoteToken` cũ.
- **Ảnh hưởng:** Hiển thị sai tổng tiền/phương thức thanh toán khi báo giá lỗi; phát sinh lỗi `PRICE_CHANGED`/token lệch không đáng có.
- **Cách sửa:** Lưu `{ key, quote, failed }` với `key = \`${round}:${text}\`` trong `useCheckoutQuote`; tính đồng bộ trong lúc render `const fresh = state.key === currentKey; const loading = enabled && !fresh; const quote = fresh && !state.failed ? state.quote : null; const failed = fresh && state.failed;`.
- **Test cần có:** Trong `checkoutPage.test.tsx`: (a) sau khi báo giá chi nhánh A thành công, đổi sang chi nhánh B và cho `readQuote` lỗi → khẳng định `CheckoutSummary` không hiển thị tổng tiền cũ và phương thức cũ ẩn đi; (b) xác nhận `loading` chuyển `true` đồng bộ ngay nhịp đổi `branchId`/bỏ voucher.

---

#### FE-11 · [P1 · Giỏ & Đặt hàng] Khóa `cart-add:*` dính trong `sessionStorage` sau lỗi đọc lại giỏ + reload làm rơi lượt `"Thêm vào giỏ hàng"` tiếp theo nhưng vẫn báo thành công
- **File & dòng:**
  - `apps/web/src/services/cartOperations.ts:24-39, 43-59`
  - `apps/web/src/store/slices/cartSlice.ts:81-91`
- **Bằng chứng:**
  - `cartOperations.ts:31` lưu `sessionStorage.setItem(key, String(quantity))` trước khi gọi `setCartLine`.
  - Sau khi `setCartLine` thành công (dòng `32`), `addToCustomerCart` gọi `readCompleteCart(customerId)` (dòng `53`) rồi mới `sessionStorage.removeItem(key)` (dòng `54`). Nếu `readCompleteCart` lỗi, `key` bị bỏ lại trong `sessionStorage`, và không có nơi nào (`fetchCart`, `update`, `remove`, `logout`) xóa `cart-add:*`.
  - Thêm nữa, ở dòng `53-56`, nếu `assertOwner()` ném lỗi đổi phiên, khối `catch` trần (dòng `56`) nuốt mất lỗi đổi phiên và hiện thông báo `"Đã thêm sản phẩm..."`.
- **Luồng tái hiện:**
  1. Khách đã đăng nhập thêm 1 chiếc SKU 21 (`from = 0` → `sent = 1`). `setCartLine` trả 200 OK, nhưng `readCompleteCart` ngay sau đó lỗi mạng. UI nhắn: *"Hãy tải lại trang..."*. `cart-add:21:21 = "1"` còn nguyên trong `sessionStorage`.
  2. Khách làm theo hướng dẫn: tải lại trang (`fetchCart()` tải về số lượng `1`).
  3. Khách muốn mua thêm 1 (hoặc 3) chiếc SKU 21 nữa, bấm **Thêm vào giỏ hàng**.
  4. `addToServerCart` (`dòng 29`) thấy `from = 1 >= sent = 1` → return ngay mà **không gọi `setCartLine`**!
  5. `addToCustomerCart` đọc lại giỏ (vẫn là `1`), xóa `key`, trả thành công → `ProductDetails.tsx` hiện toast xanh **"Đã thêm sản phẩm vào giỏ hàng."** dù số lượng tăng `0`.
- **Ảnh hưởng:** Mất thao tác thêm hàng hợp lệ kèm thông báo thành công giả.
- **Cách sửa:** Xóa `key` ngay khi `setCartLine` trả 200 thành công (vì ghi đã được máy chủ xác nhận, lỗi `readCompleteCart` không làm lượt ghi bất định); đồng thời xóa các khóa `cart-add:${customerId}:*` mỗi khi `fetchCart` đồng bộ thành công, và không nuốt lỗi `assertOwner()` ở `dòng 56`.
- **Test cần có:** Trong `apps/web/tests/unit/cartCases.test.ts`: mô phỏng `addToCartAsync` lỗi ở bước đọc lại sau `setCartLine`, gọi `fetchCart()` (số lượng 2), sau đó gọi `addToCartAsync({ quantity: 1 })` và khẳng định `setCartLine` được gọi với `{ quantity: 3, from: 2 }`.

---

#### FE-12 · [P1 · Giỏ & Đặt hàng / Đăng nhập] `mergeGuestCart` không xếp hàng trong `runCartOperation`, chạy đua với `App.tsx` `fetchCart()`, bỏ qua `fetchCart()` khi rời `/login` sớm; `App.tsx` gọi giỏ cả trên route `/admin`
- **File & dòng:**
  - `apps/web/src/services/guestCartMerge.ts:5-10`
  - `apps/web/src/App.tsx:50-66`
  - `apps/web/src/components/Login/Login.tsx:44-53`
- **Bằng chứng:**
  - `cartOperations.ts:8` ghi rõ mọi thao tác đọc/ghi giỏ phải đi qua hàng đợi `runCartOperation`, nhưng `guestCartMerge.ts:5-10` gọi thẳng `addToServerCart` ngoài `runCartOperation`.
  - Khi `loginByUser.fulfilled` (hoặc `setUser`) cập nhật `userId`, `App.tsx:57-66` chạy ngay `dispatch(fetchCart())` **song song** với `Login.tsx:49` (`await mergeGuestCart(userId)`).
  - `Login.tsx:45` gắn `ownsSession` với `active.current`; nếu khách rời khỏi `/login` trước khi `mergeGuestCart` xong, dòng `51` thoát sớm và **không gọi `dispatch(fetchCart())`** sau khi gộp xong.
  - Ngoài ra `App.tsx:58` (`if (isStoreStudio || preview || closed) return;`) bỏ sót `isAdminRoute` và `managedStoreId !== null`, nên trên `/admin` (HappyShop, nơi `shopKey("user")` dùng chung `"user"`) nếu tab có phiên khách thì `App.tsx` vẫn gọi `GET /api/v1/cart` mỗi khi vào trang quản trị.
- **Luồng tái hiện:** Khách có hàng trong `localStorage`, đăng nhập → `App.tsx` gọi `fetchCart()` ngay lúc `mergeGuestCart` đang chạy; nếu khách bấm về trang chủ/giỏ hàng trước khi gộp xong, badge giỏ giữ trạng thái rỗng hoặc đụng `409 Conflict` khi chỉnh giỏ.
- **Ảnh hưởng:** Lệch dữ liệu giỏ sau đăng nhập, lỗi `409` khi thao tác giỏ ngay sau đăng nhập, và gọi dư API giỏ ở trang quản trị.
- **Cách sửa:** Bọc `mergeGuestCart` trong `runCartOperation`; trong `Login.tsx:51-52` tách điều kiện `sameLogin(...)` (vẫn `dispatch(fetchCart())`) khỏi `active.current` (chỉ chặn `navigate` và toast); thêm `isAdminRoute || managedStoreId !== null` vào điều kiện bỏ qua ở `App.tsx:58`.
- **Test cần có:** Test tích hợp xác nhận `mergeGuestCart` tuần tự hóa với `fetchCart()`/`updateCartItemQuantityAsync` qua `runCartOperation`, rời `/login` giữa chừng vẫn cập nhật giỏ sau khi gộp xong, và mở `/admin` không gọi `fetchCart()`.

---

#### FE-13 · [P1 · Chuyển shop & Giỏ] Ba khóa `sessionStorage` thiếu `shopKey(...)` vi phạm BR-1 cô lập shop, và rò rỉ cộng đôi giỏ khách giữa 2 tab
- **File & dòng:**
  - `apps/web/src/utils/checkoutRecovery.ts:8` (`checkout-recovery:${customerId}`)
  - `apps/web/src/services/guestCartMerge.ts:7` (`guest-merge:${customerId}:${item.id}`)
  - `apps/web/src/services/cartOperations.ts:44, 36` (`cart-add:${customerId}:${item.productVariantId}`)
  - Đối chiếu spec: `docs/platform/specs/store-commerce.md:11` (BR-1: *"Gộp khi đăng nhập chỉ trong shop đang mở, gắn khóa với shop, khách và dòng local."*)
- **Bằng chứng:**
  - Trong khi `localStorageCart.ts:7`, `productDiscoveryNavigation.ts:3`, `userSlice.ts:130-133` đều bọc qua `shopKey(...)`, cả 3 khóa trên đều không dùng `shopKey(...)`. Do `sessionStorage` tồn tại xuyên suốt điều hướng tải lại trang giữa `/s/shop-a` và `/s/shop-b` trong cùng một tab, các khóa sẽ xung đột khi trùng `customerId` (hoặc tái dùng trạng thái phục hồi giữa hai shop).
  - Thêm nữa, `guest_cart` nằm ở `localStorage` (dùng chung mọi tab) trong khi khóa chống cộng đôi `guest-merge:*` nằm ở `sessionStorage` (riêng từng tab). Nếu Tab 1 mất phản hồi sau khi máy chủ đã ghi gộp (chưa kịp xóa dòng khỏi `localStorage`), đăng nhập ở Tab 2 không thấy khóa `sessionStorage` của Tab 1 → Tab 2 đọc `from = 2` và cộng tiếp thành `4` (hoặc gặp `409` → dòng `36` xóa khóa → retry thành `4`).
- **Luồng tái hiện:** (1) Đặt đơn rớt mạng tại shop A, chuyển sang `/s/shop-b` trong cùng tab với `customerId` trùng → đọc nhầm `checkoutRecovery` của shop A. (2) Có giỏ khách ở `localStorage`, đăng nhập Tab 1 bị rớt phản hồi sau khi server đã ghi, mở Tab 2 đăng nhập cùng tài khoản → số lượng bị nhân đôi.
- **Ảnh hưởng:** Vi phạm yêu cầu cô lập đa shop (BR-1) và gây cộng đôi giỏ khách trên kịch bản đa tab.
- **Cách sửa:** Bọc cả 3 khóa bằng `shopKey(...)`; đồng thời đưa tiến trình `guest-merge` (có TTL ngắn và xóa khi hoàn tất) sang `localStorage` có `shopKey(...)` hoặc điều phối bằng Web Locks để Tab 2 thấy mục tiêu đã gửi của Tab 1.
- **Test cần có:** Bổ sung kiểm tra tiền tố `shop:may-wear:` cho cả 3 khóa trong `apps/web/tests/unit/shop/shopStorage.test.ts`; thêm kịch bản 2 tab (Tab 2 khởi chạy với `sessionStorage` trống sau khi Tab 1 rớt mạng) trong `guestCartSessionMerge.test.ts`.

---

#### FE-14 · [P1 · Giỏ & Đặt hàng] `OrderDetailsPage` nhấp nháy lỗi `"Không tìm thấy đơn hàng"` (`role="alert"`); `OrdersPage` nhấp nháy trạng thái trống và hiện danh sách 1 đơn cũ sau khi xem chi tiết
- **File & dòng:**
  - `apps/web/src/components/OrderDetailsPage/OrderDetailsPage.tsx:58-76`
  - `apps/web/src/components/OrdersPage/OrdersPage.tsx:54-58, 90-99`
  - `apps/web/src/store/slices/orderSlice.ts:64-76, 108-112`
- **Bằng chứng:**
  - `OrderDetailsPage.tsx:66-75`: khi mới mount (`status === "idle"`, `order === null`) hoặc đi từ `/orders/details/9` (`status === "succeeded"`) sang `/orders/details/10` (`order === null`), nhịp render đầu tiên trước `useEffect` lọt xuống dòng `73` và hiển thị `<FeedbackState state="error" title="Không tìm thấy đơn hàng" />` mang `role="alert"`.
  - `OrdersPage.tsx:90-99`: khi mới mount (`status === "idle"`), điều kiện `status === "loading" && orders.length === 0` là `false` → nhấp nháy `"Chưa có đơn hàng"`. Nếu trước đó khách vừa đặt đơn và ghé `/orders/details/9`, `orderSlice.ts:111` đã `upsertOrder` khiến `orders.length === 1` → khi vào `/orders/user/:id`, không hiện trạng thái tải, chỉ hiện `Tất cả 1` (duy nhất đơn #9) và hiện rỗng ở các tab trạng thái khác cho tới khi API danh sách trả về.
- **Luồng tái hiện:** Đặt đơn thành công (chuyển sang `/orders/details/9`) → bấm **Đơn hàng** trên menu → danh sách hiển thị sai chỉ còn 1 đơn không có spinner; hoặc mở trực tiếp `/orders/details/9` → trình đọc màn hình và giao diện nhấp nháy lỗi `"Không tìm thấy đơn hàng"` rồi mới tải.
- **Ảnh hưởng:** Trải nghiệm giật, gây hoang mang khách hàng và phát thông báo lỗi `aria-live="assertive"` sai cho trình đọc màn hình.
- **Cách sửa:** Tách trạng thái trong `orderSlice` (`listStatus`, `listLoaded`, `detailStatus`, `loadedDetailId`) hoặc theo dõi `requestedOrderId` ở `OrderDetailsPage`; chỉ kết luận `"Không tìm thấy đơn hàng"` sau khi request của đúng `validOrderId` đã kết thúc, và hiện loading ở `OrdersPage` khi `!listLoaded`.
- **Test cần có:** Dùng `orderReducer` thật trong `orderDetailsPage.test.tsx` và `ordersPage.test.tsx` để kiểm tra render đầu ở `status: "idle"`, chuyển `/orders/details/9` → `/orders/details/10`, và chuyển `/orders/details/9` → `/orders/user/7`.

---

#### FE-15 · [P1 · Giỏ & Đặt hàng] `PaymentPage` không làm mới giỏ (`fetchCart()`) khi mount hoặc sau `resolvePrevious`
- **File & dòng:**
  - `apps/web/src/components/PaymentPage/PaymentPage.tsx:23, 40-41, 97, 126-144`
  - `apps/web/src/App.tsx:58-66`
- **Bằng chứng:** `Cart.tsx:50` gọi `dispatch(fetchCart())` khi mount, nhưng `PaymentPage.tsx` không gọi. `App.tsx` chỉ gọi `fetchCart()` khi `userId` thay đổi. Do đó: (1) đổi giỏ ở Tab 2 rồi vào `/payment` ở Tab 1 sẽ báo giá và đặt theo giỏ cũ; (2) nếu `addToCartAsync` vừa lỗi ở trang sản phẩm (đặt `cart.status = "error"`), vào thẳng `/payment` bị chặn bởi `cartReady = false` với lỗi cũ; (3) `resolvePrevious` (`dòng 126-137`) xóa `recovery` nhưng không tải lại giỏ.
- **Luồng tái hiện:** Thêm một sản phẩm đã ngừng bán (gây `cart.status = "error"`), vào trực tiếp `/payment` → bị chặn `"Chưa đồng bộ được giỏ hàng"` dù giỏ hiện tại vẫn hợp lệ; hoặc sửa giỏ ở Tab 2 rồi mở `/payment` ở Tab 1 → gửi đơn với số lượng cũ.
- **Ảnh hưởng:** Khách báo giá/đặt sai giỏ giữa hai tab hoặc bị kẹt màn lỗi cũ ở bước thanh toán.
- **Cách sửa:** Gọi `void dispatch(fetchCart())` khi `PaymentPage` mount (nếu có `userId`) và ngay sau `remember(null)` trong `resolvePrevious`.
- **Test cần có:** Trong `checkoutPage.test.tsx`: xác nhận mở `/payment` (và bấm kiểm tra đơn cũ xong) tự động gọi `fetchCart()` và tự gỡ lỗi `cart.error` cũ.

---

#### FE-16 · [P1 · Quản trị] Lỗi CRUD nhân viên và lỗi tải chi tiết phiếu chuyển ghi đè `state.error` chung, xóa sổ toàn bộ bảng danh sách
- **File & dòng:**
  - `apps/web/src/store/slices/employeeSlice.ts:156-158, 169-171, 180-182`
  - `apps/web/src/pages/BranchDetail/BranchDetail.tsx:172, 177, 207`
  - `apps/web/src/store/slices/transferReceiptSlice.ts:175-179, 194-199`
  - `apps/web/src/pages/TransferReceiptPage/TransferReceiptPage.tsx:124, 132-133`
  - Biến thể cùng mẫu: `apps/web/src/store/slices/branchSlice.ts:129-132, 147-150` + `BranchManager.tsx:194`; và thông báo lỗi trùng 2 nơi ở `Category.tsx:142, 150`.
- **Bằng chứng:**
  - `createEmployeeThunk.rejected` / `updateEmployeeThunk.rejected` / `deleteEmployeeThunk.rejected` ghi lỗi mutation vào `state.employee.error` — cũng chính là prop `error={error}` của `<DataTableShell>` ở `BranchDetail.tsx:177`. Khi có lỗi (ví dụ trùng mã nhân viên `409`), `DataTableShell` gỡ hoàn toàn bảng nhân viên thành lỗi `"Không thể tải dữ liệu"`, đồng thời `BranchDetail.tsx:172` và `:207` hiện thêm 2 banner `role="alert"` trùng lặp (tổng 3 lần). Đóng dialog vẫn không khôi phục được bảng.
  - Tương tự, `fetchTransferReceiptDetail.rejected` (`transferReceiptSlice.ts:198`) ghi vào `state.transferReceipt.error` dùng chung với `DataTableShell` ở `TransferReceiptPage.tsx:124`, xóa sổ toàn bộ bảng phiếu chuyển kho chỉ vì 1 lần bấm **Xem** bị lỗi.
- **Luồng tái hiện:**
  1. Vào `Chi tiết chi nhánh` (đã có danh sách nhân viên) → **Thêm nhân viên** trùng mã → trả 409 → bảng nhân viên phía sau bị thay bằng màn lỗi; bấm **Hủy** vẫn mất bảng.
  2. Vào `Phiếu chuyển kho` → bấm **Xem** một phiếu bị lỗi 404/503 → đóng hộp thoại → bảng phiếu chuyển kho bị thay bằng màn lỗi.
- **Ảnh hưởng:** Mất ngữ cảnh làm việc trên toàn trang chỉ vì một thao tác form hoặc xem chi tiết lỗi.
- **Cách sửa:** Chỉ dùng `state.error` (hoặc `listError`) cho hành động tải danh sách; tách `detailError` riêng trong `transferReceiptSlice.ts` và không ghi lỗi `create/update/delete` vào `state.error` của `employeeSlice`/`branchSlice` (vì UI đã `.unwrap()` bắt `mutationError`). Chặn hiển thị banner ngoài dialog bằng `mutationError && !formOpen` tại `BranchDetail.tsx:172` và `Category.tsx:142`.
- **Test cần có:** Thêm test giao diện cho `BranchDetail` và `TransferReceiptPage` khẳng định khi thêm/sửa nhân viên lỗi 409 hoặc xem chi tiết phiếu lỗi 503, bảng danh sách phía sau vẫn hiển thị đầy đủ và không nhân đôi `role="alert"`.

---

#### FE-17 · [P1 · Quản trị & Định tuyến] Route `/admin/stock-request` bỏ qua đường dẫn, mở sai tab và thiếu `allowedRoles={ADMIN_ROLES}`
- **File & dòng:**
  - `apps/web/src/routes/AppRoutes.tsx:61-64`
  - `apps/web/src/pages/AdminPage/AdminPage.tsx:63-64, 107, 113-115`
  - `apps/web/src/utils/adminReturnPath.ts:4-5`
- **Bằng chứng:**
  - `AppRoutes.tsx:64`: `<Route path="/admin/stock-request" element={<AdminLayout><AdminPage /></AdminLayout>} />` không redirect sang `/admin?tab=stock-request` (khác dòng `63` của `/admin/products`) và **không truyền `allowedRoles={ADMIN_ROLES}`** (khác dòng `61`).
  - `AdminPage.tsx:63-64` chỉ đọc `searchParams.get("tab")`, không đọc `location.pathname`, nên `/admin/stock-request` mở tab `home` (`dashboard` hoặc `inventory`) thay vì `stock-request`. Bấm sang tab khác sẽ tạo URL `/admin/stock-request?tab=orders` mà `adminReturnPath.ts:4-5` từ chối khi hết phiên.
  - Với vai trò không có màn hình quản trị (như `CUSTOMER_SUPPORT`), `AdminLayout.tsx:27` bỏ qua kiểm tra vì `allowedRoles` rỗng, đẩy thẳng vào `AdminPage.tsx:114` (`"Phiên quản trị không hợp lệ"`) — **không có nút Đăng xuất và không có điều hướng thoát**.
- **Luồng tái hiện:** Đăng nhập `INVENTORY_STAFF` rồi vào `/stores/7/admin/stock-request` → mở nhầm `Tồn kho` thay vì `Yêu cầu tồn kho`; đăng nhập `CUSTOMER_SUPPORT` vào cùng URL → kẹt ở màn lỗi không có nút Đăng xuất.
- **Ảnh hưởng:** Link cũ/bookmark `/admin/stock-request` hỏng, gãy `adminReturnPath` khi chuyển tab, và tạo bẫy kẹt không đăng xuất được cho vai trò ngoài danh sách.
- **Cách sửa:** Đổi `AppRoutes.tsx:63-64` sang truyền đầy đủ `allowedRoles={ADMIN_ROLES}` và cho `/admin/stock-request` redirect `<Navigate replace to="/admin?tab=stock-request" />`.
- **Test cần có:** Thêm route test cho `/stores/7/admin/stock-request` với `INVENTORY_STAFF`, `STORE_OWNER` và `CUSTOMER_SUPPORT`.

---

#### FE-18 · [P1 · Quản trị & RBAC] `Role.tsx` bỏ sót `STORE_OWNER` khỏi `SYSTEM_ROLE_CODES`; `TransferReceiptPage` hiện nút Duyệt/Từ chối cho mọi vai trò và thiếu khóa chống bấm đúp
- **File & dòng:**
  - `apps/web/src/pages/RolePage/Role.tsx:16-23, 67-80, 222, 241-242` (đối chiếu `apps/web/src/config/adminRoles.ts:2-8`)
  - `apps/web/src/pages/TransferReceiptPage/TransferReceiptPage.tsx:94-112, 128`
- **Bằng chứng:**
  - `Role.tsx:16-23` liệt kê 6 vai trò hệ thống nhưng **thiếu `"STORE_OWNER"`**. Do đó thẻ KPI `"Vai trò tùy chỉnh"` đếm nhầm `STORE_OWNER` và các nút Sửa/Xóa ở dòng `STORE_OWNER` không bị vô hiệu hóa.
  - `TransferReceiptPage.tsx:128` hiển thị nút **Duyệt** và **Từ chối** cho mọi phiếu `pending` mà không kiểm tra `isShopWideRole(adminInfo.role)` (dù màn hình này mở cho cả `INVENTORY_STAFF` và `BRANCH_MANAGER` theo `adminNavigation.ts:61`, và ngay dòng `134` `TransferLifecycleActions` lại truyền `globalActor={isShopWideRole(adminInfo.role)}`). Đồng thời `runMutation` (`dòng 94`) không có kiểm tra `mutating` hay `useRef` chống bấm đúp.
- **Luồng tái hiện:**
  1. `SUPER_ADMIN` vào `Vai trò và quyền` → thấy `STORE_OWNER` bị tính là vai trò tùy chỉnh và bấm được Sửa/Xóa.
  2. `INVENTORY_STAFF` vào `Phiếu chuyển kho` → thấy nút Duyệt/Từ chối trên phiếu `pending`, bấm xác nhận rồi mới bị server trả 403; hoặc bấm đúp nhanh phát 2 request duyệt/từ chối/hủy.
- **Ảnh hưởng:** Lệch phân quyền giao diện (RBAC UI), sai số liệu vai trò và nguy cơ gửi trùng lệnh duyệt/hủy phiếu chuyển kho.
- **Cách sửa:** Thêm `"STORE_OWNER"` vào `SYSTEM_ROLE_CODES` ở `Role.tsx:16-23` (kèm `useRef` chống submit đôi); ở `TransferReceiptPage.tsx:128` chỉ hiển thị nút Duyệt/Từ chối phiếu `pending` cho vai trò được cấp quyền (tối thiểu `isShopWideRole(adminInfo.role)` theo quyền API) và thêm `mutationBusy = useRef(false)` trong `runMutation`.
- **Test cần có:** Tạo bộ test mới cho `Role.tsx` (chưa có test nào) kiểm tra `STORE_OWNER` bị khóa Sửa/Xóa; tạo component test cho `TransferReceiptPage.tsx` kiểm tra hiển thị nút theo vai trò `INVENTORY_STAFF` vs `STORE_OWNER` và chống bấm đúp đồng bộ.

---

#### FE-19 · [P1 · Landing] Ba lỗi trọng tâm trong `apps/landing/studio.js` & `studio.css`: nút `"Tự chọn mẫu"` chạy sai chế độ, nền `"den"` mất tương phản (1,05:1), và thay `root.innerHTML` phá focus + `aria-live`
- **File & dòng:**
  - Chế độ thủ công sai cờ: `apps/landing/studio.js:111, 519, 596`
  - Tương phản nền tối `"den"`: `apps/landing/catalog.js:7`, `apps/landing/studio.js:110, 178` (đối chiếu `365`), `apps/landing/studio.css:313-321`
  - Thay `root.innerHTML` phá focus & `aria-live`: `apps/landing/studio.js:71-79, 222-255, 269, 307, 659`
- **Bằng chứng:**
  1. **Nút "Tự chọn mẫu":** Route `#manual` (`dòng 519`) gọi `intake("", true)`, nhưng click handler của `[data-do="manual"]` (`dòng 596`) lại viết `if (act === "manual") return intake($("brief").value, false);` (`manual = false`!). Kết quả là bấm **Tự chọn mẫu** vẫn vào luồng Trợ lý (hiện hộp thoại `✦ Trợ lý`, huy hiệu `"Trợ lý gợi ý"` và nút `"✦ Chọn giúp tôi"`).
  2. **Độ tương phản nền `"den"`:** Ở bước 3 (`studio.js:178`), `.mini` chỉ đặt `--wash:${themes[d.tone][1]}` (`#2a2929`) mà **không đặt `--text`** (khác `screen()` ở dòng `365` đặt `--text: #fff`), khiến chữ tiêu đề `.mini-cover b` kế thừa `--ink` (`#202421`) trên nền `#2a2929` → độ tương phản ~**1,05:1** (không đọc được), xảy ra ngay với câu ví dụ mẫu ở placeholder `studio.js:110` (*"Mộc Watch... màu đen"*).
  3. **Hỏng focus và `aria-live` ở bước 4:** `change()`, `revise()`, `undo` gọi `editor(false)` → `show(html, false)` ghi đè toàn bộ `root.innerHTML = html` (`dòng 73`). Mọi thao tác đổi màu, đổi bố cục, gửi lệnh chỉnh hay hoàn tác đều tiêu hủy phần tử đang focus (rơi focus về `document.body`), đóng ngay `<details>Gợi ý yêu cầu</details>` và unmount/tạo mới `<div class="chat" aria-live="polite">` khiến trình đọc màn hình không đọc ổn định phản hồi mới.
- **Luồng tái hiện:** Mở `apps/landing/studio.html`: (1) bấm **Tự chọn mẫu** → vẫn thấy lời dẫn trợ lý; (2) nhập đúng câu placeholder Mộc Watch màu đen tới bước 3 → tiêu đề phương án 1 đen trên nền đen; (3) vào bước 4, dùng bàn phím Tab tới nút màu hoặc gợi ý yêu cầu và nhấn Enter → focus biến mất về `<body>`, `<details>` đóng sập.
- **Ảnh hưởng:** Sai lệch luồng trải nghiệm thủ công trên trang giới thiệu, vi phạm WCAG 1.4.3 AA ngay trên ví dụ mặc định, và hỏng thao tác bàn phím/trình đọc màn hình ở màn hình chỉnh sửa chính của demo.
- **Cách sửa:**
  1. Sửa `studio.js:596` thành `if (act === "manual") return intake($("brief").value, true);` (hoặc `intake("", true)`).
  2. Thêm `--text:${d.tone === "den" ? "#fff" : "#231f1b"}` trên `.mini` (`studio.js:178`) và `color: var(--text, var(--ink));` cho `.mini-cover` (`studio.css:313`).
  3. Cập nhật tại chỗ `.chat`, trạng thái `aria-pressed` của swatches, `#layout`, nút `undo` và `#screen` khi chỉnh sửa ở bước 4 thay vì thay `root.innerHTML`.
- **Test cần có:** Bổ sung vào `scripts/landing/demo.test.cjs`: click `[data-do="manual"]` khẳng định không có `.answer`/`.tag`/`[data-do="auto"]`; kiểm tra `--text: #fff` trên `.mini` khi chọn màu `"den"`; kiểm tra `document.activeElement` và giữ nguyên node `.chat` sau khi đổi màu/bố cục/gửi lệnh/hoàn tác.

---

#### FE-20 · [P1 · Mobile, Bàn phím & Ảnh] `NotificationInbox` chìm dưới widget chat và bị Escape menu mobile phá vỡ; radio đánh giá sao mất vòng focus; `ChatRealTime`/`Bot` thiếu phím tắt/focus, vỡ 360px và trỏ `/no-image.png` không tồn tại
- **File & dòng:**
  - `NotificationInbox`: `apps/web/src/components/NotificationInbox/NotificationInbox.tsx:69`, `apps/web/src/layouts/MainLayout.scss:30-34`, `apps/web/src/components/Navigation/Nav.tsx:70-77, 153`
  - Radio sao đánh giá: `apps/web/src/components/ProductDetails/ProductReviews.tsx:151`, `apps/web/src/components/ProductDetails/ProductDetails.scss:328-361`
  - `ChatRealTime`: `apps/web/src/components/ChatRealTime/ChatRealTime.tsx:380-467`, `ChatRealTime.scss:9-16, 134-168`
  - `Bot`: `apps/web/src/components/ChatBot/Bot.tsx:113-195` (dòng `153`: `src={product.imageUrl ?? "/no-image.png"}`), `Bot.scss:6-9, 80-97`; đối chiếu `apps/web/public/` không có tệp `no-image.png`.
- **Bằng chứng:**
  1. `MainLayout.scss:30-34` đặt `position: sticky; z-index: var(--hs-z-sticky)` (`100`) trên `.hs-store-shell__header` mà không có `&:has([role="dialog"])` (như `AdminTopNavbar.scss:14`), trong khi `AdminDialog` không render qua `createPortal(..., document.body)`. Do đó hộp thoại thông báo bị kẹt trong stacking context `z-index: 100`, chìm dưới `Bot` (`1000/1150`) và `ChatRealTime` (`1000/1180`). Trên mobile, bấm `Escape` kích hoạt cả `AdminDialog` và `Nav.tsx:70-77`, đóng luôn menu mobile và làm rơi focus.
  2. `.hs-product-detail__rating-input input` (`ProductDetails.scss:338-341`) ẩn bằng `opacity: 0; position: absolute;` nhưng **không có quy tắc `input:focus-visible + span`** (khác `.hs-product-detail__options` ở dòng `216-219`) → vi phạm WCAG 2.4.7.
  3. `ChatRealTime.scss:141-143` xóa `box-shadow: none` trong khi Bootstrap đặt `outline: 0` → ô nhập chat mất hoàn toàn vòng focus. Ở `@media (max-width: 576px)` (`dòng 162-168`), chỉ đổi `.chat-box { inline-size: 100%; inset-inline-end: 0; }` mà không sửa `.chat-widget` (vốn `position: fixed; inset-block-end: 5.5rem; inset-inline-end: var(--hs-space-5)` không có `inline-size`), khiến khung chat 360px bị lệch phải 20px, co theo nội dung và đội lên gần header. Cả `Bot` và `ChatRealTime` đều không đóng được bằng `Escape`, không quản lý focus mở/đóng, `.messages-container` của `ChatRealTime` thiếu `aria-live="polite"`, nút launcher của `Bot` (`Bot.tsx:191`) chỉ gọi `onOpen` (không toggle đóng được khi đang mở, thiếu `aria-expanded`), nút đóng `32×32px` nhỏ hơn chuẩn chạm 44px.
  4. `Bot.tsx:153` dùng ảnh dự phòng `"/no-image.png"`, nhưng tệp này **không tồn tại** trong `apps/web/public/` → mọi sản phẩm gợi ý không có ảnh đều bị 404 và hiện biểu tượng ảnh vỡ.
- **Luồng tái hiện:** (1) Đăng nhập mở **Thông báo** → thấy nút chat đè lên trên hộp thoại; trên mobile bấm `Escape` → menu đóng sập và mất focus. (2) Trên trang chi tiết sản phẩm, Tab vào nhóm **Mức đánh giá** → không thấy ô sao nào có khung focus. (3) Mở `ChatRealTime` ở khung 360px → khung chat lệch, bấm `Escape` không đóng. (4) Hỏi `Bot` ra sản phẩm không có ảnh → trình duyệt tải `/no-image.png` trả 404.
- **Ảnh hưởng:** Hỏng khả năng tiếp cận bàn phím (WCAG 2.4.7 / 2.1.2), hộp thoại bị đè che, vỡ giao diện chat trên điện thoại 360px và ảnh 404 trong trợ lý sản phẩm.
- **Cách sửa:**
  - Dùng `createPortal(..., document.body)` cho `AdminDialog`, chặn `Nav.tsx` xử lý `Escape` khi có `[aria-modal="true"]`.
  - Thêm `input:focus-visible + span` cho `.hs-product-detail__rating-input`.
  - Khôi phục vòng focus cho `.form-control:focus` của `ChatRealTime`, sửa `.chat-widget.open` ở `<=576px` (`inset-inline: var(--hs-space-3); inset-block-end: var(--hs-space-3)`), bổ sung `Escape`, focus mở/đóng, `aria-live="polite"`, `aria-expanded` + toggle cho `Bot`, nâng kích thước nút đóng lên 44×44px, và thay `"/no-image.png"` bằng placeholder SVG/icon nội bộ như `ProductCard`/`Cart`.
- **Test cần có:** Test `NotificationInbox` trong `MainLayout` + `Nav` (Portal & Escape); test style `input:focus-visible + span` ở `storefrontStyles.test.tsx`; test `Escape`/focus/toggle-close và sản phẩm không ảnh cho `Bot` và `ChatRealTime`.

---

#### FE-37 · [P1 · Chuyển shop & Hạ tầng test] `vite.config.ts` nạp `.env` gốc (`envDir: "../.."`) khiến bộ test shop (`storeAdmin`, `shopPreview`, `shopStorefront`) timeout khi local cấu hình `VITE_API_ORIGIN`
- **File & dòng:**
  - `apps/web/vite.config.ts:5` (`envDir: "../.."`) và `30-35` (`test: { ... }` không cô lập `env`)
  - `apps/web/src/config/constants.ts:1-2` (`BACKEND_URL = import.meta.env.VITE_API_ORIGIN ?? ""`, `API_BASE_URL = \`${BACKEND_URL}/api/v1\``)
  - Các bộ test so khớp cứng tiền tố `"/api/v1"`:
    - `apps/web/tests/unit/shop/storeAdmin.test.tsx:27, 34, 41-48, 99`
    - `apps/web/tests/unit/shop/shopPreview.test.tsx:22, 26-27, 55, 79`
    - `apps/web/tests/unit/shop/shopStorefront.test.tsx:38, 40, 169, 232`
    - Cùng mẫu ở `apps/web/tests/unit/shop/storeSwitcher.test.tsx:19, 31-34` và `apps/web/tests/unit/shop/closedShop.test.tsx:22`
- **Bằng chứng:**
  - Xác nhận từ lần chạy Vitest của Codex: khi để trống `VITE_API_ORIGIN` và `VITE_SOCKET_URL`, cả 3 bộ test này đạt; còn với cấu hình local (`.env` gốc có `VITE_API_ORIGIN`), cả 3 bộ test bị **timeout**.
  - Nguyên nhân trực tiếp trên mã: `vite.config.ts:5` đặt `envDir: "../.."`, khiến Vitest nạp `VITE_API_ORIGIN` từ `.env` gốc → `config.baseURL` trở thành `"http://<origin>/api/v1/stores/7"` hoặc `"http://<origin>/api/v1/shops/may-wear"`. Các mock adapter trong 3 tệp test lại dùng so sánh bằng tuyệt đối (`url === "/api/v1/stores/7"`, `url === "/api/v1/stores/42/storefront"`, `url === "/api/v1/shops/may-wear"`), nên không nhánh nào khớp → trả về nhánh mặc định `{ EC: 0, DT: [] }` → `ShopProvider` ném `TypeError("Invalid ... shop")` và đứng mãi ở màn `"Chưa mở được cửa hàng"` cho đến khi `findByRole` (10s) / `testTimeout` (30s) hết hạn.
- **Luồng tái hiện:** Để `VITE_API_ORIGIN` khác rỗng trong `.env` ở gốc dự án rồi chạy `npm run test --workspace @sales/web` → `storeAdmin.test.tsx`, `shopPreview.test.tsx`, `shopStorefront.test.tsx` (và các tệp `shop/` cùng mẫu) timeout.
- **Ảnh hưởng:** Bộ test web phụ thuộc môi trường local (không tái lập được trên máy dev đã bật `.env` để chạy local/pilot T37 theo `docs/platform/pilot-guide.md:5`), đồng thời các cờ như `VITE_STORE_STUDIO_ENABLED` hay `VITE_STORE_ASSISTANT_ENABLED` trong `.env` gốc cũng rò vào Vitest làm sai lệch kết quả test.
- **Cách sửa:** Cô lập biến môi trường khi `mode === "test"` trong `apps/web/vite.config.ts` (không đọc `.env` gốc trong Vitest hoặc đặt `test.env` mặc định trống cho `VITE_API_ORIGIN`, `VITE_SOCKET_URL`, `VITE_STORE_STUDIO_ENABLED`, `VITE_STORE_ASSISTANT_ENABLED`), đồng thời trong các adapter test chuẩn hóa `url` bằng cách cắt tiền tố `API_BASE_URL` thay vì so khớp cứng `"/api/v1"`.
- **Test cần có:** Xác nhận `storeAdmin.test.tsx`, `shopPreview.test.tsx`, `shopStorefront.test.tsx`, `storeSwitcher.test.tsx` và `closedShop.test.tsx` đều pass dù môi trường ngoài đang đặt `VITE_API_ORIGIN=http://localhost:8080`.

---

### Nhóm P2 — Lỗi trung bình (Race condition, validation, bảo mật phòng thủ, UX, a11y, responsive)

#### FE-21 · [P2 · Đăng nhập] Chuyển tài khoản qua `returnPath` chứa `userId` cũ; `Register` giữ `otp` cũ khi sửa email; `Login` không xóa `storeError` cũ; `adminSlice` thiếu `loginRequestId`
- **File & dòng:**
  - `apps/web/src/utils/customerReturnPath.ts:11`, `apps/web/src/pages/AccountPage/AccountPage.tsx:66, 229-231`
  - `apps/web/src/components/Register/Register.tsx:189-195` (đối chiếu `218`)
  - `apps/web/src/components/Login/Login.tsx:132`, `apps/web/src/store/slices/userSlice.ts:164-166`
  - `apps/web/src/store/slices/adminSlice.ts:48-68, 92-104`
- **Bằng chứng:**
  1. Nếu Khách A hết phiên tại `/user-account/111` (hoặc `/orders/user/111`), rồi Khách B (`userId = "222"`) đăng nhập trên cùng tab, `Login.tsx` điều hướng sang `/user-account/111` → `AccountPage` gọi `getUserById("111")` bằng token của Khách B → lỗi 403 vĩnh viễn dù bấm **Thử tải lại tài khoản**.
  2. Trong `Register.tsx:189-195`, khi người dùng quay lại từ bước `OTP_PENDING` sửa email rồi gửi OTP mới (`handleRequestOtp`), hàm quên gọi `setOtp("")` và `setVerificationToken(null)` (khác `handleResendOtp` ở dòng `218` có `setOtp("")`).
  3. `Login.tsx:132` hiển thị `submitError || storeError`, nhưng không gọi `dispatch(clearError())` khi mount hoặc khi người dùng nhập lại — lỗi `state.user.error` cũ (kể cả từ `updateUserThunk.rejected`) dính lại trên màn hình đăng nhập.
  4. `adminSlice.ts:48-68` ghi `sessionStorage` ngay trong thunk và không có `loginRequestId` (khác `userSlice.ts:62-64`), nên hai lượt `loginAdmin` chồng nhau hoặc `logoutAdmin` lúc đang đăng nhập có thể bị phản hồi cũ ghi đè.
- **Luồng tái hiện:** (1) Hết phiên ở `/user-account/111`, đăng nhập tài khoản khác → màn hình báo lỗi tải tài khoản. (2) Ở `/register`, nhập 6 số OTP, bấm quay lại sửa email, gửi lại mã → ô OTP vẫn điền sẵn 6 số cũ.
- **Ảnh hưởng:** Lỗi điều hướng khi đổi tài khoản trên máy dùng chung, dễ gửi nhầm OTP cũ, thông báo lỗi cũ dính trên trang đăng nhập và nguy cơ race phiên quản trị.
- **Cách sửa:** Trong `Login.tsx` thay `userId` trong `returnPath` dạng `/user-account/:id` hoặc `/orders/user/:id` bằng `result.payload.userId` (hoặc để `AccountPage` đối chiếu `userId` với `currentUser.userId` và tự redirect); gọi `setOtp("")` + `setVerificationToken(null)` trong `handleRequestOtp`; gọi `dispatch(clearError())` khi mount/nhập liệu ở `Login.tsx`; thêm `loginRequestId` và chỉ ghi `sessionStorage` trong reducer `fulfilled` của `adminSlice.ts`.
- **Test cần có:** Test đổi tài khoản qua `state.from = "/user-account/111"` sang `userId: "222"`; test `Register` quay lại sửa email xóa sạch OTP cũ; test `adminSlice` bỏ qua kết quả `loginAdmin` cũ sau `logoutAdmin`.

---

#### FE-22 · [P2 · Studio & Ảnh] Race condition khi xóa ảnh, lưu nháp giữa lúc tải ảnh và `DraftEditor.keepMine()`
- **File & dòng:**
  - `apps/web/src/pages/StoreStudio/ShopPhotos.tsx:25-33, 60, 74-87, 108-112, 156`
  - `apps/web/src/pages/StoreStudio/DraftEditor.tsx:149-153, 171-194, 206`
  - `apps/web/src/pages/StoreStudio/StoreStudio.scss:85`
- **Bằng chứng:**
  1. `ShopPhotos.confirmRemoval()` (`dòng 75`) chỉ kiểm tra state bất đồng bộ `busy` và nút **Xác nhận xóa** (`dòng 156`) dùng `aria-disabled={busy}` thay vì `disabled={busy}` → bấm đúp nhanh gửi 2 yêu cầu `DELETE` song song (yêu cầu 2 nhận 404 ghi đè thông báo thành công thành lỗi).
  2. `DraftEditor.tsx:206` gắn `key={draft.draftRevisionId}` lên `<BlockEditor>`. Nếu chủ shop bấm **Lưu bản nháp** trong lúc một ảnh đang tải lên, `draftRevisionId` đổi → unmount `<PhotoField>` → cleanup đặt `active.current = null` → ảnh tải xong bị bỏ qua bước `choose(photo.id)` và mất trạng thái tải.
  3. `DraftEditor.keepMine()` (`dòng 171-183`) dùng `new AbortController().signal` vô danh không abort khi unmount/reload, không khóa qua `working.current` (cũng như `reload` ở dòng `149` không `disabled={busy}`), in lỗi vào `setMessage(...)` (hiển thị hộp màu xanh thành công `role="status"` ở `StoreStudio.scss:85` ngay dưới lỗi đỏ `STALE_DRAFT`), và truyền chung nút **Giữ nội dung của tôi** vào cả `StoreAssistant`/`DesignAssistant` nơi không có nút lưu tay.
- **Luồng tái hiện:** (1) Bấm đúp nhanh **Xác nhận xóa ảnh 2** → 2 lệnh `DELETE`. (2) Sửa tiêu đề, bấm tải ảnh chậm rồi bấm **Lưu bản nháp** → ảnh không tự gắn vào khối. (3) Gặp `409 STALE_DRAFT`, bấm **Giữ nội dung của tôi** khi rớt mạng → lỗi hiện nền xanh thành công.
- **Ảnh hưởng:** Báo lỗi sai sau khi xóa ảnh, rớt ảnh vừa tải lên khi lưu nháp, đua request và thông báo lỗi màu xanh gây hiểu nhầm khi xung đột phiên bản.
- **Cách sửa:** Thêm `deletingRef` trong `ShopPhotos.remove()`; theo dõi số lượt upload đang chạy ở `ShopPhotos` (không unmount `PhotoField` khi cùng `storeId` hoặc cảnh báo/hoãn Lưu khi đang tải ảnh); quản lý `keepMine()` bằng `working.current`, disable `reload` khi `busy`, đưa lỗi `keepMine` vào `role="alert"`, và ẩn nút **Giữ nội dung của tôi** trong `StoreAssistant`/`DesignAssistant`.
- **Test cần có:** Trong `studioEditor.test.tsx`: double-click **Xác nhận xóa** chỉ gọi 1 lần `DELETE`; lưu nháp khi upload đang chờ không làm mất ảnh; lỗi mạng của `keepMine()` hiển thị `role="alert"` và bị hủy khi bấm `reload`.

---

#### FE-23 · [P2 · Studio & Ảnh] `PreviewFrame` ghi đè `page.images` và sinh `height: Infinity%`; `DesignAssistant` ghi đè chỉnh sửa tay không hỏi; `DraftEditor.same()` nhạy thứ tự khóa JSON
- **File & dòng:**
  - `apps/web/src/pages/StoreStudio/PreviewFrame.tsx:18-23, 41-46, 57`
  - `apps/web/src/pages/StoreStudio/DraftEditor.tsx:21, 69, 194-195`
  - `apps/web/src/pages/StoreStudio/DesignAssistant.tsx:90`
  - `apps/web/src/pages/StoreStudio/BlockFields.tsx:51-52`, `ShopPhotos.tsx:94-95`
- **Bằng chứng:**
  1. `PreviewFrame.tsx:23`: `latest.current = Object.keys(images).length ? { ...page, images } : page;` thay hoàn toàn `page.images` thay vì hợp nhất `{ ...page.images, ...images }`. Nếu danh sách `storeStudio.photos()` đang tải hoặc lỗi mà người dùng tải thêm ảnh `"12"` vào Story, ảnh `"11"` đang có trong `page.images` của Hero biến mất khỏi bản xem trước. Ngoài ra `ResizeObserver` (`dòng 43`) khi nhận `width === 0` đặt `scale = 0`, dẫn đến `height: "Infinity%"` ở dòng `57`.
  2. `DraftEditor.tsx:194-195` không truyền `dirty` vào `DesignAssistant`, và `DesignAssistant.tsx:90` gọi thẳng `onApply(current.config)` → lưu đè ngay lên mọi chỉnh sửa tay chưa lưu mà không hỏi xác nhận (trái với `StoreAssistant.tsx:171-185`).
  3. `DraftEditor.tsx:21` so sánh `JSON.stringify(tidy(one)) === JSON.stringify(tidy(other))` nhạy thứ tự khóa đối tượng. Khi `draft.config` từ PostgreSQL `jsonb` có thứ tự khóa khác với thứ tự object spread ở `BlockFields.tsx:51` hoặc `ShopPhotos.tsx:95`, hoàn tác chỉnh sửa về đúng giá trị ban đầu vẫn khiến `dirty === true` và khóa nút **Mở bán**.
- **Luồng tái hiện:** (1) Sửa tiêu đề thủ công (chưa lưu) → mở **Gợi ý 3 phương án** (chế độ mẫu có sẵn) → bấm **Dùng bản này và lưu nháp** → mất toàn bộ chỉnh sửa tay không có cảnh báo. (2) Tải draft có thứ tự khóa `jsonb`, đổi rồi hoàn lại nút Hero → nút Mở bán vẫn bị khóa với thông báo *"Lưu bản nháp trước khi mở bán"*.
- **Ảnh hưởng:** Mất công sức chỉnh sửa chưa lưu, mất ảnh trong preview, hoặc khóa oan nút Mở bán.
- **Cách sửa:** Hợp nhất `{ ...page.images, ...images }` và chặn `contentRect.width > 0` trong `PreviewFrame`; truyền `dirty` và hộp thoại xác nhận vào `DesignAssistant`; dùng hàm so sánh sâu không phụ thuộc thứ tự khóa cho `DraftEditor.same()`.
- **Test cần có:** Test trong `studioEditor.test.tsx` (hợp nhất `page.images`, `width: 0`, khóa khác thứ tự `jsonb`) và `studioGuide.test.tsx` (hỏi xác nhận khi `dirty === true`).

---

#### FE-24 · [P2 · Studio & Ảnh] Race điều hướng/tải ở `PublishPanel`, `PortfolioPage`, `CreateStore`; `GoodsPicker` báo sai `"Sản phẩm không còn bán"`; nuốt lỗi server ở `BlockFields`/`BlockEditor`
- **File & dòng:**
  - `apps/web/src/pages/StoreStudio/PublishPanel.tsx:29-35, 46`
  - `apps/web/src/pages/StoreStudio/PortfolioPage.tsx:55-60, 72`
  - `apps/web/src/pages/StoreStudio/CreateStore.tsx:97-116, 118-146`
  - `apps/web/src/pages/StoreStudio/GoodsPicker.tsx:50-52`
  - `apps/web/src/pages/StoreStudio/BlockFields.tsx:91, 104`, `apps/web/src/pages/StoreStudio/BlockEditor.tsx:83-96`
- **Bằng chứng:**
  1. `PublishPanel.visit(tab)` dùng `new AbortController().signal` không abort khi unmount và không có khóa `opening`: bấm đúp hoặc rời màn hình trước khi `storeStudio.enter` xong vẫn chạy `window.location.assign(...)` cướp điều hướng.
  2. `PortfolioPage.tsx:56` khi nhận `visibilitychange` gọi `setOpening(undefined)` mà không abort `enter()` đang chạy (và `dòng 72` kiểm tra state `opening` thay vì `useRef`) → có thể chạy 2 `enter()` cho 2 shop song song.
  3. `CreateStore.submit()` không gọi `asked.current?.abort()` → nếu `POST /store-intake` trả về muộn trong lúc/sau khi bấm tạo (nhất là khi gặp `SLUG_TAKEN`), `fill()` xóa lỗi submit và ghi đè `industryCode`.
  4. `GoodsPicker.tsx:52` không kiểm tra `named.failed`: khi gọi `products?id=...` lỗi mạng, mọi sản phẩm đã chọn bị hiển thị `"Sản phẩm không còn bán"` không có nút thử lại; xóa 1 món khiến `unknown.join()` đổi và gọi lại API cho toàn bộ món còn lại.
  5. `BlockFields.tsx:91, 104` (`finder.field`, `compare.productKind`) và `BlockEditor.tsx:83-96` (`palette`, `fontPair`, `listing.layout`, `listing.facets`, `detail.layout`) không truyền `problemAt(problems, ...)` nên lỗi từ server bị nuốt mất.
- **Ảnh hưởng:** Điều hướng bất ngờ sang shop sai, ghi đè lựa chọn ngành khi tạo shop, báo nhầm sản phẩm ngừng bán khi rớt mạng và lỗi lưu trang không chỉ ra ô sai.
- **Cách sửa:** Thêm `AbortController` ref + `useRef` busy guard cho `PublishPanel.visit`, `PortfolioPage.open` và abort `asked.current` trong `CreateStore.submit`; xử lý `named.failed` + cache vào `names` trong `GoodsPicker`; nối đầy đủ `problemAt(...)` cho mọi trường cấu hình trang.
- **Test cần có:** Test unmount/double-click trong `studioEditor.test.tsx`, `visibilitychange` trong `storePortfolio.test.tsx`, abort intake trong `studioIntake.test.tsx`, lỗi mạng `ProductPicker` và `serverProblems` cho `finder.field`/`compare.productKind`/`listing.facets`.

---

#### FE-25 · [P2 · Giỏ & Đặt hàng] `QuantityControl` commit `NaN || min` mỗi phím gõ; `Cart` hardcode `max={99}` và gọi lại N API tồn kho mỗi lần đổi số lượng
- **File & dòng:**
  - `apps/web/src/components/storefront/QuantityControl/QuantityControl.tsx:22-24, 41`
  - `apps/web/src/components/Cart/Cart.tsx:34-47, 99`
- **Bằng chứng:**
  - `QuantityControl.tsx:41`: `onChange={(event) => commit(Number.parseInt(event.target.value, 10) || min)}`. Nhấn Backspace xóa `"5"` để gõ `"25"` lập tức gọi `onChange(1)` → trong `Cart` gửi ngay `PUT quantity=1` và vô hiệu hóa ô nhập (`disabled={isPending}`), làm rơi ký tự tiếp theo; trong `ProductDetails`, xóa `"5"` nhảy về `"1"` khiến gõ `"2"` thành `"12"`.
  - `Cart.tsx:99` đặt cứng `max={99}`, trong khi khách có thể cộng dồn nhiều lần từ trang sản phẩm lên `120`. Bấm nút `-` một lần gọi `clamp(119, 1, 99)` làm **tụt thẳng từ 120 xuống 99**.
  - `Cart.tsx:47` đưa tham chiếu mảng `cartItems` vào mảng deps `[stockProducts, stockAttempt, cartItems]` dù chỉ cần `stockProducts` (chuỗi ID duy nhất) → mỗi lần bấm `+`/`-` đều xóa `setStock({})` (nhấp nháy cảnh báo tồn) và gọi lại `GET /product/:id/availability` cho toàn bộ sản phẩm trong giỏ.
- **Ảnh hưởng:** Không thể gõ số lượng nhiều chữ số bằng bàn phím, tụt mạnh số lượng >99 khi giảm 1 đơn vị, và lãng phí hàng loạt request kiểm tồn kèm nhấp nháy giao diện.
- **Cách sửa:** Giữ nháp chuỗi cục bộ trong `QuantityControl` khi ô đang focus và chỉ commit số nguyên đã kẹp khoảng khi `onBlur` hoặc `Enter` (giữ `+`/`-` tức thì); đặt `max={Math.max(99, item.quantity)}` ở `Cart.tsx:99`; bỏ `cartItems` khỏi deps của `useEffect` tại `Cart.tsx:47`.
- **Test cần có:** Test xóa số và gõ `"25"` + blur trong `quantityControl.test.tsx`; test giảm từ `120` về `119` và đếm số lần gọi `getProductAvailability` khi đổi số lượng trong `cartPage.test.tsx`.

---

#### FE-26 · [P2 · Giỏ & Đặt hàng] `OrdersPage` hiện nút `"Thanh toán"` sai cho đơn tiền mặt/0đ; `PaymentPage` im lặng khi thiếu `quoteToken`/`paymentModes` và thiếu `CUSTOMER_PROFILE_REQUIRED` trong `refusals`
- **File & dòng:**
  - `apps/web/src/components/OrdersPage/OrdersPage.tsx:136` (đối chiếu `OrderDetailsPage.tsx:149`)
  - `apps/web/src/components/PaymentPage/PaymentPage.tsx:53, 86, 202`
  - `apps/web/src/services/checkoutService.ts:51-53` (đối chiếu `checkoutText.ts:34`)
- **Bằng chứng:**
  1. `OrdersPage.tsx:136` chỉ kiểm tra `order.channel === "online"`, nên cả đơn `cash_pickup` và `none` (0đ) đều hiện nút **Thanh toán** dẫn tới `/payment-status` (nơi báo *"Thanh toán chưa hoàn tất. Nếu đã bị trừ tiền..."*), trái với `OrderDetailsPage.tsx:149` đã lọc `(order.paymentMode ?? "vnpay") === "vnpay"`.
  2. `PaymentPage.tsx:202` để nút đặt hàng sáng kể cả khi `quote.paymentModes` rỗng (`mode === undefined`) hoặc đã chọn chi nhánh nhưng `quote.quoteToken === null`; bấm gửi rơi vào dòng `86` return im lặng không thông báo.
  3. `checkoutText.ts:34` có câu thông báo cho `CUSTOMER_PROFILE_REQUIRED` nhưng `checkoutService.ts:51-53` quên thêm mã này vào tập `refusals`, khiến `placeOrder` trả `CUSTOMER_PROFILE_REQUIRED` bị đẩy vào chế độ khôi phục đơn chưa rõ thay vì báo lỗi.
- **Ảnh hưởng:** Gây hoang mang cho khách đặt tiền mặt/0đ, nút đặt hàng bấm không phản hồi khi thiếu phương thức thanh toán, và kẹt chế độ khôi phục khi thiếu hồ sơ khách.
- **Cách sửa:** Áp điều kiện `(order.paymentMode ?? "vnpay") === "vnpay"` ở `OrdersPage.tsx:136`; thêm `"CUSTOMER_PROFILE_REQUIRED"` vào `refusals`; vô hiệu hóa nút đặt và hiện thông báo rõ khi `paymentModes.length === 0` hoặc thiếu `quoteToken`.
- **Test cần có:** Test `OrdersPage` ẩn nút `"Thanh toán"` cho `cash_pickup` & `none`; test `PaymentPage` với `CUSTOMER_PROFILE_REQUIRED` và `paymentModes: []`.

---

#### FE-27 · [P2 · Giỏ & Đặt hàng] `ProductsPage` giữ bộ lọc cũ khi đổi danh mục và mất nhãn `?sort=newest`; lỗi biên `productQuery.ts` và `money.ts`
- **File & dòng:**
  - `apps/web/src/components/ProductsPage/ProductsPage.tsx:33, 68-75, 147-156, 186`
  - `apps/web/src/components/ProductsPage/productQuery.ts:54, 58`
  - `apps/web/src/utils/money.ts:2-12`
- **Bằng chứng:**
  1. `ProductsPage.tsx:68-75` không gắn `categoryId` vào state `filters`: đổi từ Điện tử sang Thời trang vẫn hiển thị bộ lọc RAM/dung lượng của Điện tử trong lúc tải hoặc nếu `/catalog/filters` lỗi.
  2. `ProductsPage.tsx:186` in `{sorts[sort as keyof typeof sorts]}` không fallback cho `?sort=newest` (máy chủ chấp nhận `newest` nhưng `sorts` dùng khóa `""`), tạo chuỗi cụt `"... Trang 1 / 3. ."`.
  3. `productQuery.ts:54` gắn chip `"Còn hàng"` ngay cả khi `?inStock=false`; dòng `58` so sánh `code === item.toLowerCase()` (phân biệt hoa thường với `code`, lệch với `isChosen` ở dòng `43`).
  4. `money.ts:4`: `readMoney("0.500")` khớp regex nhóm nghìn `/^\d{1,3}(?:\.\d{3})+(?:,\d{1,4})?$/`, xóa dấu chấm thành `"0500"` (500đ thay vì 0,5đ); `readMoney("01000")` giữ số `0` đầu khiến `moneyText` in `"01.000"`.
- **Ảnh hưởng:** Hiển thị nhầm bộ lọc ngành ở shop tổng hợp (`Góc Phố`), chuỗi tóm tắt tìm kiếm lỗi, và parse sai giá tiền thập phân có 3 chữ số sau dấu chấm.
- **Cách sửa:** Gắn `{ categoryId, data }` cho `filters`; dùng `sorts[sort in sorts ? sort : ""]`; chỉ trả chip `"Còn hàng"` khi `value === "true"` và so khớp `code.toLowerCase() === item.toLowerCase()`; chỉnh regex `money.ts` bắt đầu bằng `[1-9]` cho nhóm dấu chấm nghìn và bỏ số `0` thừa đầu phần nguyên.
- **Test cần có:** Mở rộng `productsPage.test.tsx` (đổi danh mục có bộ lọc khác + lỗi tải bộ lọc, `?sort=newest`, `?inStock=false`, mã hoa/thường) và thêm unit test riêng cho `money.ts`.

---

#### FE-28 · [P2 · Quản trị] `stockRequestRecovery` rò rỉ khóa giữa các tài khoản/shop; thiếu khóa chống bấm đúp & callback cũ trên 4 luồng sản phẩm/chi nhánh/phiếu chuyển
- **File & dòng:**
  - `apps/web/src/services/stockRequestRecovery.ts:1, 10-23`
  - `apps/web/src/components/ManageProducts/useProductEditor.ts:89-99, 102-127`
  - `apps/web/src/components/ManageProducts/StockDialog.tsx:42-66`, `ProductEditor.tsx:106-107`, `InventoryPage.tsx:205-206`
  - `apps/web/src/pages/BranchManagerPage/BranchManager.tsx:144-166`
  - `apps/web/src/components/admin/TransferLifecycleActions.tsx:29-49`
- **Bằng chứng:**
  1. `stockRequestRecovery.ts:1` tạo khóa `stock-request-create-recovery:${branchId}` không bọc `shopKey(...)` và không gắn `accountId`, cũng không bị xóa khi `logoutAdmin`/`forgetSession`. Nhân viên A gặp lỗi bất định ở chi nhánh 5 rồi đăng xuất → nhân viên B đăng nhập vào cùng máy vẫn bị khóa tạo yêu cầu nhập hàng bởi cảnh báo của nhân viên A.
  2. `useProductEditor.save` & `sendPictures`, `StockDialog.save`, `BranchManager.handleSave` và `TransferLifecycleActions.run` đều thiếu khóa đồng bộ `useRef(false)` (nên bấm đúp nhanh trước nhịp render có thể gửi 2 `POST /catalog/products` không có `Idempotency-Key`, hoặc gửi đúp tạo chi nhánh/tải ảnh/chốt nhận hàng).
  3. `StockDialog.tsx:64-65` không khóa nút **Đóng** và `onClose` khi `busy`, và không kiểm tra `alive` trước khi gọi `onDone()`: nếu đóng hộp thoại SKU A lúc đang lưu rồi mở ngay SKU B, phản hồi muộn của SKU A sẽ tự đóng hộp thoại SKU B.
- **Ảnh hưởng:** Rò rỉ trạng thái giữa hai tài khoản trên máy quầy dùng chung, nguy cơ tạo trùng sản phẩm/chi nhánh khi bấm đúp, và đóng nhầm hộp thoại sửa tồn.
- **Cách sửa:** Đổi khóa `stockRequestRecovery.ts` sang `shopKey(\`stock-request-create-recovery:${accountId}:${branchId}\`)`; bổ sung `useRef(false)` cho 4 luồng trên; vô hiệu hóa đóng `StockDialog` khi `busy` và chặn `onDone()` bằng `alive` ref.
- **Test cần có:** Test cô lập tài khoản/shop cho `stockRequestRecovery.ts`; test bấm đúp đồng bộ cho `ProductEditor`, `StockDialog`, `BranchManager`, `TransferLifecycleActions` và test đóng sớm `StockDialog`.

---

#### FE-29 · [P2 · Quản trị] Mắc kẹt phân trang rỗng ở `ProductList`, thông báo lỗi `TypeError` tiếng Anh ở `TransferLifecycleActions`, mất `branchId` khi F5 và mất focus dòng sửa ở `StockRequestPage`
- **File & dòng:**
  - `apps/web/src/components/ManageProducts/ProductList.tsx:45, 68` (đối chiếu `ManageOrders.tsx:151`)
  - `apps/web/src/components/admin/TransferLifecycleActions.tsx:36-48, 61, 66`, `apps/web/src/services/transferReceiptService.ts:69, 76`
  - `apps/web/src/pages/AdminPage/AdminPage.tsx:52, 138`
  - `apps/web/src/pages/StockRequestPage/StockRequestPage.tsx:262`
- **Bằng chứng:**
  1. `ProductList.tsx:68` chỉ hiện thanh phân trang khi `pages > 1`. Nếu đang ở trang 2 (món thứ 21) và đổi sản phẩm đó sang `"Ngừng bán"`, quay lại danh sách thấy `totalItems = 20` (`pages = 1`) nhưng `query.page` vẫn là `2` → hiện danh sách rỗng mà không còn nút **Trang trước**.
  2. `TransferLifecycleActions.tsx:48` hiển thị thẳng `failure.message` khi service ném `TypeError("Invalid receiving quantity")` hoặc `TypeError("A note of 1–500 characters is required")` (`transferReceiptService.ts:69, 76`) lúc bỏ trống lý do chênh lệch/duyệt hoặc nhập số âm/thập phân.
  3. `AdminPage.tsx:52` lưu `selectedBranchId` trong React state thay vì query URL → bấm F5 tại `?tab=branch-detail` rơi vào màn trống `"Chưa chọn chi nhánh"` không có nút quay về `branch-manager`.
  4. `StockRequestPage.tsx:262` dùng `key={`${item.productVariantId}-${index}`}` → đổi `<select>` biến thể lập tức unmount/remount dòng và làm rơi focus bàn phím.
- **Ảnh hưởng:** Nhân viên vận hành bị kẹt trang sản phẩm rỗng, thấy thông báo lỗi tiếng Anh kỹ thuật, mất màn chi nhánh khi tải lại và khó thao tác bàn phím khi sửa yêu cầu kho.
- **Cách sửa:** Hiện phân trang khi `pages > 1 || query.page > 1` (hoặc tự lùi trang khi `items.length === 0 && query.page > pages`); validate số nguyên không âm và lý do 1–500 ký tự bằng tiếng Việt trong `TransferLifecycleActions`; đưa `branch` lên URL hoặc thêm nút **Về danh sách chi nhánh**; dùng ID ổn định cho từng dòng sửa ở `StockRequestPage`.
- **Test cần có:** Test `ProductList` ở `query.page === 2` với `totalItems: 20`; test thông báo lỗi tiếng Việt ở `transferReceivingBoundaries.test.tsx`; test giữ focus `<select>` khi đổi biến thể ở `StockRequestPage`.

---

#### FE-30 · [P2 · Quản trị & Ảnh / Bảo mật] `ManageBanners` render `href={banner.url}` chưa kiểm tra scheme, mâu thuẫn hướng dẫn `https://` với `shopBanner.ts`, thiếu kiểm tra tệp ảnh và giữ tệp hỏng sau `onError`
- **File & dòng:**
  - `apps/web/src/components/ManageBanners/ManageBanners.tsx:25-42, 108-112, 171, 175-182`
  - `apps/web/src/services/shopBanner.ts:9-12`
- **Bằng chứng:**
  1. `ManageBanners.tsx:171` render trực tiếp `<a href={banner.url} rel="noreferrer" target="_blank">` mà không lọc scheme (nguy cơ `javascript:` nếu dữ liệu cũ/API không chặn).
  2. `ManageBanners.tsx:182` gợi ý `placeholder="https://..."`, nhưng `shopBanner.ts:9-12` (`normalizeInternalPath`) loại mọi URL không bắt đầu bằng `"/"` và âm thầm đổi về `"/products"` trên storefront.
  3. `ManageBanners.tsx:108-112, 181` dùng `accept="image/*"` không kiểm tra MIME (`JPG/PNG/WebP`) hay dung lượng (`<= 5 MiB`); khi chọn tệp hỏng gây `onError={() => setPreviewUrl("")}`, state `file` không bị xóa nên bấm Lưu vẫn tải tệp hỏng lên server.
  4. `parseImageUrl` (`dòng 25-33`) chỉ nhận `/^https?:\/\//i`, bỏ rơi ảnh banner có đường dẫn tương đối bắt đầu bằng `"/"`.
- **Ảnh hưởng:** Bề mặt rủi ro liên kết không an toàn (`href`), chủ shop nhập `https://...` theo hướng dẫn nhưng banner ngoài trang mua lại dẫn nhầm về `/products`, và gửi tệp ảnh hỏng/quá cỡ.
- **Cách sửa:** Chỉ render `<a href>` khi `/^(https?:\/\/|\/(?!\/))/i.test(url)`; sửa placeholder và validation ô **URL đích** hướng dẫn đường dẫn nội bộ `/products?...` khớp `shopBanner.ts`; thêm kiểm tra JPG/PNG/WebP + `<= 5 MiB` và xóa `file` + báo lỗi khi preview `onError`; chấp nhận đường dẫn ảnh bắt đầu bằng `"/"`.
- **Test cần có:** Trong `manageBanners.test.ts` và `bannerRecoveryUi.test.tsx`: khẳng định `javascript:alert(1)` không bao giờ thành `<a href>`, từ chối tệp quá cỡ/sai định dạng và kiểm tra đường dẫn nội bộ.

---

#### FE-31 · [P2 · Quản trị & Mobile] Thu gọn sidebar trên desktop làm mất toàn bộ chữ trong drawer mobile; mục con tràn thanh thu gọn
- **File & dòng:**
  - `apps/web/src/components/AdminLeftNavbar/AdminLeftNavbar.tsx:58, 74, 78-83`
  - `apps/web/src/components/AdminLeftNavbar/AdminLeftNavbar.scss:159-178, 191-196`
  - `apps/web/src/pages/AdminPage/AdminPage.tsx:108-111`
- **Bằng chứng:** Khi `isSidebarCollapsed === true` trên desktop (`> 900px`), nếu thu nhỏ cửa sổ hoặc xoay tablet xuống `<= 900px`, `toggleSidebar` chỉ đảo `isMobileOpen` mà không đặt lại `isSidebarCollapsed`. Drawer `18rem` trượt ra chỉ có các icon nhỏ trơ trọi, **mất toàn bộ tên shop và nhãn menu** và không có cách nào mở rộng lại trên mobile. Ngoài ra ở desktop đang thu gọn (`4.5rem`), hai mục `stock-request-create` và `branch-detail` (`dòng 79, 82`) vẫn render nguyên văn bản dài không icon, tràn khỏi thanh rail.
- **Ảnh hưởng:** Menu điều hướng quản trị trên tablet/mobile mất khả năng đọc sau khi thu gọn ở màn lớn; vỡ thanh sidebar thu gọn ở màn hình con.
- **Cách sửa:** Dùng `const collapsed = isSidebarCollapsed && !isMobileOpen;` trong `AdminLeftNavbar.tsx`; bổ sung icon + `aria-label`/`title` và ẩn `<span>` khi `collapsed` cho `stock-request-create` và `branch-detail`.
- **Test cần có:** Trong `apps/web/tests/unit/admin/adminSidebar.test.tsx`: render với `isMobileOpen={true}` và `isSidebarCollapsed={true}`, khẳng định tên shop và nhãn các mục điều hướng đều hiển thị.

---

#### FE-32 · [P2 · Landing] Hộp thoại `<dialog id="modal">` mất focus khi cập nhật giỏ/thanh toán; cảnh báo trùng slug không có nút quay lại; thiếu skip link/`<noscript>` và lỗi focus/touch nhỏ ở `studio.html`/`studio.css`
- **File & dòng:**
  - `apps/landing/studio.js:80-86, 233-235, 321, 333, 368-377, 463-467, 669-684`
  - `apps/landing/studio.html:11-26`
  - `apps/landing/studio.css:117-119, 443-449`
- **Bằng chứng:**
  1. Trong `modal()` (`dòng 80-83`), thao tác **Xóa** (`669-676`) và **Thanh toán thử** (`463-467`) thay `$("inside").innerHTML` khi `<dialog>` đang mở mà không đưa focus lại vào tiêu đề/nút trong dialog → focus rơi về `<body>`. Bấm **Thêm vào giỏ** (`681-684`) gọi `screen()` (hủy nút bấm) *trước* `cart()`, nên khi đóng dialog bằng `Esc` focus cũng rơi về `<body>`.
  2. Hộp thoại trùng slug ở `saveDraft()` (`368-377`) hướng dẫn *"Hãy quay lại bước xác nhận để chọn địa chỉ khác"*, nhưng bước 4 lẫn hộp thoại đều **không có nút `data-do="basics"`** và không có `history` cho bước 2–4 → người dùng bị kẹt.
  3. `studio.html` thiếu `<a class="skip" href="#root">` (có ở `index.html:15`) và thiếu `<noscript>` (trắng trang khi tắt JS); `studio.css:117` đặt `outline: 0` trên `#brief`; `studio.js:321, 333` dùng `<label>` không gắn với control và `.tools` thiếu `role="group"`; nút màu `.swatches button` chỉ `29×29px`.
- **Ảnh hưởng:** Hỏng điều hướng bàn phím trên modal giỏ hàng demo, bẫy kẹt khi trùng slug ở bước lưu nháp và giảm độ thân thiện chạm/trợ năng của trang Studio tĩnh.
- **Cách sửa:** Focus `#modal-title` (`tabindex="-1"`) khi `modal()` cập nhật và khôi phục focus hợp lý ở sự kiện `close`; thêm nút `btn("basics", "Quay lại bước xác nhận", "primary")` trong modal trùng slug; bổ sung skip link, `<noscript>`, vòng focus rõ cho `#brief`, `role="group"` cho `.tools` và tăng vùng chạm swatches.
- **Test cần có:** Bổ sung vào `scripts/landing/demo.test.cjs` test focus trong modal sau `add`/`remove`/`checkout`/`close`, test quay lại bước xác nhận khi trùng slug, và test sự hiện diện của skip link + `<noscript>` trong `studio.html`.

---

#### FE-33 · [P2 · Bàn phím & A11y — `apps/web`] `<main>` lồng nhau trên 5 trang; `Nav.tsx` rơi focus khi đóng menu mobile bằng `Escape` & lệch Label-in-Name; `outline: none` làm mất focus trên Windows High Contrast ở 9 tệp SCSS
- **File & dòng:**
  - `<main>` lồng nhau: `MainLayout.tsx:42` & `ClosedShopLayout.tsx:38` bọc bên ngoài `<main>` của `AccountPage.tsx:182`, `PaymentPage.tsx:148`, `OrdersPage.tsx:66`, `OrderDetailsPage.tsx:81`, `PaymentStatus.tsx:95` (khi nằm trong `ClosedShopLayout` ở `AppRoutes.tsx:46`).
  - `Nav.tsx:70-77, 136-144, 194-206`: `Escape` đóng cùng lúc tìm kiếm/tài khoản và menu mobile (`setIsMenuOpen(false)`) không có `menuButtonRef`, làm `searchButtonRef.current?.focus()` trỏ vào nút đang bị `display: none`; `<label htmlFor="store-search-input">Tìm sản phẩm</label>` bị ghi đè bởi `aria-label="Từ khóa sản phẩm"` (lệch WCAG 2.5.3).
  - `outline: none` phá `@media (forced-colors: active)` (`_globals.scss:85-89`) tại: `FormField.scss:42`, `Nav.scss:173`, `Bot.scss:165`, `ProductsPage.scss:237`, `ProductDetails.scss:322`, `PaymentPage.scss:84`, `AdminOperations.scss:88, 194`, `StoreStudio.scss:206`, và `StockRequestPage.scss:75` (tắt cả `border` lẫn `outline` mà không có `:focus-within`, mất focus cả ở chế độ thường).
- **Ảnh hưởng:** Vi phạm HTML5/WCAG 1.3.1 (landmark), 2.4.3 (focus order), 2.5.3 (Label in Name), và 2.4.7 (không thấy tiêu điểm trên Windows High Contrast).
- **Cách sửa:** Đổi `<main>` bên trong 4 trang thành `<div>` (và `PaymentStatus` chỉ dùng `<main>` khi không nằm trong `ClosedShopLayout`); trên `Nav.tsx` bấm `Escape` đóng lớp trong trước rồi mới đóng menu mobile và trả focus về `menuButtonRef`, bỏ `aria-label` trùng trên `#store-search-input`; đổi `outline: none` thành `outline: 2px solid transparent` trên 8 tệp SCSS và thêm `:focus-within` cho `StockRequestPage.scss`.
- **Test cần có:** Khẳng định `screen.getAllByRole("main").length === 1` khi render các trang thật trong `MainLayout`/`ClosedShopLayout`; mở rộng `navigation.test.tsx` cho kịch bản `Escape` trên menu mobile; thêm guard test CSS kiểm tra `outline: none` ở `storefrontStyles.test.tsx`.

---

#### FE-34 · [P2 · Mobile & Bố cục — `apps/web`] Bốn lỗi bố cục/tràn khung trên mobile 360px & desktop (`PaymentPage`, `OrderDetailsPage`, `ProductReviews`, `PaymentStatus`, `StoreFooter`, `ProductFilters`)
- **File & dòng:**
  - Sticky offset hardcode `5rem` (96px) thay vì `var(--hs-sticky-top)`: `apps/web/src/components/PaymentPage/PaymentPage.scss:30` và `apps/web/src/components/OrderDetailsPage/OrderDetailsPage.scss:94` (đối chiếu `MainLayout.tsx:17`, `StoreCart.scss:168`, `ProductDetails.scss:40`).
  - Ô voucher không xếp dọc ở `360px`: `PaymentPage.scss:66-74` giữ 2 cột `minmax(0, 1fr) auto` kể cả khi nút `Bỏ mã <50 ký tự>` dài.
  - Vỡ lưới 2 cột đánh giá khi đã đăng nhập: `ProductDetails.scss:282-290` (`0.85fr 1.15fr`, chỉ `.hs-product-detail__section-heading` trải `1 / -1`), trong khi `ProductReviews.tsx:133, 138` chèn `<div aria-label="Đánh giá của bạn">` (không có `role`) và `reviewError` đẩy form sang cột 2 và danh sách đánh giá xuống cột 1 hẹp.
  - Lỗi `PaymentStatus` đặt trong hàng nút không xuống dòng: `PaymentStatus.tsx:108-117` đặt `{paymentError && <p role="alert">}` trong `.hs-payment-result__actions`, còn `PaymentStatus.scss:41` dùng `display: flex` **không có `flex-wrap: wrap`**.
  - Nút chat đè chân trang ở `360px`: `StoreFooter.scss:153, 183` bỏ `padding-inline-end: 6rem` ở `<=34rem` mà không giữ đệm đáy, để nút nổi `Bot`/`ChatRealTime` che nội dung cuối trang.
  - Lồng lỗi trong `<label>`: `ProductFilters.tsx:26-32` đặt `<small id="...-problem">` bên trong `<label>`, khiến trình đọc màn hình đọc lặp 2 lần.
- **Ảnh hưởng:** Tóm tắt đơn trượt dưới header, tràn ngang ở 360px khi dùng mã giảm giá dài hoặc báo lỗi thanh toán, vỡ bố cục đánh giá khi đăng nhập, và nút chat che chân trang điện thoại.
- **Cách sửa:** Dùng `top: calc(var(--hs-sticky-top) + var(--hs-space-4))`; xếp `.hs-checkout__voucher` thành `1fr` ở `<=560px`; cho vùng đánh giá cá nhân và lỗi `grid-column: 1 / -1` (đổi sang `<section>`); chuyển `{paymentError}` ra trên `.hs-payment-result__actions` và thêm `flex-wrap: wrap`; giữ `padding-block-end: 5rem` trên footer/shell mobile; tách `<small>` ra ngoài `<label>` ở `ProductFilters.tsx`.
- **Test cần có:** Kiểm tra DOM cấu trúc `PaymentStatus` (alert nằm ngoài nhóm nút), `ProductFilters` (lỗi nằm ngoài `<label>`), `ProductReviews` (section đánh giá cá nhân có `grid-column: 1 / -1`) và kiểm tra trực quan ở 360 / 768 / 1440 px.

---

### Nhóm P3 — Cải thiện trợ năng và nhất quán giao diện

#### FE-35 · [P3 · A11y & Hoàn thiện Admin/Studio] Tập hợp lỗi trợ năng và trạng thái phụ đã xác minh
- **File & dòng:**
  1. **Hai thẻ `<h1>` trên mọi màn hình quản trị:** `AdminTopNavbar.tsx:47` (`<h1>{pageTitle}</h1>`) và `AdminOperations.tsx:25` (`<h1>{title}</h1>`) cùng xuất hiện trên một trang; `AdminTopNavbar.tsx:44` thiếu `aria-expanded`; `AdminTopNavbar.tsx:67` (`<details>`) không đóng bằng `Escape` hoặc click ra ngoài; `AdminPage.tsx:151-164` thiếu skip link và `tabIndex={-1}` trên `#admin-content`; `Role.tsx:241-242` thiếu `aria-label` trên nút icon Sửa/Xóa.
  2. **Trợ năng & trạng thái phụ trong Studio:** `ShopPhotos.tsx:160-165` đặt lỗi `imageAlt` tách rời khỏi `FormField` (thiếu `aria-invalid`/`aria-describedby`); `ShopPhotos.tsx:83-85` luôn trả focus về nút **Tải ảnh lên** ngay cả khi xóa thất bại (`409 PHOTO_IN_USE`), cuộn khỏi thông báo lỗi thay vì quay về nút xóa `trigger.current`; `ShopPhotos.tsx:145, 152` và `ProductPictures.tsx:19, 29` thiếu `onError` ảnh lỗi và `ProductPictures` chưa chặn tệp 0 byte; `PublishPanel.tsx:47, 58-60` có các nút `"Xem"`/`"Dùng lại"` trùng nhãn ở 20 bản lịch sử và bấm `"Sửa khối này"` không cuộn/focus khối; `BlockEditor.tsx:44-65` có nhãn nút trùng cho các khối cùng loại và `aria-live` không đọc lại khi xóa liên tiếp 2 khối cùng loại; `PreviewFrame.tsx:12, 48` thiếu `tabIndex={-1}` trên `#studio-sample` và mặc định mở khung máy tính `1280px` cả trên điện thoại; `DraftEditor.tsx:134-138, 198` không xóa `viewing` khi mở rồi đóng Trợ lý khiến preview kẹt ở bản cũ.
  3. **Trạng thái phụ Admin:** `InventoryPage.tsx:114, 138, 169-174` nhấp nháy 1 nhịp tồn kho chi nhánh trước khi đổi chi nhánh từ `BranchDetail` và hiện KPI `0 SKU` phía trên màn lỗi; `OrganizationAssignments.tsx:108, 136` có thể lệch dropdown quản lý chi nhánh nếu người đang giữ chức vừa bị ngừng hoạt động/chuyển chi nhánh trong cùng phiên xem.
- **Cách sửa & Test cần có:** Hạ `AdminTopNavbar` từ `<h1>` sang `<p>`/`<span>`, bổ sung skip link, `aria-expanded`, `aria-label` và Escape cho menu user; gắn `error` vào `FormField` của `imageAlt`, trả focus về `trigger.current` khi xóa ảnh lỗi, gắn định danh bản/khối vào `aria-label`, xóa `viewing` khi mở trợ lý, kiểm tra `state.inventory.selectedBranchId === selectedBranchId` ở `InventoryPage`.

#### FE-36 · [P3 · Landing 360px] Lưới `.metrics` 3 cột dễ cắt cột 3 với doanh thu nhiều chữ số
- **File & dòng:** `apps/landing/studio.css:95-101, 612-615, 871-874`
- **Bằng chứng:** `@media (max-width: 640px) { .metrics { gap: 6px; grid-template-columns: 1fr 1.6fr 1fr; } }` kết hợp `.panel { overflow: hidden; }`: vì `1fr` có `min-width: auto`, chuỗi tiền lớn (ví dụ `100.000.000 ₫`) đẩy rộng cột giữa và cắt cột `Tồn khả dụng` ở `360px`.
- **Cách sửa & Test cần có:** Đổi sang `minmax(0, 1fr) minmax(0, 1.6fr) minmax(0, 1fr)` (hoặc `1fr` dưới `390px`) kèm `overflow-wrap: anywhere`; kiểm tra trực quan ở `360px`.

---

## 3. Phần B — Giả thuyết & Rủi ro cần xác minh thêm (Không phải lỗi khẳng định tĩnh)

Các mục dưới đây được phát hiện từ mã nguồn frontend nhưng **phụ thuộc hợp đồng thực tế của `apps/api`, cấu hình môi trường hoặc hành vi trình duyệt thực**, nên được tách riêng khỏi Phần A và cần kiểm chứng bằng thực nghiệm trước khi sửa:

| Mã | Luồng | Tệp & dòng liên quan | Giả thuyết / Rủi ro | Vì sao là giả thuyết & Cách xác minh |
| --- | --- | --- | --- | --- |
| `HYP-01` | Chuyển shop / Đơn cũ | `shopService.ts:12-23`, `ShopProvider.tsx:58-63` vs `docs/platform/specs/storefront.md:33`, `store-access.md:17, 37` | Nếu API `GET /api/v1/shops/:slug` trả `404 STORE_NOT_FOUND` khi shop bị tạm ngưng (đúng chữ ở `storefront.md:33`), frontend sẽ hiện `<MissingShop />` và **chặn luôn đường `/login` + xem đơn cũ** (trái với `store-access.md` BR-5/S3). Hiện `shopService.ts` chỉ bật `ClosedShopRoutes` khi nhận `200 { open: false, page: null }`. | Không đọc `apps/api` trong phạm vi audit này. Cần kiểm tra phản hồi thật của `GET /api/v1/shops/:slug` cho 3 trạng thái: chưa xuất bản, chủ tự gỡ trang, và nền tảng tạm ngưng. |
| `HYP-02` | Đơn hàng trên shop đóng | `OrderDetailsPage.tsx:125`, `PickupLocation.tsx:15`, `branchService.ts:32` | Trên shop đã đóng/tạm ngưng, `PickupLocation` gọi `GET /branch/pickup/read`. Nếu API trả `404 STORE_CLOSED` (như mock trong `closedShop.test.tsx:33`), khách xem đơn cũ luôn thấy lỗi *"Chưa tải được điểm nhận #id"*. | Cần xác minh API có mở `/branch/pickup/read` cho khách đã đăng nhập của shop đóng hay cần nhúng snapshot tên/địa chỉ chi nhánh vào DTO đơn hàng. |
| `HYP-03` | Thanh toán VNPay đa shop | `paymentService.ts:48-55`, `PaymentStatus.tsx:31-71`, `customerReturnPath.ts:12` | Frontend không gửi return URL khi gọi `/create-payment-url`. Nếu backend trả về `/payment-status?orderId=...` thiếu tiền tố `/s/{slug}`, khách của shop khác bị đưa về gốc HappyShop, mất phiên shop và xác minh lỗi. | Phụ thuộc cách `apps/api` dựng `vnp_ReturnUrl` cho từng shop. Cần chạy luồng thử VNPay đầy đủ trên một shop `/s/{slug}` kèm kịch bản hết phiên khi quay lại. |
| `HYP-04` | Studio & Ảnh | `pageEditing.ts:68` vs `docs/platform/specs/storefront.md:36` | Spec quy định `page.images` chỉ dùng hiển thị, không ghi vào bản lưu; nhưng `tidy(page)` giữ nguyên `...page` (không loại bỏ `images`). Nếu API trả `config.images` và DTO `PUT /draft` strict từ chối khóa thừa, lưu nháp sẽ trả `400 INVALID_INPUT`. | Cần đối chiếu schema phản hồi `GET /storefront` và validation của `PUT /draft` ở backend. Dù kết quả thế nào, nên lọc bỏ `images` trong `tidy()` để phòng thủ. |
| `HYP-05` | Studio & Ảnh | `ShopPhotos.tsx:117`, `storeStudio.ts:171`, `DraftEditor.tsx:99`, `CreateStore.tsx:130` | Khi gặp `PHOTO_EXPIRED` hoặc sửa lỗi ngoài luồng sau 4xx (`VERIFIED_ACCOUNT_REQUIRED`, `NOT_READY`), client vẫn gửi lại `Idempotency-Key` cũ. Nếu backend lưu cả biên nhận lỗi 4xx/hết hạn theo khóa này, bấm Thử lại sẽ mãi nhận lại lỗi cũ. | Phụ thuộc chính sách lưu `idempotency_keys` của `apps/api` (chỉ lưu 2xx hay lưu cả 4xx/expired). Cần xác minh với test tích hợp API. |
| `HYP-06` | Quản trị sản phẩm | `useProductEditor.ts:95-97, 141-143` | `sendPictures` (`PUT /product/:id/images`) và `refreshStock` gọi `setProduct(fresh)` nhưng **không cập nhật state `version`**. Nếu backend tăng `version` của sản phẩm sau khi thay ảnh, lần bấm **Lưu thay đổi** tiếp theo sẽ báo oan `409 VERSION_CONFLICT`. | Phụ thuộc `PUT /product/:id/images` ở backend có tăng cột `version` hay không. Cần kiểm tra bằng kịch bản: mở sản phẩm → tải ảnh mới → sửa mô tả → Lưu. |
| `HYP-07` | Quản trị danh mục/banner/voucher | `categoryService.ts:3-5`, `bannerService.ts`, `voucherService.ts` vs `productService.ts:30` | `Category.tsx`, `ManageBanners.tsx`, `Voucher.tsx` gọi đơn lẻ `GET /category/read`, `/banner/read`, `/voucher/read` không truyền phân trang (khác `catalogDirectory.ts` lặp trang 100 mục). Nếu cửa hàng có số mục vượt giới hạn trang mặc định của server, bảng quản trị có thể âm thầm cắt bớt. | Cần xác minh xem các endpoint quản trị này có phân trang mặc định phía server hay trả toàn bộ. |
| `HYP-08` | Múi giờ vận hành | `OrderDetail.tsx:9-12`, `PaymentSettings.tsx:86`, `StockRequestPage.tsx:86`, `TransferReceiptPage.tsx:128`, `Voucher.tsx:41` vs `DashboardView.tsx:25` | Các màn hình này gọi `.toLocaleString("vi-VN")` / `.toLocaleDateString("vi-VN")` không chỉ định `timeZone: "Asia/Ho_Chi_Minh"`, trong khi Dashboard và Báo cáo doanh số cố định giờ Việt Nam. Nhân viên truy cập từ máy đặt múi giờ ngoài UTC+7 sẽ thấy hạn nhận hàng (`pickupDueAt`) và ngày tạo đơn lệch ngày so với báo cáo. | Chỉ phát sinh khi trình duyệt khác múi giờ UTC+7. Cần chốt quy ước chuẩn hóa `timeZone: "Asia/Ho_Chi_Minh"` toàn khu quản trị. |
| `HYP-09` | Ảnh Cloudinary & URL tương đối | `photoUrl.ts:2-4`, `OrderDetailsPage.tsx:48-51` vs `ProductCard.tsx:28-52` | (1) `photoUrl.ts` chèn biến đổi `f_auto,q_auto,c_fill,...` ngay sau `/image/upload/`, sẽ làm hỏng chữ ký nếu sau này dùng Cloudinary signed URL (`s--...--`). (2) Chỉ `OrderDetailsPage` ghép `BACKEND_URL` cho ảnh bắt đầu bằng `/`, còn `ProductCard`/`Cart`/`CheckoutSummary` không ghép (chỉ lỗi nếu `VITE_API_ORIGIN` khác origin web). | Phụ thuộc cấu hình media và triển khai origin thật. Cần xác minh môi trường staging/production. |
| `HYP-10` | Studio Preview & Responsive | `ProductDetails.tsx:103, 207`, `StoreStudio.scss:85, 213`, `StudioEditor.scss:3, 78` vs `docs/platform/templates.md:19` | (1) Trong chế độ xem thử với shop đã có sản phẩm thật, `ProductDetails` vẫn gọi `getRecommendProducts` và để `QuantityControl` mở. (2) Có khe hở 1px giữa `max-width: 768px` và `min-width: 769px` ở tỉ lệ DPI lẻ trên Windows; mobile Studio hiện xếp dọc kèm link nhảy thay vì bố cục 2 tab (**Trao đổi** / **Xem thử**) nêu ở `templates.md:19`. | Cần đo trực quan trên Edge/Chrome ở 360px, 768px, 768.5px (125% scaling), 1440px và đối chiếu kỳ vọng sản phẩm cho mobile Studio. |
| `HYP-11` | Phiên & Điều hướng phụ | `orderService.ts:58-61` + `store.ts:43-47`; `adminReturnPath.ts:5`; `OrderDetailsPage.tsx:86` | (1) `getOrder` dùng `axios` mặc định và `adminBoundary` reset cả `state.orders` (trên HappyShop, đăng xuất admin trong cùng tab xóa state đơn của khách). (2) `adminReturnPath` cắt mất `&product=` và `&need=` sau khi hết phiên. (3) Nút **Quay lại** của `OrderDetailsPage` dùng `navigate(-1)` nên thoát khỏi app nếu mở link trực tiếp, hoặc quay về `/cart` rỗng sau khi vừa đặt đơn. | Một phần là chủ ý thiết kế (allowlist chặt của `adminReturnPath`), nhưng ảnh hưởng trải nghiệm thực tế cần chốt với Product trước khi đổi. |
| `HYP-12` | Landing (`apps/landing`) | `studio.js:27, 51`, `studio.html:18`, `landing.css:164, 326` | (1) Khi trình duyệt tự khôi phục giá trị `<select id="owner">` sau reload, UI có thể hiển thị `"Hoàng Nam"` trong khi biến JS khởi tạo `owner = "anh"`. (2) `landing.css:326` ẩn hoàn toàn `<nav>` ở `<=720px` mà không có menu thay thế; `.featured` không `flex-wrap`. (3) Kiểm tra trùng slug giữa 2 chủ mô phỏng không cập nhật chéo tab trước khi reload. | Phụ thuộc hành vi khôi phục form của từng trình duyệt và độ ưu tiên UX của bản landing tĩnh; cần thử trực tiếp trên Chrome/Edge/Safari mobile. |
| `HYP-13` | Studio & Test `preview:page` | `apps/web/tests/unit/studioEditor.test.tsx:403-416`, `apps/web/src/pages/StoreStudio/PreviewFrame.tsx:16-39`, `apps/web/src/pages/StoreStudio/DraftEditor.tsx:55`, `apps/web/vite.config.ts:5` | Codex chạy Vitest (với `VITE_API_ORIGIN=""`, `VITE_SOCKET_URL=""`) đạt `1014/1015`, chỉ trượt duy nhất **`studioEditor.test.tsx:412`** (`expect(post).toHaveBeenLastCalledWith({ type: "preview:page", page: draft.config }, window.location.origin)`). **Đã xác minh trên mã:** (1) `PreviewFrame.tsx:33-38` chạy timer thật `setTimeout(send, 250)` không dùng fake timers; (2) dòng `406-412` gắn spy vào `contentWindow.postMessage` của `<iframe src="/stores/42/preview">` và kiểm tra đồng bộ sau `MessageEvent`; (3) nếu `.env` gốc đang bật `VITE_STORE_ASSISTANT_ENABLED=true` (nạp qua `vite.config.ts:5`), `DraftEditor.tsx:55` gọi thêm `designs.latest()` vào adapter chung. | **Vì sao là giả thuyết:** Chưa có bản in diff `Expected / Received` của dòng `412` từ log chạy của Codex (và đợt audit này không chạy lại Vitest). Cần đọc log lỗi chi tiết dòng `412` để chốt giữa 2 khả năng: (a) `post` nhận `0` cuộc gọi do khác biệt `contentWindow`/`MessageEvent.source`/`origin` trong jsdom 29 khi `<iframe src>` nạp, hoặc (b) `post` nhận `page` khác `draft.config` do rò rỉ biến `.env` gốc (`VITE_STORE_ASSISTANT_ENABLED`) / trạng thái `ShopPhotos` chưa ổn định. |

---

## 4. Phần C — Khoảng trống kiểm thử (`Test Coverage Gaps`)

Bộ test hiện có trên `apps/web/tests/` và `scripts/landing/demo.test.cjs` rất mạnh ở lớp hợp đồng V2 và cô lập shop cơ bản, nhưng tồn tại các khoảng trống cụ thể đã để lọt toàn bộ lỗi P0/P1 ở Phần A:

1. **Tích hợp route & giỏ khách (`apps/web/tests/unit/commerce/`, `shop/`):**
   - Chưa có test render `AppRoutes` ở trạng thái chưa đăng nhập tại `/cart` (`cartPage.test.tsx` mount thẳng `<Cart />`, còn `shopStorefront.test.tsx:158` đăng nhập trước) → bỏ lọt `FE-01`.
   - `customerLoginRecovery.test.tsx:190` mock thẳng `loginUser` bỏ qua `adaptCustomerSession` → bỏ lọt `FE-04`.
   - `shopStorage.test.ts` chưa kiểm tra tiền tố `shop:{slug}:` cho `checkoutRecovery`, `guest-merge:*`, `cart-add:*` → bỏ lọt `FE-13`.
   - Chưa có test đồng thời `mergeGuestCart` + `App.tsx` `fetchCart()` + rời `/login` giữa chừng (`FE-12`) và kịch bản `fetchCart()` rồi thêm tiếp sau lỗi refresh (`FE-11`).
2. **Checkout, Đơn hàng & Danh sách sản phẩm:**
   - `checkoutPage.test.tsx` chưa phủ validate SĐT, `INVALID_INPUT` khi đang có `recovery`, `CUSTOMER_PROFILE_REQUIRED`, `paymentModes: []`, `resolvePrevious`, tự `fetchCart()` khi mount, và xóa báo giá cũ khi re-quote thất bại (`FE-03`, `FE-10`, `FE-15`, `FE-26`).
   - `ordersPage.test.tsx` & `orderDetailsPage.test.tsx` dùng state dựng sẵn `status: "succeeded"`, chưa test nhịp render đầu `status: "idle"`, luồng `OrderDetailsPage → OrdersPage`, và nút `"Thanh toán"` với `cash_pickup`/`none` (`FE-14`, `FE-26`).
   - `quantityControl.test.tsx` & `cartPage.test.tsx` chưa test Backspace/gõ 2 chữ số, `quantity > 99`, và đếm số lần gọi `getProductAvailability` (`FE-25`).
   - Chưa có unit test riêng cho `money.ts` và chưa test đổi danh mục khác bộ lọc / `?sort=newest` / `?inStock=false` ở `productsPage.test.tsx` (`FE-27`).
3. **Studio & Ảnh (`apps/web/tests/unit/studio*.test.tsx`, `shopPreview.test.tsx`):**
   - `studioAssistant.test.tsx` chưa test lỗi `designs.latest` hoặc `SESSION_NOT_FOUND` khi có `description`, và chưa test polling gặp lỗi tạm có `code` 503/429 (`FE-06`, `FE-07`).
   - `studioEditor.test.tsx` chưa test đổi Hero `photo → plain` khi đã chọn ảnh/alt, validate tệp ảnh client-side, lỗi `PHOTO_TOO_LARGE`/`INVALID_PHOTO`/`PHOTO_LIMIT`, bấm đúp xóa ảnh, lưu nháp khi đang tải ảnh, `PreviewFrame` hợp nhất `page.images`, `keepMine` lỗi mạng, `PublishPanel.visit` unmount, `GoodsPicker` lỗi mạng và `serverProblems` ở `finder`/`compare`/`listing` (`FE-08`, `FE-09`, `FE-22`, `FE-23`, `FE-24`).
   - `studioGuide.test.tsx`, `storePortfolio.test.tsx`, `studioIntake.test.tsx` lần lượt thiếu test `dirty === true`, `visibilitychange` giữa `enter()`, và `submit` hủy `ask()`.
4. **Quản trị (`apps/web/tests/unit/admin/`, `admin-operations/`, `products/`):**
   - **Không có bất kỳ test focus sau re-render + `setTimeout(0)` nào cho `AdminDialog`** (`adminOperations.test.tsx`, `bannerRecoveryUi.test.tsx`) → bỏ lọt `FE-02` trên toàn bộ 8+ hộp thoại.
   - **Không có tệp test cho `Role.tsx`** (`FE-18`) và **không có component test cho `TransferReceiptPage.tsx`** (`FE-16`, `FE-18`).
   - Không có test cho `/admin/stock-request` (`FE-17`), `BranchDetail` khi CRUD nhân viên lỗi (`FE-16`), `AdminLeftNavbar` khi `isMobileOpen && isSidebarCollapsed` (`FE-31`), `ProductList` ở `query.page > pages` (`FE-29`), double-submit ở `ProductEditor`/`StockDialog`/`BranchManager` (`FE-28`), và lọc `javascript:` ở `ManageBanners` (`FE-30`).
5. **Landing & Trợ năng/Mobile (`scripts/landing/demo.test.cjs`, `apps/web/tests/unit/storefront/`, `ui/`):**
   - `demo.test.cjs` chỉ test `hash("manual")` chứ chưa test click nút `[data-do="manual"]`, chưa test màu `"den"` ở bước 3, chưa test focus/live-region ở bước 4 và modal, chưa test hộp thoại trùng slug (`FE-19`, `FE-32`).
   - Chưa có test `NotificationInbox` nằm trong `MainLayout`/`Nav` với `Escape`, test 1 thẻ `<main>` duy nhất trên các trang thật, test `Bot`/`ChatRealTime` bàn phím + sản phẩm thiếu ảnh, và test CSS cho `:focus-visible` trên radio sao / `forced-colors` (`FE-20`, `FE-33`, `FE-34`).

---

## 5. Phần D — Kế hoạch khắc phục Frontend HappyShop

Kế hoạch chia thành **3 đợt (Wave)** theo thứ tự rủi ro và phụ thuộc, mỗi gói thay đổi mỏng, độc lập, có tiêu chí nghiệm thu rõ ràng để triển khai và kiểm thử tuần tự.

### Wave 1 — Gỡ lỗi chặn luồng & P0/P1 cốt lõi (Ưu tiên hoàn thành trước buổi thử chủ shop thật T37)

| Gói việc | Mã lỗi xử lý | Phạm vi tệp dự kiến | Tiêu chí hoàn thành & Test bắt buộc |
| --- | --- | --- | --- |
| **W1.1 · Sửa `AdminDialog` & lớp phủ thông báo** | `FE-02`, `FE-20` (phần `NotificationInbox`) | `AdminOperations.tsx`, `Nav.tsx`, `MainLayout.scss` | Dùng `onCloseRef` + deps `[open]` + `clearTimeout`, render `AdminDialog` qua `createPortal(..., document.body)`, chặn `Nav` xử lý `Escape` khi có modal mở. Pass test gõ liên tục nhiều ký tự trong dialog + flush timer và test `NotificationInbox` trong `MainLayout` + `Nav`. |
| **W1.2 · Mở lại giỏ khách & khóa chặt Checkout/Cart** | `FE-01`, `FE-03`, `FE-10`, `FE-11`, `FE-12`, `FE-13`, `FE-15` | `AppRoutes.tsx`, `App.tsx`, `Login.tsx`, `PaymentPage.tsx`, `useCheckoutQuote.ts`, `checkoutService.ts`, `cartOperations.ts`, `guestCartMerge.ts`, `checkoutRecovery.ts` | Khách chưa đăng nhập vào được `/cart`; `PaymentPage` validate SĐT và bảo toàn `checkoutKey` khi gặp `INVALID_INPUT`; `useCheckoutQuote` xóa báo giá cũ đồng bộ khi đổi đầu vào/lỗi; xóa `cart-add:*` ngay sau `setCartLine` 200; bọc `mergeGuestCart` vào `runCartOperation` và bọc `shopKey(...)` cho cả 3 khóa `sessionStorage`; `PaymentPage` gọi `fetchCart()` khi mount & sau `resolvePrevious`. Pass toàn bộ test mới cho giỏ khách, recovery, quote race và đa shop. |
| **W1.3 · Ổn định Studio, Trợ lý AI & Ảnh** | `FE-06`, `FE-07`, `FE-08`, `FE-09`, `FE-23` (phần `PreviewFrame`) | `StoreAssistant.tsx`, `useDesignSession.ts`, `BlockFields.tsx`, `ShopPhotos.tsx`, `pageEditing.ts`, `PreviewFrame.tsx` | Không tự gọi lại `propose()` sau lỗi/hết phiên; polling giữ nguyên phiên khi gặp lỗi tạm 5xx/429; đổi Hero sang `plain` xóa `imageAssetId`/`imageAlt`; `ShopPhotos` kiểm tra MIME/5 MiB/0 byte/100 ảnh phía client và không hiện nút Thử lại cho lỗi vĩnh viễn; `PreviewFrame` hợp nhất `page.images` và chặn `width === 0`. |
| **W1.4 · Sửa phiên đăng nhập, chuyển shop, cô lập test & lỗi chặn Quản trị** | `FE-04`, `FE-05`, `FE-16`, `FE-17`, `FE-18`, `FE-37`, `HYP-13` | `userService.ts`, `shopService.ts`, `ShopProvider.tsx`, `employeeSlice.ts`, `branchSlice.ts`, `transferReceiptSlice.ts`, `BranchDetail.tsx`, `Category.tsx`, `TransferReceiptPage.tsx`, `AppRoutes.tsx`, `Role.tsx`, `apps/web/vite.config.ts`, `studioEditor.test.tsx` / `PreviewFrame.tsx` | `userService` không nuốt `EM` khi `EC !== 0`; 404/403 ở `/stores/:id/admin` và `/preview` hiển thị `MissingShop` kèm đường về `/studio`; lỗi CRUD nhân viên và chi tiết phiếu chuyển không xóa bảng danh sách; `/admin/stock-request` redirect đúng tab và đủ `allowedRoles`; `Role.tsx` bảo vệ `STORE_OWNER`; `TransferReceiptPage` lọc nút Duyệt/Từ chối theo quyền và có ref chống bấm đúp; Vitest cô lập hoàn toàn khỏi `.env` gốc (hết timeout trên `storeAdmin`/`shopPreview`/`shopStorefront`) và khép lỗi `studioEditor.test.tsx:412` (`preview:page`) đạt `1015/1015`. |

### Wave 2 — Xử lý race condition, hoàn thiện Đơn hàng/Khám phá, Quản trị và `apps/landing`

| Gói việc | Mã lỗi xử lý | Phạm vi tệp dự kiến | Tiêu chí hoàn thành & Test bắt buộc |
| --- | --- | --- | --- |
| **W2.1 · Khắc phục Landing & Studio mô phỏng** | `FE-19`, `FE-32`, `FE-36` | `apps/landing/studio.js`, `studio.html`, `studio.css`, `base.css`, `scripts/landing/demo.test.cjs` | Click **Tự chọn mẫu** vào đúng `manual = true`; nền `"den"` bước 3 đạt chuẩn tương phản WCAG AA; cập nhật tại chỗ ở bước 4 giữ focus + `<details>` + `aria-live`; quản lý focus `<dialog>`, thêm lối quay lại khi trùng slug, bổ sung skip link/`<noscript>`, sửa lưới `.metrics` ở `360px`. Pass `npm run test:landing` mở rộng. |
| **W2.2 · Đơn hàng, `QuantityControl`, `Cart` & Bộ lọc** | `FE-14`, `FE-25`, `FE-26`, `FE-27` | `OrderDetailsPage.tsx`, `OrdersPage.tsx`, `orderSlice.ts`, `QuantityControl.tsx`, `Cart.tsx`, `PaymentPage.tsx`, `checkoutService.ts`, `ProductsPage.tsx`, `productQuery.ts`, `money.ts` | Hết nhấp nháy lỗi/rỗng khi tải đơn; ẩn nút **Thanh toán** với đơn tiền mặt/0đ; gõ số lượng nhiều chữ số mượt trên bàn phím, không tụt số lượng >99, không gọi thừa API tồn; gắn `categoryId` cho `filters`, sửa `?sort=newest`, `?inStock=false` và `readMoney("0.500")`. |
| **W2.3 · Race condition Studio, Quản trị & `ManageBanners`** | `FE-21`, `FE-22`, `FE-23` (phần còn lại), `FE-24`, `FE-28`, `FE-29`, `FE-30` | `Login.tsx`, `Register.tsx`, `AccountPage.tsx`, `adminSlice.ts`, `DraftEditor.tsx`, `DesignAssistant.tsx`, `PublishPanel.tsx`, `PortfolioPage.tsx`, `CreateStore.tsx`, `GoodsPicker.tsx`, `BlockEditor.tsx`, `stockRequestRecovery.ts`, `useProductEditor.ts`, `StockDialog.tsx`, `BranchManager.tsx`, `TransferLifecycleActions.tsx`, `ProductList.tsx`, `AdminPage.tsx`, `StockRequestPage.tsx`, `ManageBanners.tsx` | Đóng toàn bộ race condition/double-submit, chuẩn hóa `stockRequestRecovery` theo `shopKey` + `accountId`, chuẩn hóa lỗi tiếng Việt cho nhận hàng chênh lệch, thêm xác nhận ghi đè ở `DesignAssistant`, so sánh sâu không nhạy thứ tự khóa ở `DraftEditor`, bảo vệ `href` và đồng bộ đường dẫn nội bộ + validate ảnh ở `ManageBanners`. |

### Wave 3 — Mobile 360/768/1440px, Bàn phím, Trợ năng WCAG & Xác minh giả thuyết Phần B

| Gói việc | Mã lỗi / Giả thuyết xử lý | Phạm vi tệp dự kiến | Tiêu chí hoàn thành & Test bắt buộc |
| --- | --- | --- | --- |
| **W3.1 · Bàn phím, Focus & Mobile Storefront/Admin** | `FE-20` (phần còn lại), `FE-31`, `FE-33`, `FE-34` | `ProductDetails.scss`, `ProductReviews.tsx`, `ChatRealTime.tsx`, `ChatRealTime.scss`, `Bot.tsx`, `Bot.scss`, `Nav.tsx`, `AccountPage.tsx`, `PaymentPage.tsx`, `PaymentPage.scss`, `OrdersPage.tsx`, `OrderDetailsPage.tsx`, `OrderDetailsPage.scss`, `PaymentStatus.tsx`, `PaymentStatus.scss`, `StoreFooter.scss`, `ProductFilters.tsx`, `AdminLeftNavbar.tsx`, 9 tệp SCSS có `outline: none` | Đạt 1 thẻ `<main>` duy nhất trên mọi trang; vòng focus hiển thị rõ trên radio sao, chat và Windows High Contrast (`forced-colors`); `Bot`/`ChatRealTime` hỗ trợ `Escape`, focus, `aria-live`, ảnh dự phòng không 404 và hiển thị gọn ở `360px`; drawer mobile quản trị giữ đủ nhãn khi đã thu gọn trên desktop; hết lỗi sticky/overflow trên `360px`. |
| **W3.2 · Hoàn thiện P3 & Khép 13 giả thuyết Phần B** | `FE-35`, `HYP-01`…`HYP-13` | `AdminTopNavbar.tsx`, `AdminPage.tsx`, `Role.tsx`, `ShopPhotos.tsx`, `PublishPanel.tsx`, `BlockEditor.tsx`, `PreviewFrame.tsx`, `InventoryPage.tsx`, `OrganizationAssignments.tsx`, phối hợp kiểm tra `apps/api` cho `HYP-01`…`HYP-07` | Một `<h1>` duy nhất mỗi trang quản trị; gắn `aria-invalid` cho `imageAlt`; kiểm chứng thực nghiệm toàn bộ giả thuyết `HYP-01`…`HYP-13` trên môi trường dev cục bộ với 2 shop thật, 2 trình duyệt/tab và 3 khung hình 360 / 768 / 1440 px + Windows High Contrast. |

### Lộ trình xác minh sau khi triển khai từng Wave (Kế hoạch chạy — chưa chạy trong đợt audit này)

```powershell
# Kiểm tra kiểu và bộ test Web sau mỗi gói Wave 1–3
npm run typecheck --workspace @sales/web
npm run test --workspace @sales/web
npm run build --workspace @sales/web

# Kiểm tra Landing sau W2.1
npm run test:landing
```

Kết hợp rà soát thủ công bằng bàn phím (`Tab` / `Shift+Tab` / `Enter` / `Space` / `Escape`) và trình duyệt thực ở `360px`, `768px`, `1440px` cho 7 hành trình:
1. Khách vãng lai thêm hàng → mở `/cart` → chỉnh số lượng bằng bàn phím → đăng nhập (gộp giỏ) → đặt đơn tiền mặt và VNPay → xem chi tiết và lịch sử đơn.
2. Cùng tài khoản mở 2 shop (`/s/shop-a`, `/s/shop-b`) và 2 tab, kiểm tra ranh giới giỏ, `checkoutRecovery` và đóng/tạm ngưng shop.
3. Chủ shop tạo shop bằng mô tả AI và thủ công → tải/chọn/đổi Hero `photo↔plain`/xóa ảnh → lưu nháp/xung đột 2 tab/mở bán → kiểm tra xem trước điện thoại & máy tính.
4. Chủ shop và nhân viên (kho/bán hàng/quản lý chi nhánh) thao tác gõ tiếng Việt liên tục trong mọi hộp thoại quản trị, xử lý đơn/phiếu chuyển kho và mở menu mobile.
5. Kiểm tra độc lập `apps/landing/index.html` và `apps/landing/studio.html` (kể cả khi tắt mạng, chọn `"Tự chọn mẫu"`, thử mẫu nền `"den"`, chỉnh sửa bằng bàn phím và thao tác giỏ hàng mô phỏng).

---

## 6. Trạng thái bàn giao & Các phần chưa làm (Ngoài phạm vi đợt audit tĩnh này)

### Đã hoàn thành đầy đủ (Sẵn sàng bàn giao)
- **7/7 luồng audit tĩnh** (`Đăng nhập & Phiên`, `Chuyển shop & Cô lập`, `Studio & Ảnh`, `Giỏ & Đặt hàng`, `Quản trị`, `Landing`, `Mobile & Bàn phím`) đã rà soát xong, đối chiếu trực tiếp từng tệp/dòng mã nguồn và ghi nhận **37 nhóm lỗi chắc chắn (`FE-01`…`FE-37`)** cùng **13 giả thuyết (`HYP-01`…`HYP-13`)**.
- Đã tích hợp và đối chiếu kết quả chạy Vitest do Codex cung cấp (`1014/1015` khi để trống `VITE_API_ORIGIN`/`VITE_SOCKET_URL`, trượt `studioEditor.test.tsx:412`, và timeout trên `storeAdmin`/`shopPreview`/`shopStorefront` với cấu hình local).
- Đã lập đầy đủ danh sách khoảng trống kiểm thử (Phần C) và kế hoạch khắc phục 3 Wave (Phần D).

### Phần còn chờ ở giai đoạn tiếp theo (Chưa thực hiện theo ranh giới chỉ-đọc)
1. **Chốt diff lỗi `studioEditor.test.tsx:412` (`HYP-13`):** Cần đọc log `Expected / Received` từ lần chạy của Codex (hoặc chạy đơn lẻ khi vào bước sửa) để phân biệt lỗi jsdom `MessageEvent`/`contentWindow` với rò rỉ cờ `.env` gốc (`VITE_STORE_ASSISTANT_ENABLED`).
2. **Xác minh liên thông với `apps/api` (`HYP-01`…`HYP-07`, `HYP-09`):** Đối chiếu hợp đồng thực tế phía backend (chưa đọc `apps/api` trong đợt này) cho trạng thái shop bị tạm ngưng, `/branch/pickup/read` trên shop đóng, `vnp_ReturnUrl` có `/s/{slug}`, `PUT /draft` với `page.images`, `Idempotency-Key` sau 4xx/`PHOTO_EXPIRED`, và `version` sau `PUT /product/:id/images`.
3. **Kiểm chứng trực quan trên trình duyệt thực (`HYP-08`, `HYP-10`, `HYP-12`):** Thử trực tiếp 360px / 768px / 768,5px / 1440px, Windows High Contrast (`forced-colors: active`) và múi giờ ngoài UTC+7 trước khi đóng Wave 3.
4. **Thực thi sửa mã & chạy bộ test xác minh:** Triển khai lần lượt Wave 1 → Wave 3 và chạy lại `typecheck`, `test --workspace @sales/web`, `test:landing` và `build`.
