import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TransferLifecycleActions from "../../../src/components/admin/TransferLifecycleActions";

describe("transfer receiving controls", () => {
  const receipt = { id: "1", status: "in_transit" as const, toBranchId: "2", items: [{ id: "3", quantity: 4 }] };
  it("offers real receiving actions only for the receiving branch", () => {
    const view = render(<TransferLifecycleActions receipt={receipt} accountId="9" branchId="2" globalActor={false} onChanged={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Xác nhận nhận đủ hàng" })).toBeInTheDocument();
    view.rerender(<TransferLifecycleActions receipt={receipt} accountId="9" branchId="4" globalActor={false} onChanged={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Xác nhận nhận đủ hàng" })).not.toBeInTheDocument();
  });
  it("requires a different actor to approve a recorded discrepancy", () => {
    const recorded = { ...receipt, histories: [{ action: "RECEIPT_RECORDED", performedBy: "9" }] };
    const view = render(<TransferLifecycleActions receipt={recorded} accountId="9" branchId={null} globalActor onChanged={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Duyệt chênh lệch" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Xác nhận nhận đủ hàng" })).not.toBeInTheDocument();
    view.rerender(<TransferLifecycleActions receipt={recorded} accountId="10" branchId={null} globalActor onChanged={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Duyệt chênh lệch" })).toBeInTheDocument();
  });
});
