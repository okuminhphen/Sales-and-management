import { act, fireEvent, render, screen } from "@testing-library/react";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ManageBanners from "../../../src/components/ManageBanners/ManageBanners";
import { getAllBannersService, updateBannerService } from "../../../src/services/bannerService";

vi.mock("../../../src/services/bannerService", () => ({
  getAllBannersService: vi.fn(), updateBannerService: vi.fn(), createBannerService: vi.fn(), deleteBanner: vi.fn(),
}));

describe("banner editor recovery (BNR01/BNR03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAllBannersService).mockResolvedValue({ data: { EC: 0, DT: [{
      id: "73", name: "Banner cũ", status: "active", url: "/products", image: { url: "https://example.test/missing.jpg" },
    }] } } as never);
  });

  it("sends one banner save when a form submits twice before pending state renders", async () => {
    vi.mocked(updateBannerService).mockReturnValue(new Promise(() => {}));
    const { container } = render(<ManageBanners />);
    fireEvent.click(await screen.findByRole("button", { name: "Sửa Banner cũ" }));
    const form = container.querySelector("#banner-form")!;
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(updateBannerService).toHaveBeenCalledTimes(1);
  });

  it("keeps edited name, URL and dialog after the server returns HTTP503", async () => {
    vi.mocked(updateBannerService).mockRejectedValue(new AxiosError("Unavailable", "ERR_BAD_RESPONSE", undefined, undefined, {
      status: 503, data: { EC: -1, EM: "Banner temporarily unavailable", DT: null }, headers: {}, statusText: "Unavailable", config: {} as never,
    }));
    render(<ManageBanners />);
    fireEvent.click(await screen.findByRole("button", { name: "Sửa Banner cũ" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Tên banner/ }), { target: { value: "Banner đã chỉnh" } });
    fireEvent.change(screen.getByRole("textbox", { name: "URL đích" }), { target: { value: "/products?search=linen" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau.");
    expect(screen.getByRole("dialog", { name: "Sửa banner" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: /Tên banner/ })).toHaveValue("Banner đã chỉnh");
    expect(screen.getByRole("textbox", { name: "URL đích" })).toHaveValue("/products?search=linen");
    expect(screen.getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled();
  });

  it("replaces a failed image preview with a fallback without losing the editor draft", async () => {
    render(<ManageBanners />);
    fireEvent.click(await screen.findByRole("button", { name: "Sửa Banner cũ" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Tên banner/ }), { target: { value: "Giữ bản nháp" } });
    fireEvent.error(screen.getByRole("img", { name: "Xem trước banner" }));
    expect(screen.queryByRole("img", { name: "Xem trước banner" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Tên banner/ })).toHaveValue("Giữ bản nháp");
    expect(document.querySelector('img[src=""]')).toBeNull();
  });
});
