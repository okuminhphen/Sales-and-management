import { describe, expect, it } from "vitest";

import { toEmployeeCreateInput, toEmployeeUpdateInput } from "../../../src/pages/BranchDetail/BranchDetail";

describe("branch employee payloads", () => {
  const form = { code: " nv_01 ", email: " ", fullName: " Nguyễn An ", phone: "", position: " Bán hàng " };

  it("keeps immutable fields out of updates and normalizes nullable contacts", () => {
    expect(toEmployeeUpdateInput(form)).toEqual({ email: null, fullName: "Nguyễn An", phone: null, position: "Bán hàng" });
  });

  it("adds the exact branch scope and normalized code only when creating", () => {
    expect(toEmployeeCreateInput(form, "9007199254740993")).toEqual(expect.objectContaining({ accountId: null, branchId: "9007199254740993", code: "NV_01" }));
  });
});
