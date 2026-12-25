import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const open = async (address: string, studio: string) => {
  window.history.replaceState({}, "", address);
  vi.stubEnv("VITE_STORE_STUDIO_ENABLED", studio);
  vi.resetModules();
  const { ShopProvider } = await import("../../../src/providers/ShopProvider");
  render(<ShopProvider><p>Trang của shop</p></ShopProvider>);
};
beforeEach(() => vi.resetModules());
afterEach(() => { cleanup(); vi.unstubAllEnvs(); window.history.replaceState({}, "", "/"); });

it.each([
  ["/stores/abc/admin", "true", "/studio"], ["/stores/0/admin", "true", "/studio"], ["/stores/abc/admin", "false", null],
  // A customer has no list of shops.
  ["/s/May", "true", null],
])("opens no other shop for %s when the Studio is %s", async (address, studio, link) => {
  await open(address, studio);
  expect(screen.getByRole("alert", { name: "Không tìm thấy cửa hàng" })).toBeVisible();
  expect(screen.queryByText("Trang của shop")).toBeNull();
  expect(screen.queryByRole("link", { name: "Về danh sách cửa hàng" })?.getAttribute("href") ?? null).toBe(link);
  expect(window.location.pathname).toBe(address);
});
