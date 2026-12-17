import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  AdminDialog,
  AdminFormField,
  AdminToolbar,
  DataTableShell,
} from "../../../src/components/admin/AdminOperations";

describe("admin operation composites", () => {
  it("keeps form values controlled when the API model contains null", () => {
    render(<AdminFormField label="Email" name="email" onChange={vi.fn()} type="email" value={null} />);
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveValue("");
  });

  it("exposes search results and an accessible table region", () => {
    render(<><AdminToolbar onSearchChange={vi.fn()} resultCount={1} searchValue="HN" /><DataTableShell caption="Danh sách chi nhánh"><tbody><tr><td>Hà Nội</td></tr></tbody></DataTableShell></>);
    expect(screen.getByText("1 kết quả")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Danh sách chi nhánh" })).toBeInTheDocument();
  });

  it("closes an open dialog with Escape", () => {
    const onClose = vi.fn();
    render(<AdminDialog onClose={onClose} open title="Sửa chi nhánh"><p>Nội dung</p></AdminDialog>);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps keyboard focus inside an open dialog", () => {
    render(<AdminDialog footer={<button type="button">Lưu</button>} onClose={vi.fn()} open title="Sửa chi nhánh"><input aria-label="Tên" /></AdminDialog>);
    const closeButton = screen.getByRole("button", { name: "Đóng hộp thoại" });
    const saveButton = screen.getByRole("button", { name: "Lưu" });
    saveButton.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(closeButton).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(saveButton).toHaveFocus();
  });
});
