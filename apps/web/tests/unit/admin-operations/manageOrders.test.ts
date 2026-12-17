import { describe, expect, it } from "vitest";

import { allowedAdminTransitions, ORDER_STATUS_VIEW } from "../../../src/components/ManageOrders/ManageOrders";

describe("admin order transitions", () => {
  it("only exposes V2 transitions supported by the order service", () => {
    expect(allowedAdminTransitions({ status: "PENDING" })).toEqual(["CONFIRMED", "CANCELLED"]);
    expect(allowedAdminTransitions({ status: "CONFIRMED" })).toEqual([]);
    expect(ORDER_STATUS_VIEW.CANCELLED).toMatchObject({ status: "danger", label: "Đã hủy" });
  });
});
