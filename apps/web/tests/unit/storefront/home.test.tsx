import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { HomeView } from "../../../src/components/Home/Home";

const products = [
  { id: "1", images: ["/shirt.jpg"], name: "Sơ mi linen", price: "1299000.0000" },
  { id: "2", images: ["/dress.jpg"], name: "Váy midi", price: "790000.0000" },
];

const renderHome = (props?: Partial<React.ComponentProps<typeof HomeView>>) =>
  render(
    <MemoryRouter>
      <HomeView
        error={null}
        hero={{ imageUrl: "/hero.jpg", name: "Bộ sưu tập Thu Đông", url: "/products" }}
        products={products}
        status="succeeded"
        {...props}
      />
    </MemoryRouter>,
  );

describe("HomeView", () => {
  it("renders the editorial hero and featured product links", () => {
    renderHome();

    expect(screen.getByRole("heading", { level: 1, name: /Phong cách cho từng ngày/i })).toBeVisible();
    expect(screen.getByRole("img", { name: "Bộ sưu tập Thu Đông" })).toHaveAttribute("src", "/hero.jpg");
    expect(screen.getByRole("link", { name: "Xem Sơ mi linen" })).toHaveAttribute("href", "/product/1");
    expect(screen.getByRole("link", { name: "Xem toàn bộ sản phẩm" })).toHaveAttribute("href", "/products");
  });

  it("shows explicit loading and error feedback", () => {
    const { rerender } = renderHome({ status: "loading" });
    expect(screen.getByRole("status", { name: "Đang chuẩn bị cửa hàng" })).toBeVisible();

    rerender(
      <MemoryRouter>
        <HomeView error="Không thể kết nối" hero={null} products={[]} status="failed" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert", { name: "Không thể tải sản phẩm" })).toHaveTextContent("Không thể kết nối");
  });

  it("offers a working contact link instead of collecting newsletter emails without a service", () => {
    renderHome();

    expect(screen.queryByRole("textbox", { name: "Email nhận bản tin" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Liên hệ HappyShop" })).toHaveAttribute("href", "/contact");
  });
});
