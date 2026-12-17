import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { IconButton, Tooltip } from "../../../src/components/ui";

describe("Tooltip", () => {
  it("opens from keyboard focus and exposes accessible content", () => {
    render(
      <Tooltip content="Xem thông tin chi tiết" delayDuration={0}>
        <IconButton label="Thông tin">
          <svg />
        </IconButton>
      </Tooltip>,
    );

    const trigger = screen.getByRole("button", { name: "Thông tin" });
    fireEvent.focus(trigger);

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("Xem thông tin chi tiết");
    expect(tooltip).toHaveClass("hs-tooltip");
    fireEvent.animationEnd(tooltip);
    fireEvent.blur(trigger);
  });

  it("closes on Escape without changing the trigger semantics", () => {
    const onOpenChange = vi.fn();
    render(
      <Tooltip
        content="Xóa khỏi giỏ"
        delayDuration={0}
        onOpenChange={onOpenChange}
      >
        <button type="button">Xóa</button>
      </Tooltip>,
    );

    const trigger = screen.getByRole("button", { name: "Xóa" });
    fireEvent.focus(trigger);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toBeVisible();
    fireEvent.animationEnd(tooltip);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(trigger).toHaveAttribute("type", "button");
  }, 25000);
});
