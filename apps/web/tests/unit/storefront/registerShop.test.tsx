import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import Register from "../../../src/components/Register/Register";

const shop = { isHappyshop: true, name: "HappyShop" };
vi.mock("../../../src/providers/ShopProvider", () => ({ useShop: () => shop }));
vi.mock("../../../src/store/hooks", () => ({ useAppDispatch: () => vi.fn() }));
vi.mock("../../../src/components/Auth/GoogleOAuthButton", () => ({ GoogleOAuthButton: () => null }));

it.each([true, false])("đăng ký đúng cửa hàng và chỉ giới thiệu tính năng tài khoản, HappyShop=%s", (isHappyshop) => {
  shop.isHappyshop = isHappyshop;
  shop.name = isHappyshop ? "HappyShop" : "Tiệm Đồ Gỗ Ấm Áp";
  const { container } = render(<MemoryRouter><Register /></MemoryRouter>);
  expect(container).not.toHaveTextContent(/Sản phẩm chúng tôi cam kết|Chất liệu cao cấp|quần áo chất lượng cao/i);
  expect(screen.getByRole("link", { name: shop.name + " — Trang chủ" })).toHaveTextContent(shop.name);
  expect(container).toHaveTextContent(/theo dõi đơn hàng/i);
  if (!isHappyshop) {
    expect(container).not.toHaveTextContent(/happyshop/i);
    expect(container).toHaveTextContent("bạn không cần đăng ký lại");
  }
});
