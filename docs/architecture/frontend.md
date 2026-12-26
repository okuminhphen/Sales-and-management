# Kiến trúc Frontend (apps/web)

Cập nhật: 2026-12-26. Stack: React 19, Vite 7, TypeScript, Redux Toolkit, React Router 7,
React Bootstrap + SCSS, Socket.IO client, Vitest + Testing Library.

## Cấu trúc hiện tại

```text
src/
  index.tsx, App.tsx      bootstrap, provider, khôi phục phiên/giỏ
  routes/                 AppRoutes, PrivateRoutes, RouteErrorBoundary
  layouts/                MainLayout (storefront), AdminLayout, AuthLayout
  pages/                  màn hình admin/kho và vài trang tĩnh
  components/             màn hình storefront (ProductsPage, PaymentPage…) + component dùng lại
    ui/                   primitive design system (Button, Surface, StatusBadge, Tooltip…)
    storefront/, admin/   component theo khu vực
  services/               gọi API (axios) + parser contract V2 (`*-v2.contract.ts`)
  store/slices/           Redux state theo tài nguyên
  types/                  kiểu dữ liệu theo domain
  middlewares/axiosConfig base URL theo shop, cookie, chuẩn hóa lỗi
  config/shop.ts          shop của trang: slug, đường dẫn, khóa lưu trữ
  providers/              ShopProvider, reCAPTCHA, Google OAuth (đang đóng)
  utils/                  tiền tệ, giỏ local, checkout recovery…
```

Điểm tốt: không còn `any` hay `@ts-nocheck`; contract V2 được parse ở tầng service trước khi
vào UI; design system có primitive riêng; lazy-load route khách hàng.

## Shop của trang

- `/s/{slug}/…` là trang mua hàng của một shop, `/stores/{storeId}/admin…` là khu quản trị của một shop, còn lại là HappyShop. [`config/shop.ts`](../../apps/web/src/config/shop.ts) đọc địa chỉ một lần khi tải trang.
- Đổi shop là tải lại trang. Trình duyệt tự bỏ Redux, yêu cầu đang chờ và kết nối chat của shop cũ. Vì vậy đi sang shop khác bằng
  `<a href>`, không dùng `<Link>`.
- Trong một shop, `<Link>` và `navigate` tự thêm địa chỉ shop. Liên kết `<a href>` thường phải qua `shopPath()`.
- Khóa mới trong `sessionStorage` hoặc `localStorage` phải qua `shopKey()`, trừ khi tên khóa đã có ID khách.
- `customerApi` và client mặc định gọi `/shops/{slug}`. Trong khu quản trị theo shop, mọi client gọi `/stores/{storeId}`. Ở `/admin`, `adminApi` không
  nêu shop.
- Trang đăng nhập quản trị không hiện tên shop, vì tên của bản nháp là thông tin riêng. `ManagedShopProvider` đọc tên sau khi đăng nhập.
- `useShop()` trả tên shop. Không viết chữ HappyShop vào màn hình dùng chung cho mọi shop.

Địa chỉ, khóa và lỗi nằm ở hợp đồng [trang mua hàng](../../specs/007-store-scope-web/contracts/shop-address.md) và
[khu quản trị](../../specs/008-store-scope-admin/contracts/admin-address.md).

## Trang chủ dựng từ khối

- `GET /shops/{slug}` trả cấu hình trang phiên bản 2. `ShopProvider` giữ nó trong `useShop().page`. HappyShop chưa có trang riêng nên `page` trống và dùng trang chủ cũ.
- [`BlockPage.tsx`](../../apps/web/src/components/storefront/blocks/BlockPage.tsx) là nơi duy nhất ánh xạ loại khối sang component. Loại chưa biết được bỏ qua. Thêm loại khối thì thêm một file và một dòng ở đây.
- Mỗi khối tự tải dữ liệu bằng `useLoaded`. Hết hàng thì khối tự ẩn, lỗi thì chỉ khối đó báo và có nút tải lại.
- Màu và chữ của shop nằm trong `_themes.scss`, bật bằng `data-palette` và `data-font-pair` trên `<html>` để hộp thoại cũng theo. Component chỉ dùng token, không viết mã màu.

## Giao diện và bàn phím

