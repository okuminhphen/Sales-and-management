# HappyShop UI Foundation

Tài liệu này là contract giao diện dùng chung cho storefront và admin. Foundation
được thiết kế để migrate tăng dần: component React Bootstrap/SCSS cũ vẫn hoạt
động, còn code mới dùng semantic tokens và primitives của HappyShop.

## 1. Nguyên tắc

- Dùng semantic token thay vì hard-code màu, spacing, radius hoặc shadow.
- Ưu tiên HTML native; Radix chỉ dùng cho interaction khó tự triển khai đúng.
- Feature chỉ import từ `src/components/ui`, không import `@radix-ui/*` trực tiếp.
- Primitive không gọi API, Redux, router hoặc chứa business logic.
- Trạng thái không được truyền đạt chỉ bằng màu; luôn có text hoặc accessible name.
- Icon-only button bắt buộc có `label`.

## 2. Import order

Bootstrap phải được load trước, legacy CSS tiếp theo, foundation sau cùng:

```tsx
import "bootstrap/dist/css/bootstrap.min.css";
// App.tsx tiếp tục load legacy index.css trước foundation.
import "./index.css";
import "./styles/index.scss";
```

Không đổi thứ tự này và không xóa `index.css` cho tới khi từng consumer đã được
kiểm kê, migrate và có regression test.

## 3. Semantic tokens

Token nằm trong `src/styles/_tokens.scss` và sử dụng prefix `--hs-`.

### Màu

| Nhóm | Token nên dùng |
|---|---|
| Nền trang | `--hs-color-canvas`, `--hs-color-canvas-subtle` |
| Card/panel | `--hs-color-surface` |
| Text | `--hs-color-ink`, `--hs-color-ink-muted` |
| Border | `--hs-color-border`, `--hs-color-border-strong` |
| Brand/CTA | `--hs-color-brand`, `--hs-color-brand-hover`, `--hs-color-on-brand` |
| Trạng thái | `--hs-color-success-*`, `warning-*`, `danger-*`, `info-*` |
| Keyboard focus | `--hs-color-focus` |

Không dùng brand color thay cho success/warning/danger. Với trạng thái nghiệp vụ,
feature phải map domain enum sang `UiStatus` trước khi render.

### Typography và spacing

- `--hs-font-display`: heading marketing/KPI nổi bật.
- `--hs-font-body`: nội dung, form, bảng và dashboard.
- Spacing dùng `--hs-space-1` đến `--hs-space-24`.
- Radius dùng `--hs-radius-sm|md|lg|pill`.
- Elevation chỉ có `--hs-shadow-none|raised|overlay`.

Admin có thể đặt `data-hs-density="compact"` tại layout boundary để giảm chiều
cao control. Không đặt density riêng lẻ ở từng button.

## 4. Primitives

Import public API:

```tsx
import {
  Button,
  FeedbackState,
  IconButton,
  StatusBadge,
  Surface,
  Tooltip,
} from "../components/ui";
```

### Button

```tsx
<Button variant="primary">Thêm vào giỏ</Button>
<Button loading variant="secondary">Đang lưu</Button>
<Button variant="danger">Xóa</Button>
```

Variant: `primary | secondary | ghost | danger`. Size: `sm | md | lg`. Button
mặc định dùng `type="button"`; form submit phải truyền `type="submit"` rõ ràng.

### IconButton và Tooltip

```tsx
<Tooltip content="Mở giỏ hàng">
  <IconButton label="Mở giỏ hàng">
    <CartIcon />
  </IconButton>
</Tooltip>
```

`label` là accessible name; icon được xem là decorative. Tooltip không thay thế
accessible name và không được chứa thông tin bắt buộc duy nhất.

### Surface

```tsx
<Surface as="article" elevation="raised">
  {/* Consumer tự quản heading hierarchy. */}
</Surface>
```

Element hợp lệ: `div | section | article | aside`. Surface không tự tạo heading
và không dùng blur/glass mặc định.

### StatusBadge

```tsx
const visualStatus = order.status === "completed" ? "success" : "warning";

<StatusBadge status={visualStatus}>
  {order.status === "completed" ? "Đã hoàn tất" : "Đang xử lý"}
</StatusBadge>
```

Status UI: `neutral | info | success | warning | danger`. Không truyền domain enum
thẳng vào primitive.

### FeedbackState

```tsx
<FeedbackState
  action={<Button onClick={reload}>Thử lại</Button>}
  message="Vui lòng kiểm tra kết nối và thử lại."
  state="error"
  title="Không thể tải sản phẩm"
/>
```

State: `loading | empty | error`. Primitive không tự retry/fetch; consumer sở hữu
action. Chọn `headingLevel` phù hợp với hierarchy của trang.

## 5. Accessibility checklist

- Tab tới được mọi control và focus ring không bị che.
- Enter/Space kích hoạt button; Escape đóng Tooltip.
- Icon-only action có accessible name cụ thể, không dùng “Click here”.
- Text/CTA đạt WCAG AA; trạng thái có text ngoài màu.
- Zoom 200% không mất nội dung hoặc control.
- Motion không thiết yếu phải tắt với `prefers-reduced-motion: reduce`.
- Kiểm tra tối thiểu ở 320, 375, 768, 1024 và 1440 px.

## 6. Migration recipe

Migrate từng component hoặc màn hình, không rewrite toàn bộ:

1. Giữ nguyên API/Redux/business behavior và thêm regression test nếu cần.
2. Map domain data sang UI props ở feature boundary.
3. Thay hard-code bằng semantic tokens.
4. Thay control đơn giản bằng HappyShop primitive.
5. Giữ React Bootstrap control chưa migrate; compatibility đã có test.
6. Chạy focused test, Web typecheck và build.
7. Chỉ xóa legacy selector khi search xác nhận không còn consumer.

## 7. Không được làm

- Import `@radix-ui/*` bên ngoài `components/ui/Tooltip`.
- Dùng `@ts-ignore`, `@ts-nocheck`, `any` để né contract.
- Gắn fetch, Redux, router hoặc authorization vào primitive.
- Thêm Tailwind/shadcn/MUI/Ant Design trong initiative này.
- Xóa legacy SCSS hàng loạt hoặc thay đổi API/database/auth khi migrate UI.
