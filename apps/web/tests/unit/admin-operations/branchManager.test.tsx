import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDispatch = vi.fn();
const mockUpdateBranch = vi.fn((payload) => ({ payload, type: "branch/update" }));

vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: unknown) => unknown) => selector({
    branch: {
      branches: [{ id: "2", code: "HCM", name: "Quận 1", address: "1 Lê Lợi", phone: null, email: null, type: "branch", managerEmployeeId: null }],
      error: null,
      loading: false,
    },
  }),
}));

vi.mock("../../../src/store/slices/branchSlice", () => ({
  createBranchThunk: vi.fn((payload) => ({ payload, type: "branch/create" })),
  fetchBranches: vi.fn(() => ({ type: "branch/fetch" })),
  updateBranchThunk: (payload: unknown) => mockUpdateBranch(payload),
}));

import BranchManager, { toBranchUpdateInput } from "../../../src/pages/BranchManagerPage/BranchManager";

describe("BranchManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDispatch.mockImplementation((action: { type: string }) => action.type === "branch/update"
      ? { unwrap: () => Promise.reject("Địa chỉ chi nhánh không hợp lệ") }
      : { unwrap: () => Promise.resolve() });
  });

  it("builds the V2 update payload without the immutable code and normalizes blanks", () => {
    expect(toBranchUpdateInput({ address: "  1 Lê Lợi ", code: "HCM", email: " ", name: " Quận 1 ", phone: "", type: "branch" })).toEqual({
      address: "1 Lê Lợi",
      email: null,
      name: "Quận 1",
      phone: null,
      type: "branch",
    });
  });

  it("keeps the edit form open and shows the server 400 reason", async () => {
    render(<BranchManager setActiveTab={vi.fn()} setSelectedBranchId={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Sửa Quận 1" }));
    expect(screen.getByRole("textbox", { name: "Số điện thoại" })).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));

    await waitFor(() => expect(screen.getByText("Địa chỉ chi nhánh không hợp lệ")).toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Sửa thông tin chi nhánh" })).toBeInTheDocument();
    expect(mockUpdateBranch).toHaveBeenCalledWith({
      branchId: "2",
      branchData: { address: "1 Lê Lợi", email: null, name: "Quận 1", phone: null, type: "branch" },
    });
  });
});