- Trang mặc định của HappyShop tải tối đa tám sản phẩm qua `shopProducts.list` và đọc banner độc lập qua `readShopBanner`. Shop có cấu hình trang vẫn dùng `BlockPage`. Thông báo trên cùng ưu tiên hàng minh họa, sau đó là xem thử, cuối cùng là thông báo nhận hàng.
- [`_tokens.scss`](../../apps/web/src/styles/_tokens.scss) đặt màu mặc định. Màu nhấn và bóng của thành phần dùng chung phải theo bảng màu đang chọn. [`themes.test.ts`](../../apps/web/tests/unit/ui/themes.test.ts) kiểm tra chữ, bốn trạng thái và vòng focus cho các bảng màu cùng hai chế độ quản trị.
- Web nạp Be Vietnam Pro cục bộ ở `index.tsx` (400, 500, 600, 700 dạng đứng, bộ latin, latin-ext và vietnamese). Tiêu đề dùng chung `--hs-letter-spacing-tight` và `--hs-line-height-tight` để chừa chỗ cho dấu tiếng Việt. Tiêu đề dùng `--hs-font-display` để nhận kiểu chữ của shop. `MotionReveal` chỉ chạy CSS khi người dùng cho phép chuyển động. Trình duyệt xử lý cuộn.
- [`AdminPage`](../../apps/web/src/pages/AdminPage/AdminPage.tsx) mặc định dùng giao diện tối, giữ lựa chọn sáng đã lưu trong `admin_theme`. Chủ đề áp dụng trên `<html>` để hộp thoại ngoài cây quản trị cũng nhận đúng màu.
- Ctrl+K hoặc Cmd+K mở [bảng lệnh](../../apps/web/src/components/admin/AdminCommandPalette.tsx). Các tab lấy từ `getAdminNavigation(role)`. Có thể tìm không dấu, dùng phím mũi tên để chọn, Enter để mở và Escape để đóng. Lệnh mở trang bán hàng chỉ có khi shop có địa chỉ công khai hoặc là HappyShop.

## Soạn trang và xem thử

- `/stores/{storeId}/preview` là trang mua hàng thật, đọc qua API quản trị nên xem được cả shop chưa mở bán. Nó dùng phiên của Studio nhưng không bao giờ kết thúc phiên đó, và không có giỏ, đăng nhập hay chat.
- Studio đặt trang này trong một khung và gửi bản đang sửa bằng `postMessage`. Hai bên chỉ nhận tin cùng origin và đúng cửa sổ. `nginx.conf` chặn site khác nhúng trang.
- Luật soạn khối nằm ở [`pageEditing.ts`](../../apps/web/src/pages/StoreStudio/pageEditing.ts), không có React. Máy chủ kiểm lại mọi thứ.
- `CompareBlock` đọc hai sản phẩm riêng, nên một bên lỗi thì bên kia vẫn hiện. Hàng tên máy đứng yên khi cuộn. `MainLayout` đo chiều cao đầu trang bằng `ResizeObserver` và đặt `--hs-sticky-top` để hàng này không bị che.
- Thêm loại khối cần: hợp đồng, `BlockPage.tsx`, `pageEditing.ts` và `BlockFields.tsx`.

## Form dài trong khu quản trị

[`ManageProducts`](../../apps/web/src/components/ManageProducts) là mẫu cho form mới:

- Luật của form nằm trong một file không có React, nên test được mà không dựng màn hình.
- Một hook lo tải, lưu và lỗi. Component chỉ hiển thị.
- [`unsavedForm.ts`](../../apps/web/src/utils/unsavedForm.ts) giữ nội dung chưa lưu theo shop và tài khoản, còn nguyên sau khi đăng nhập lại.
- Lỗi máy chủ có `path`. Form đưa lỗi về đúng ô và chuyển con trỏ tới ô đầu tiên.
- Token `--hs-*` phải khai báo trong `_tokens.scss`. Trình duyệt bỏ cả dòng CSS khi token chưa có, nên `designTokens.test.ts` chặn trước.

## Điểm chưa hợp lý

| Vấn đề | Ảnh hưởng | Đề xuất |
| --- | --- | --- |
| Màn hình nằm lẫn ở `components/` (`ProductsPage`, `OrdersPage`, `PaymentPage`) và `pages/` | Khó tìm, ranh giới mờ | Chuyển sang cấu trúc theo feature (bên dưới) |
| Code một tính năng nằm rải 4 nơi: `services/`, `store/slices/`, `types/`, `components/` | Sửa một tính năng phải mở nhiều thư mục | Gom theo feature |
| Chồng thư viện style: Bootstrap + SCSS + FontAwesome + react-icons + `index.css` là **Tailwind v4 đã build sẵn** (61 KB) trong khi Tailwind không được cài và `tailwind.css` không được import | Class Tailwind mới sẽ không hoạt động; CSS reset của Tailwind và Bootstrap chồng nhau | Chọn một hệ: hoặc cài `@tailwindcss/vite` và build từ `tailwind.css`, hoặc bỏ Tailwind, giữ Bootstrap + SCSS token; chọn một bộ icon |
| Component lớn: `Register.tsx` 775 dòng, `ChatRealTime.tsx` 441 dòng | Khó test/review | Tách hook (`useRegisterFlow`, `useOtpChallenge`) và component con |
| Route khách có `:userId` (`/orders/user/:userId`, `/user-account/:userId`) | Dư thừa; dễ lộ ID | Dùng `/account`, `/orders`; lấy user từ phiên |

## Cấu trúc đích (chuyển dần, mỗi PR một feature)

```text
src/
  app/            router, store, providers, layouts
  features/
    catalog/      api.ts, components/, hooks/, types.ts, slice.ts, pages/
    cart/
    checkout/
    orders/
    account/
    admin-inventory/
    admin-organization/
    chatbot/
  shared/
    ui/           design system (hiện là components/ui)
    lib/          http client, money, format
```

Quy tắc: feature chỉ import từ `shared/` và `public API` (`index.ts`) của feature khác; không
import sâu vào nội bộ feature khác.
