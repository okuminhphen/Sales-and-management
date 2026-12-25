import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortfolioPage } from "../../src/pages/StoreStudio/StoreStudio";
import { DraftEditor } from "../../src/pages/StoreStudio/DraftEditor";
import { storeStudio, type MyStore, type StoreDraft } from "../../src/services/storeStudio";
import { customerReturnPath } from "../../src/utils/customerReturnPath";

const sample: StoreDraft = {
  storeId: "9007199254740993", industryCode: "general", name: "Góc Phố", slug: "goc-pho",
  status: "active", categories: ["Giày dép", "Quần áo"], draftRevisionId: "123", version: "1",
  config: { schemaVersion: 1, layout: "categories", palette: "green", headline: "Đủ món cho một ngày" },
};

const listed: MyStore = { storeId: sample.storeId, name: sample.name, slug: sample.slug, industryCode: sample.industryCode,
  status: "active", role: "STORE_OWNER" };

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Store Studio", () => {
  it("retains only a local studio destination across authentication", () => {
    expect(customerReturnPath({ from: { pathname: "/studio/9007199254740993" } })).toBe("/studio/9007199254740993");
    expect(customerReturnPath({ from: { pathname: "/studio/../admin" } })).toBe("/");
  });

  it("creates a private draft from a Vietnamese label and resumes its original retry key", async () => {
    vi.spyOn(storeStudio, "home").mockResolvedValue({ stores: [], industries: [
      { code: "general", label: "Cửa hàng tổng hợp", categories: sample.categories },
    ] });
    const submit = vi.spyOn(storeStudio, "create").mockRejectedValueOnce(new Error("timeout")).mockResolvedValue(sample);
    render(<MemoryRouter initialEntries={["/studio"]}><Routes>
      <Route path="/studio" element={<PortfolioPage />} />
      <Route path="/studio/:id" element={<p>Đang mở cửa hàng</p>} />
    </Routes></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText("Tên cửa hàng"), { target: { value: "Góc Phố" } });
    expect(screen.getByLabelText("Địa chỉ dự kiến")).toHaveValue("goc-pho");
    fireEvent.change(screen.getByLabelText("Giải pháp"), { target: { value: "general" } });
    fireEvent.click(screen.getByRole("button", { name: "Tạo bản nháp" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Tạo bản nháp" }));
    await screen.findByText("Đang mở cửa hàng");
    expect(submit.mock.calls[0][0]).toEqual({ name: "Góc Phố", slug: "goc-pho", industryCode: "general" });
    expect(submit.mock.calls[0][1]).toEqual(submit.mock.calls[1][1]);
  });

  it("opens the back office of each shop at its own address", async () => {
    vi.spyOn(storeStudio, "home").mockResolvedValue({ stores: [listed, { ...listed, storeId: "1", name: "HappyShop", slug: "happyshop" },
      { ...listed, storeId: "8", name: "Nếp", status: "suspended" }], industries: [] });
    render(<MemoryRouter initialEntries={["/studio"]}><PortfolioPage /></MemoryRouter>);
    const links = await screen.findAllByRole("link", { name: /^Quản lý bán hàng/ });
    expect(links.map((link) => [link.getAttribute("aria-label"), link.getAttribute("href")])).toEqual([
      ["Quản lý bán hàng Góc Phố", "/stores/9007199254740993/admin"], ["Quản lý bán hàng HappyShop", "/admin"],
      // Orders from before the suspension still need handling.
      ["Quản lý bán hàng Nếp", "/stores/8/admin"],
    ]);
  });

  it("tells which shops an account owns and offers the draft only there", async () => {
    vi.spyOn(storeStudio, "home").mockResolvedValue({ stores: [listed, { ...listed, storeId: "8", name: "Nếp", slug: "nep", role: "SALES_STAFF" },
      { ...listed, storeId: "9", name: "Mây", slug: "may", role: "SUPPORT_STAFF" }], industries: [] });
    render(<MemoryRouter initialEntries={["/studio"]}><PortfolioPage /></MemoryRouter>);
    const [own, job, unknown] = await screen.findAllByRole("article");
    expect(own).toHaveTextContent("Chủ shop");
    expect(within(own).getByRole("link", { name: "Mở bản nháp Góc Phố" })).toHaveAttribute("href", "/studio/9007199254740993");
    expect(job).toHaveTextContent("Nhân viên bán hàng");
    expect(within(job).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/stores/8/admin"]);
    // A role this version does not know yet.
    expect(unknown).toHaveTextContent("Nhân viên");
    expect(unknown).not.toHaveTextContent("SUPPORT_STAFF");
  });

  it("does not overwrite a newer version and preserves pending text until explicit reload", async () => {
    vi.spyOn(storeStudio, "read").mockResolvedValue(sample);
    const save = vi.spyOn(storeStudio, "save").mockRejectedValue({
      isAxiosError: true, response: { data: { error: { code: "STALE_DRAFT" } } },
    });
    render(<DraftEditor storeId={sample.storeId} />);
    fireEvent.change(await screen.findByLabelText("Tiêu đề"), { target: { value: "Bộ sưu tập mới" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu bản nháp" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("đã thay đổi");
    expect(screen.getByLabelText("Tiêu đề")).toHaveValue("Bộ sưu tập mới");
    expect(save.mock.calls[0][1].expectedVersion).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Tải bản mới nhất" }));
    expect(await screen.findByLabelText("Tiêu đề")).toHaveValue(sample.config.headline);
  });

  it("ignores a late response after switching shops", async () => {
    let complete!: (draft: StoreDraft) => void;
    const pending = new Promise<StoreDraft>((resolve) => { complete = resolve; });
    vi.spyOn(storeStudio, "read").mockReturnValueOnce(pending).mockResolvedValue({ ...sample, storeId: "42", name: "Mây" });
    const view = render(<DraftEditor storeId={sample.storeId} />);
    view.rerender(<DraftEditor storeId="42" />);
    await screen.findByRole("heading", { name: "Mây", level: 1 });
    await act(async () => complete(sample));
    expect(screen.queryByText("Góc Phố")).toBeNull();
  });
});
