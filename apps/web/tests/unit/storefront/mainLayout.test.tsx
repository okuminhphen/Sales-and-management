import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import MainLayout from "../../../src/layouts/MainLayout";

vi.mock("../../../src/components/Navigation/Nav", () => ({
  default: () => <nav aria-label="Điều hướng chính" />,
}));

vi.mock("../../../src/components/Footer/Footer", () => ({
  default: () => <div>Nội dung chân trang</div>,
}));

describe("MainLayout", () => {
  it("provides skip navigation and semantic page landmarks", () => {
    render(
      <MainLayout>
        <h1>Bộ sưu tập mới</h1>
      </MainLayout>,
    );

    expect(screen.getByRole("link", { name: "Bỏ qua đến nội dung chính" }))
      .toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("banner")).toContainElement(
      screen.getByRole("navigation", { name: "Điều hướng chính" }),
    );
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Nội dung chân trang",
    );
  });
});
