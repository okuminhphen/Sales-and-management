import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import Bot from "../../../src/components/ChatBot/Bot";
import MainLayout from "../../../src/layouts/MainLayout";

const shop = { name: "Tiệm Mây", isHappyshop: false, preview: false, samples: false };
vi.mock("../../../src/providers/ShopProvider", () => ({ useShop: () => shop }));
const state = { cart: { totalQuantity: 0 }, user: { currentUser: null } };
vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => vi.fn(),
  useAppSelector: (select: (value: typeof state) => unknown) => select(state),
}));

it.each([
  [false, false, "Đặt hàng trực tuyến · Nhận tại cửa hàng"],
  [true, false, "Xem thử · Khách chưa thấy trang này và chưa thể đặt hàng"],
  [true, true, "Xem thử · Hàng minh họa, không phải hàng của bạn"],
] as const)("giữ đúng shop và thông báo khi preview=%s samples=%s", (preview, samples, message) => {
  Object.assign(shop, { preview, samples });
  const { container } = render(<MemoryRouter><MainLayout>Trang</MainLayout></MemoryRouter>);
  expect(screen.getByRole("banner")).toHaveTextContent(message);
  expect(screen.getByRole("navigation", { name: "Điều hướng chính" })).toHaveTextContent(shop.name);
  expect(screen.getByRole("contentinfo")).toHaveTextContent(shop.name);
  expect(container.innerHTML).not.toMatch(/happyshop|câu chuyện|liên hệ|facebook|youtube|mailto:|thời trang/i);
  if (preview) expect(screen.queryByRole("link", { name: /Giỏ hàng/ })).toBeNull();
});

it("trợ lý gọi đúng tên cửa hàng", () => {
  const { container } = render(<Bot isOpen onOpen={vi.fn()} onToggle={vi.fn()} />);
  expect(container).toHaveTextContent(shop.name);
  expect(container).not.toHaveTextContent(/happyshop/i);
});
