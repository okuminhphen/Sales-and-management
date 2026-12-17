import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "../../../src/components/ui";

describe("Button", () => {
  it("uses safe native defaults and the requested visual contract", () => {
    render(
      <Button size="lg" variant="secondary">
        Xem bộ sưu tập
      </Button>,
    );

    const button = screen.getByRole("button", { name: "Xem bộ sưu tập" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass(
      "hs-button",
      "hs-button--secondary",
      "hs-button--lg",
    );
  });

  it("keeps its accessible name and blocks activation while loading", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Lưu thay đổi
      </Button>,
    );

    const button = screen.getByRole("button", { name: "Lưu thay đổi" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button.querySelector("[aria-hidden='true']")).toBeInTheDocument();

    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("preserves consumer classes without losing foundation classes", () => {
    render(<Button className="checkout-action">Thanh toán</Button>);

    expect(screen.getByRole("button", { name: "Thanh toán" })).toHaveClass(
      "hs-button",
      "checkout-action",
    );
  });
});
