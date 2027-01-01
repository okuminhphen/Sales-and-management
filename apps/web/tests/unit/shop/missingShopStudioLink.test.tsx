import { cleanup, render, screen } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

const failWith = (status: number, code: string): AxiosAdapter => async (config) => {
  throw new AxiosError(code, "ERR_BAD_REQUEST", config, undefined, {
    config,
    data: { error: { code } },
    headers: {},
    status,
    statusText: "",
  });
};

describe("Studio return link on missing or failed shop screens (FE-05)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    window.history.replaceState({}, "", "/");
  });

  it.each([
    [404, "STORE_NOT_FOUND", "Không tìm thấy cửa hàng"],
    [403, "FORBIDDEN", "Không tìm thấy cửa hàng"],
    [503, "STORE_UNAVAILABLE", "Chưa mở được cửa hàng"],
  ])("links back to /studio when managed store responds %i", async (status, code, title) => {
    window.history.replaceState({}, "", "/stores/7/admin");
    vi.stubEnv("VITE_STORE_STUDIO_ENABLED", "true");
    vi.resetModules();

    const { adminApi } = await import("../../../src/middlewares/axiosConfig");
    const { ManagedShopProvider } = await import("../../../src/providers/ShopProvider");
    adminApi.defaults.adapter = failWith(status, code);

    render(<ManagedShopProvider><p>Quản trị</p></ManagedShopProvider>);

    expect(await screen.findByRole("alert", { name: title })).toBeVisible();
    expect(screen.getByRole("link", { name: "Về danh sách cửa hàng" })).toHaveAttribute("href", "/studio");
  });

  it("links back to /studio when preview revision returns 404", async () => {
    window.history.replaceState({}, "", "/stores/42/preview?revision=999");
    vi.stubEnv("VITE_STORE_STUDIO_ENABLED", "true");
    vi.resetModules();

    const { default: sharedApi, customerApi } = await import("../../../src/middlewares/axiosConfig");
    const { ShopProvider } = await import("../../../src/providers/ShopProvider");
    const adapter = failWith(404, "STORE_NOT_FOUND");
    customerApi.defaults.adapter = adapter;
    sharedApi.defaults.adapter = adapter;

    render(<ShopProvider><p>Xem thử</p></ShopProvider>);

    expect(await screen.findByRole("alert", { name: "Không tìm thấy cửa hàng" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Về danh sách cửa hàng" })).toHaveAttribute("href", "/studio");
  });
});
