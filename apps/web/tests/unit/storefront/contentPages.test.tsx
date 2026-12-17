import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import AboutPage from "../../../src/pages/AboutPage/AboutPage";
import ContactPage from "../../../src/pages/ContactPage/ContactPage";
import NotFoundPage from "../../../src/pages/NotFoundPage/NotFoundPage";

const renderPage = (page: React.ReactNode) =>
  render(<MemoryRouter>{page}</MemoryRouter>);

describe("Storefront content pages", () => {
  it("presents the HappyShop story with a product call to action", () => {
    renderPage(<AboutPage />);

    expect(screen.getByRole("heading", { level: 1, name: /Mặc đẹp theo cách của bạn/i })).toBeVisible();
    expect(screen.getByRole("link", { name: "Khám phá bộ sưu tập" })).toHaveAttribute("href", "/products");
  });

  it("shows direct support channels without a fake submit form", () => {
    renderPage(<ContactPage />);

    expect(screen.getByRole("heading", { level: 1, name: /Chúng tôi ở đây để hỗ trợ/i })).toBeVisible();
    expect(screen.getByRole("link", { name: /support@happyshop.vn/i })).toHaveAttribute(
      "href",
      "mailto:support@happyshop.vn",
    );
    expect(screen.queryByRole("button", { name: /gửi/i })).not.toBeInTheDocument();
  });

  it("offers a clear recovery path from an unknown route", () => {
    renderPage(<NotFoundPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Không tìm thấy trang" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Về trang chủ" })).toHaveAttribute("href", "/");
  });
});
