import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StatusBadge } from "../../../src/components/ui";

describe("StatusBadge", () => {
  it("renders a visible text label in addition to semantic color", () => {
    render(<StatusBadge status="success">Đã hoàn tất</StatusBadge>);

    const badge = screen.getByText("Đã hoàn tất").closest(".hs-status-badge");
    expect(badge).not.toBeNull();
    expect(badge).toHaveClass("hs-status-badge", "hs-status-badge--success");
  });

  it("treats an optional icon as decorative", () => {
    render(
      <StatusBadge icon={<svg data-testid="status-icon" />} status="warning">
        Cần xử lý
      </StatusBadge>,
    );

    expect(screen.getByText("Cần xử lý")).toBeVisible();
    expect(screen.getByTestId("status-icon").parentElement).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
