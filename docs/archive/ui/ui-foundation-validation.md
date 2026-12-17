# Biên bản kiểm chứng UI Foundation

Ngày kiểm chứng: 2026-09-30  
Phạm vi: `ui-foundation` (UF01–UF10)

## 1. Kết quả tự động

| Quality gate | Kết quả |
|---|---|
| `npm run test --workspace @sales/web` | Đạt — 28 test files, 113 tests |
| `npm run typecheck --workspace @sales/web` | Đạt — TypeScript không có lỗi |
| `npm run build --workspace @sales/web` | Đạt — Vite production build hoàn tất |
| `git diff --check` | Đạt — không có whitespace error/conflict marker |
| Radix import boundary | Đạt — chỉ `components/ui/Tooltip` import Radix trực tiếp |
| Primitive architecture boundary | Đạt — không import Redux, router, Axios, store hoặc service |
| Dependency audit | Không có high/critical; còn 2 moderate của React Router hiện hữu |

Build vẫn cảnh báo hai chunk lớn hơn 500 kB (`react` và entry bundle). Đây là
baseline cần xử lý bằng route-level code splitting ở capability consumer; không
phải lỗi của foundation và không nên chữa bằng cách xóa legacy code trong module
này.

## 2. Accessibility và interaction

- Native button semantics, accessible name, disabled/loading và live-region được
  kiểm tra bằng React Testing Library.
- Tooltip mở bằng keyboard focus và đóng bằng `Escape`; feature không tiếp xúc
  trực tiếp với Radix parts.
- Focus ring có độ tương phản rõ trên canvas/surface; `forced-colors: active`
  dùng system color `Highlight`.
- `prefers-reduced-motion: reduce` loại bỏ smooth scrolling, transition và
  animation không thiết yếu; spinner của Button/FeedbackState được tắt rõ ràng.
- StatusBadge luôn có text, vì vậy không truyền đạt trạng thái chỉ bằng màu.

Các cặp màu chính đều vượt WCAG AA cho text thường:

| Cặp màu | Contrast ratio |
|---|---:|
| Ink / canvas | 16.72:1 |
| Muted ink / canvas | 7.30:1 |
| On-brand / brand | 5.91:1 |
| Success / success subtle | 6.76:1 |
| Warning / warning subtle | 6.68:1 |
| Danger / danger subtle | 5.91:1 |
| Info / info subtle | 7.09:1 |

## 3. Responsive và zoom

Preview độc lập `apps/web/ui-foundation-preview.html` được dùng để kiểm tra, không
được mount vào production route.

| CSS viewport | Kết quả |
|---:|---|
| 320 px | Đạt — một cột, header xếp dọc, không tràn ngang |
| 375 px | Đạt — một cột, không tràn ngang |
| 768 px | Đạt — surface hai cột, feedback ba cột, không tràn ngang |
| 1024 px | Đạt — desktop layout, không tràn ngang |
| 1440 px | Đạt — content giữ max-width, không tràn ngang |

Reflow ở mức zoom 200% được kiểm chứng bằng CSS viewport tương đương 320/375 px:
không mất nội dung hoặc control, row cho phép wrap, grid trở về một cột và không
có fixed-width container. Đây là cách kiểm tra layout reflow; người dùng vẫn có
thể zoom trực tiếp trên preview để smoke-test rendering của trình duyệt cụ thể.

## 4. Compatibility và phạm vi

- React Bootstrap control và HappyShop primitives render cạnh nhau trong
  `foundationCompatibility.test.tsx`.
- Thứ tự stylesheet giữ nguyên: Bootstrap, legacy `index.css`, rồi HappyShop
  foundation.
- Không thay đổi API request, route, Redux contract, auth, database hoặc business
  behavior trong phạm vi foundation.
- Working tree có thay đổi auth/local-dev/database từ các task trước; chúng không
  bị stage, revert hoặc trộn vào implementation UI foundation.

## 5. Đối chiếu success criteria

1. Semantic token contract đầy đủ: đạt.
2. Sáu primitive có contract test và keyboard semantics: đạt.
3. Bootstrap compatibility có test/harness: đạt.
4. Full tests, typecheck và production build: đạt.
5. Năm viewport, zoom/reflow 200% và reduced motion: đạt.
6. Hướng dẫn sử dụng tại `docs/ui/design-system.md`: đạt.
7. Không thay đổi API/Redux/auth/database/business behavior: đạt.

