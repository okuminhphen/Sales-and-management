import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import AdminLeftNavbar from "../../../src/components/AdminLeftNavbar/AdminLeftNavbar";

const renderSidebar = (overrides: Partial<ComponentProps<typeof AdminLeftNavbar>> = {}) => {
  const props: ComponentProps<typeof AdminLeftNavbar> = {
    activeTab: "dashboard",
    isMobileOpen: true,
    isSidebarCollapsed: false,
    onCloseMobile: vi.fn(),
    onSelect: vi.fn(),
    role: "BRANCH_MANAGER",
    selectedBranchId: null,
    ...overrides,
  };

  render(<AdminLeftNavbar {...props} />);
  return props;
};

describe("AdminLeftNavbar", () => {
  it("exposes the active destination and closes the mobile drawer with Escape", () => {
    const props = renderSidebar();

    expect(screen.getByRole("button", { name: "Tổng quan" })).toHaveAttribute("aria-current", "page");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onCloseMobile).toHaveBeenCalledTimes(1);
  });

  it("selects a branch operation and closes the mobile drawer", () => {
    const props = renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Tồn kho" }));
    expect(props.onSelect).toHaveBeenCalledWith("inventory");
    expect(props.onCloseMobile).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Chi nhánh" })).not.toBeInTheDocument();
  });

  it("keeps shop name and menu labels visible in the mobile drawer even when desktop sidebar is collapsed (FE-31)", () => {
    renderSidebar({ isMobileOpen: true, isSidebarCollapsed: true });

    expect(screen.getByText("HappyShop")).toBeVisible();
    expect(screen.getByText("Tổng quan")).toBeVisible();
    expect(screen.getByText("Tồn kho")).toBeVisible();
  });

  it("hides sub-route label text and preserves accessible name when collapsed on desktop (FE-31)", () => {
    renderSidebar({
      activeTab: "stock-request-create",
      isMobileOpen: false,
      isSidebarCollapsed: true,
    });

    expect(screen.getByRole("button", { name: "Tạo yêu cầu mới" })).toBeVisible();
    expect(screen.queryByText("Tạo yêu cầu mới")).toBeNull();
  });
});
