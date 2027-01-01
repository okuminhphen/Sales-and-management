import { describe, expect, it } from "vitest";

import { getAdminNavigation, isAdminRole, isAdminTabAllowed, isShopWideRole } from "../../../src/components/AdminShell/adminNavigation";

describe("admin navigation", () => {
  it("keeps global-only operations out of the branch manager menu", () => {
    const tabs = getAdminNavigation("BRANCH_MANAGER").map((item) => item.id);
    expect(tabs).toContain("inventory");
    expect(tabs).toContain("stock-request");
    expect(tabs).not.toContain("branch-manager");
    expect(tabs).not.toContain("products");
    expect(tabs).not.toContain("roles");
  });

  it("shows global operations to the super admin", () => {
    const tabs = getAdminNavigation("SUPER_ADMIN").map((item) => item.id);
    expect(tabs).toContain("products");
    expect(tabs).toContain("branch-manager");
    expect(tabs).toContain("roles");
    expect(tabs).not.toContain("stock-request");
  });

  it("gives a shop owner every shop operation but no platform dictionary", () => {
    const owner = getAdminNavigation("STORE_OWNER").map((item) => item.id);
    const admin = getAdminNavigation("SUPER_ADMIN").map((item) => item.id);
    expect(owner).toEqual(admin.filter((id) => id !== "roles"));
    expect(isAdminTabAllowed("branch-detail", "STORE_OWNER")).toBe(true);
    expect(isAdminTabAllowed("roles", "STORE_OWNER")).toBe(false);
    // Where the money goes is the business of the owner, not of a branch.
    expect(isAdminTabAllowed("payments", "STORE_OWNER")).toBe(true);
    expect(isAdminTabAllowed("payments", "BRANCH_MANAGER")).toBe(false);
  });

  it.each([
    ["SALES_STAFF", ["orders", "inventory"], false],
    ["INVENTORY_STAFF", ["inventory", "stock-request", "transfer-receipt"], true],
    ["BRANCH_MANAGER", ["dashboard", "orders", "reports", "inventory", "stock-request", "transfer-receipt"], true],
  ] as const)("shows %s only what the role can open", (role, tabs, requestsStock) => {
    expect(getAdminNavigation(role).map((item) => item.id)).toEqual(tabs);
    expect(isAdminTabAllowed("stock-request-create", role)).toBe(requestsStock);
    expect(isAdminTabAllowed("branch-detail", role)).toBe(false);
    expect(isAdminRole(role)).toBe(true);
    expect(isShopWideRole(role)).toBe(false);
  });

  it("shows Mã giảm giá only to shop-wide roles", () => {
    for (const role of ["SUPER_ADMIN", "STORE_OWNER"] as const) {
      const item = getAdminNavigation(role).find((entry) => entry.id === "vouchers");
      expect(item?.label).toBe("Mã giảm giá");
      expect(isAdminTabAllowed("vouchers", role)).toBe(true);
    }
    for (const role of ["BRANCH_MANAGER", "SALES_STAFF", "INVENTORY_STAFF"] as const) {
      expect(getAdminNavigation(role).some((entry) => entry.id === "vouchers")).toBe(false);
      expect(isAdminTabAllowed("vouchers", role)).toBe(false);
    }
  });

  it("exposes Tin nhắn only to shop-wide roles", () => {
    for (const role of ["SUPER_ADMIN", "STORE_OWNER"] as const) {
      const item = getAdminNavigation(role).find((entry) => entry.id === "messages");
      expect(item?.label).toBe("Tin nhắn");
      expect(isAdminTabAllowed("messages", role)).toBe(true);
    }
    for (const role of ["BRANCH_MANAGER", "SALES_STAFF", "INVENTORY_STAFF"] as const) {
      expect(getAdminNavigation(role).some((entry) => entry.id === "messages")).toBe(false);
      expect(isAdminTabAllowed("messages", role)).toBe(false);
    }
  });
});
