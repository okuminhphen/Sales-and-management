import { describe, expect, it } from "vitest";

import { getAdminNavigation } from "../../../src/components/AdminShell/adminNavigation";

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
});
