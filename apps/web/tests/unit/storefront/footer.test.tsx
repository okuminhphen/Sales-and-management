import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import Footer from "../../../src/components/Footer/Footer";

describe("Storefront footer", () => {
  it("uses client-side links for the primary customer destinations", () => {
    render(
      <MemoryRouter>
        <footer>
          <Footer />
        </footer>
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Trang chủ" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Sản phẩm" })).toHaveAttribute("href", "/products");
    expect(screen.getByRole("link", { name: "Câu chuyện" })).toHaveAttribute("href", "/about");
    expect(screen.getByRole("link", { name: "Liên hệ" })).toHaveAttribute("href", "/contact");
    expect(screen.getByText(/HappyShop/)).toBeVisible();
    expect(screen.getByText(new RegExp(String(new Date().getFullYear())))).toBeVisible();
  });
});
