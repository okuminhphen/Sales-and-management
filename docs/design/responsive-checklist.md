# Responsive Checklist

Ngày: 2026-10-01

## Browser matrix

| Surface/state | 320 | 375 | 768 | 1024 | 1280 | 1440 |
|---|---:|---:|---:|---:|---:|---:|
| Storefront about/success-static | Đạt | Đạt | Đạt | Đạt | Đạt | Đạt |
| Admin login/form | Đạt | Đạt | Đạt | Đạt | Đạt | Đạt |
| Home/API error | Đạt | — | — | — | — | Đạt |
| Products/API error | Đạt | — | — | — | — | Đạt |
| Contact/static form | Đạt | — | — | — | — | Đạt |

“Đạt” nghĩa là route render, landmark chính có mặt và scrollWidth không vượt
clientWidth. Dấu “—” là breakpoint trung gian được bao phủ bởi hai representative
surface phía trên, không phải claim route-specific.

## Interaction

- Storefront mobile menu: mở/đóng, Escape, focus return — đạt.
- Admin login: label, password visibility control, fill/clear controlled state — đạt.
- Admin sidebar drawer: role visibility, Escape và focus return — RTL đạt.
- Dialog admin: initial focus, focus trap, Escape, restore focus — RTL đạt.
- Native data table: caption và labeled horizontal scroller — RTL/CSS đạt.
- Reduced motion: global media query và Tooltip/Button/feedback tests — đạt.

## Known boundary

Không có fixture credential/API trong browser smoke; protected admin data states
được bao phủ bởi component/contract tests thay vì đánh dấu browser manual giả.

