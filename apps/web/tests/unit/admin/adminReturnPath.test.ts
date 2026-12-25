import { describe, expect, it } from "vitest";
import { adminReturnPath } from "../../../src/utils/adminReturnPath";

const from = (pathname: unknown, search: unknown = "") => adminReturnPath({ from: { pathname, search } });

describe("the screen after a back-office sign-in", () => {
  it.each([["/admin", ""], ["/admin", "?tab=orders"], ["/admin", "?tab=stock-request-admin"], ["/admin/stock-request", ""]])(
    "keeps %s%s", (pathname, search) => { expect(from(pathname, search)).toBe(pathname + search); });

  it.each([
    ["/admin/login", ""], ["/", ""], ["/studio", ""], ["//other.example/admin", ""], ["/admin/../studio", ""], ["/admin\\x", ""], ["https://other.example/admin", ""],
    ["/admin", "?next=//other.example"], ["/admin", "?tab=orders&next=x"], ["/admin", "?tab=<b>"], ["/admin", 7], [undefined, ""],
  ])("does not follow %s%s", (pathname, search) => { expect(from(pathname, search)).toBe("/admin"); });

  it.each([null, undefined, "x", {}, { from: "/admin?tab=orders" }, { from: null }])("goes to the first screen without a usable place: %j", (state) => {
    expect(adminReturnPath(state)).toBe("/admin");
  });
});
