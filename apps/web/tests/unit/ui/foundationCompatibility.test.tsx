import { render, screen } from "@testing-library/react";
import { Button as BootstrapButton } from "react-bootstrap";
import { describe, expect, it } from "vitest";

import { Button, StatusBadge, Surface } from "../../../src/components/ui";

describe("UI foundation compatibility", () => {
  it("renders legacy React Bootstrap and HappyShop primitives together", () => {
    render(
      <Surface aria-label="Khu vực tương thích">
        <BootstrapButton variant="outline-secondary">
          Thao tác cũ
        </BootstrapButton>
        <Button variant="primary">Thao tác mới</Button>
        <StatusBadge status="success">Đang hoạt động</StatusBadge>
      </Surface>,
    );

    expect(
      screen.getByRole("button", { name: "Thao tác cũ" }),
    ).toHaveClass("btn", "btn-outline-secondary");
    expect(
      screen.getByRole("button", { name: "Thao tác mới" }),
    ).toHaveClass("hs-button", "hs-button--primary");
    expect(screen.getByText("Đang hoạt động")).toBeVisible();
  });
});
