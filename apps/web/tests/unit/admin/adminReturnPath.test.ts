import { describe, expect, it } from "vitest";
import { adminReturnPath } from "../../../src/utils/adminReturnPath";

const from = (pathname: unknown, search: unknown = "") => adminReturnPath({ from: { pathname, search } });

describe("the screen after a back-office sign-in", () => {
  it.each([
    ["/admin", ""],
    ["/admin", "?tab=orders"],
    ["/admin", "?tab=stock-request-admin"],
    ["/admin/stock-request", ""],
    ["/admin", "?tab=products&product=42"],
    ["/admin", "?tab=orders&need=refund"],
    ["/admin", "?tab=orders&need=exception"],
    ["/admin", "?tab=orders&need=payment"],
    ["/admin", "?tab=orders&need=overdue"],
    ["/admin", "?tab=orders&need=confirm"],
    ["/admin", "?tab=orders&need=prepare"],
    ["/admin", "?tab=orders&need=all"],
    ["/admin", "?tab=orders&order=42"],
    ["/admin", "?tab=messages&conversation=42"],
  ])("keeps %s%s", (pathname, search) => { expect(from(pathname, search)).toBe(pathname + search); });

  it.each([
    ["/admin/login", ""], ["/", ""], ["/studio", ""], ["//other.example/admin", ""], ["/admin/../studio", ""], ["/admin\\x", ""], ["https://other.example/admin", ""],
    ["/admin", "?next=//other.example"], ["/admin", "?tab=orders&next=x"], ["/admin", "?tab=<b>"], ["/admin", 7], [undefined, ""],
    ["/admin", "?tab=products&product=0"], ["/admin", "?tab=products&product=abc"], ["/admin", "?tab=products&product=42&extra=1"],
    ["/admin", "?tab=orders&product=42"], ["/admin", "?tab=products&need=refund"], ["/admin", "?tab=orders&need=unknown"],
    ["/admin", "?tab=orders&order=0"], ["/admin", "?tab=orders&order=abc"],
    ["/admin", "?tab=messages&conversation=0"], ["/admin", "?tab=messages&conversation=abc"],
    ["/admin", "?tab=orders&tab=products"],
  ])("does not follow %s%s", (pathname, search) => { expect(from(pathname, search)).toBe("/admin"); });

  it.each([null, undefined, "x", {}, { from: "/admin?tab=orders" }, { from: null }])("goes to the first screen without a usable place: %j", (state) => {
    expect(adminReturnPath(state)).toBe("/admin");
  });
});
