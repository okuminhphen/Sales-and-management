import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, expect, it, vi } from "vitest";
import { StockRequestRecoveryPanel } from "../../../src/pages/StockRequestPage/StockRequestPage";
import reducer from "../../../src/store/slices/stockRequestSlice";
import { getMyStockRequests } from "../../../src/services/stockRequestService";
import { hasUncertainStockRequest, retainStockRequestAttempt } from "../../../src/services/stockRequestRecovery";

vi.mock("../../../src/services/stockRequestService", async original => ({
  ...await original<typeof import("../../../src/services/stockRequestService")>(), getMyStockRequests: vi.fn(),
}));
beforeEach(() => { sessionStorage.clear(); vi.resetAllMocks(); retainStockRequestAttempt("1"); });
const mount = () => render(<Provider store={configureStore({ reducer: { stockRequest: reducer } })}><StockRequestRecoveryPanel branchId="1" /></Provider>);
it("REQ01 keeps creation locked when reconciliation cannot reload server data", async () => {
  vi.mocked(getMyStockRequests).mockRejectedValue(new Error("offline"));
  mount(); fireEvent.click(screen.getByRole("button", { name: "Tải lại để đối chiếu" }));
  await screen.findByText("Không thể tải danh sách để đối chiếu. Hãy thử lại.");
  expect(screen.queryByRole("button", { name: "Mở khóa tạo mới" })).not.toBeInTheDocument();
  expect(hasUncertainStockRequest("1")).toBe(true);
});
it("REQ01 requires both a fresh successful read and explicit reconciliation before unlocking", async () => {
  vi.mocked(getMyStockRequests).mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
  mount();
  expect(screen.queryByRole("button", { name: "Mở khóa tạo mới" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Tải lại để đối chiếu" }));
  fireEvent.click(await screen.findByRole("button", { name: "Mở khóa tạo mới" }));
  expect(hasUncertainStockRequest("1")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Đã đối chiếu, mở khóa" }));
  expect(hasUncertainStockRequest("1")).toBe(false);
});
