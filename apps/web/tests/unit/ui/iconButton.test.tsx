import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { IconButton } from "../../../src/components/ui";

describe("IconButton", () => {
  it("exposes the required accessible name without announcing the icon", () => {
    render(
      <IconButton label="Mở giỏ hàng">
        <svg data-testid="cart-icon" />
      </IconButton>,
    );

    const button = screen.getByRole("button", { name: "Mở giỏ hàng" });
    expect(button).toHaveAttribute("type", "button");
    expect(screen.getByTestId("cart-icon").parentElement).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("applies a bounded size contract and preserves button props", () => {
    render(
      <IconButton disabled label="Xóa sản phẩm" size="lg">
        <span>×</span>
      </IconButton>,
    );

    expect(screen.getByRole("button", { name: "Xóa sản phẩm" })).toHaveClass(
      "hs-icon-button",
      "hs-icon-button--lg",
    );
    expect(screen.getByRole("button", { name: "Xóa sản phẩm" })).toBeDisabled();
  });
});
