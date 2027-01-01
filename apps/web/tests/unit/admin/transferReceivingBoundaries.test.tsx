import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TransferLifecycleActions from "../../../src/components/admin/TransferLifecycleActions";

const boundary = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock("../../../src/middlewares/axiosConfig", () => ({ default: boundary, adminApi: boundary, customerApi: boundary }));

const renderReceipt = () => {
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(<TransferLifecycleActions receipt={{ id: "7", status: "in_transit", fromBranchId: "1", toBranchId: "2", items: [{ id: "3", quantity: 10 }] }}
    accountId="9" branchId="2" globalActor={false} onChanged={onChanged} />);
  return onChanged;
};
const fillReceipt = (received: string, lost: string, damaged: string) => {
  fireEvent.change(screen.getByRole("spinbutton", { name: "Nhận tốt" }), { target: { value: received } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Thiếu" }), { target: { value: lost } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Hỏng / không bán được" }), { target: { value: damaged } });
  if (screen.queryByRole("textbox", { name: "Lý do chênh lệch" })) {
    fireEvent.change(screen.getByRole("textbox", { name: "Lý do chênh lệch" }), { target: { value: "Kiểm đếm lúc giao nhận" } });
  }
};
const confirmReceipt = () => {
  fireEvent.click(screen.getByRole("button", { name: "Lập biên bản chênh lệch" }));
  fireEvent.click(screen.getByRole("button", { name: "Xác nhận" }));
};

describe("transfer receiving UI with real receiving service validation", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it.each([
    { kind: "negative", received: "10", lost: "-1", damaged: "1" },
    { kind: "fractional", received: "9.5", lost: "0.5", damaged: "0" },
    { kind: "total mismatch", received: "8", lost: "1", damaged: "0" },
  ])("TRF02 blocks $kind quantities before HTTP and keeps the entered counts", async ({ received, lost, damaged }) => {
    const onChanged = renderReceipt();
    fillReceipt(received, lost, damaged);
    confirmReceipt();
    expect(await screen.findByRole("alert")).toHaveTextContent(/.+/);
    expect(boundary.post).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByRole("spinbutton", { name: "Nhận tốt" })).toHaveValue(Number(received));
    expect(screen.getByRole("spinbutton", { name: "Thiếu" })).toHaveValue(Number(lost));
    expect(screen.getByRole("spinbutton", { name: "Hỏng / không bán được" })).toHaveValue(Number(damaged));
    expect(screen.getByRole("textbox", { name: "Lý do chênh lệch" })).toHaveValue("Kiểm đếm lúc giao nhận");
  });

  it("TRF02 keeps the 8 received + 1 lost + 1 damaged draft and reason after a server state conflict", async () => {
    const onChanged = renderReceipt();
    boundary.post.mockRejectedValue(Object.assign(new Error("Conflict"), { isAxiosError: true,
      response: { status: 409, data: { EC: 1, EM: "Phiếu đã được xử lý ở phiên khác. Tải lại để kiểm tra." } },
    }));
    fillReceipt("8", "1", "1");
    confirmReceipt();
    expect(await screen.findByRole("alert")).toHaveTextContent("Phiếu đã được xử lý ở phiên khác");
    expect(boundary.post).toHaveBeenCalledWith("/transfer-receipts/7/record-discrepancy", {
      items: [{ itemId: "3", receivedQuantity: 8, lostQuantity: 1, nonSellableQuantity: 1 }], note: "Kiểm đếm lúc giao nhận",
    });
    expect(screen.getByRole("spinbutton", { name: "Nhận tốt" })).toHaveValue(8);
    expect(screen.getByRole("spinbutton", { name: "Thiếu" })).toHaveValue(1);
    expect(screen.getByRole("spinbutton", { name: "Hỏng / không bán được" })).toHaveValue(1);
    expect(screen.getByRole("textbox", { name: "Lý do chênh lệch" })).toHaveValue("Kiểm đếm lúc giao nhận");
    await waitFor(() => expect(screen.getByRole("button", { name: "Xác nhận" })).toBeEnabled());
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("shows a Vietnamese validation error instead of an English TypeError when discrepancy note is blank (FE-29)", async () => {
    renderReceipt();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Nhận tốt" }), { target: { value: "9" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Thiếu" }), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Lập biên bản chênh lệch" }));
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Nhập lý do từ 1 đến 500 ký tự.");
    expect(alert.textContent).not.toMatch(/A note of 1|TypeError/);
    expect(boundary.post).not.toHaveBeenCalled();
  });

  it("sends only one dispatch request when Xác nhận is clicked twice synchronously (FE-28)", async () => {
    let finish!: (value: unknown) => void;
    boundary.post.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const onChanged = vi.fn().mockResolvedValue(undefined);
    render(<TransferLifecycleActions receipt={{ id: "8", status: "approved", fromBranchId: "1", toBranchId: "2", items: [{ id: "3", quantity: 10 }] }}
      accountId="9" branchId="1" globalActor={false} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: /Xuất kho/ }));
    const confirmButton = screen.getByRole("button", { name: "Xác nhận" });
    act(() => {
      fireEvent.click(confirmButton);
      fireEvent.click(confirmButton);
    });
    expect(boundary.post).toHaveBeenCalledTimes(1);
    await act(async () => finish({ data: { EC: 0, DT: {} } }));
  });
});
