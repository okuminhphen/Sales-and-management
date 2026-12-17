import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ManageBanners from "../../../src/components/ManageBanners/ManageBanners";
import { deleteBanner, getAllBannersService } from "../../../src/services/bannerService";

vi.mock("../../../src/services/bannerService", () => ({
  getAllBannersService: vi.fn(), deleteBanner: vi.fn(), updateBannerService: vi.fn(), createBannerService: vi.fn(),
}));
const banners = [
  { id: "71", name: "Banner Alpha", status: "active", url: "/products", image: null },
  { id: "72", name: "Banner Beta", status: "active", url: "/contact", image: null },
];
const missing = () => new AxiosError("Missing", "ERR_BAD_REQUEST", undefined, undefined, {
  status: 404, data: { EC: -1, EM: "Banner Alpha đã bị xóa", DT: null }, headers: {}, statusText: "Not Found", config: {} as never,
});

describe("BNR03 stale banner actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAllBannersService).mockResolvedValue({ data: { EC: 0, DT: banners } } as never);
  });

  it("refreshes the directory after a stale delete returns HTTP404 instead of offering the deleted banner again", async () => {
    vi.mocked(getAllBannersService).mockResolvedValueOnce({ data: { EC: 0, DT: banners } } as never)
      .mockResolvedValue({ data: { EC: 0, DT: [banners[1]] } } as never);
    vi.mocked(deleteBanner).mockRejectedValue(missing());
    render(<ManageBanners />);
    fireEvent.click(await screen.findByRole("button", { name: "Xóa Banner Alpha" }));
    fireEvent.click(screen.getByRole("button", { name: "Xóa banner" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Banner Alpha đã bị xóa");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Xóa Banner Alpha" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Sửa Banner Beta" })).toBeVisible();
  });

  it("does not close the next confirmation when a cancelled delete fails late", async () => {
    let fail!: (error: unknown) => void;
    vi.mocked(deleteBanner).mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
    render(<ManageBanners />);
    fireEvent.click(await screen.findByRole("button", { name: "Xóa Banner Alpha" }));
    fireEvent.click(screen.getByRole("button", { name: "Xóa banner" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Hủy" }));
    fireEvent.click(screen.getByRole("button", { name: "Xóa Banner Beta" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Xóa banner Banner Beta");
    await act(async () => { fail(missing()); });
    expect(screen.getByRole("dialog", { name: "Xác nhận xóa banner" })).toHaveTextContent("Xóa banner Banner Beta");
  });
});
