import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminCommandPalette } from "../../../src/components/admin/AdminCommandPalette";
import { getAdminNavigation } from "../../../src/components/AdminShell/adminNavigation";
import { ADMIN_ROLES } from "../../../src/config/adminRoles";

const props = {
  activeTab: "inventory", isOpen: true, onClose: vi.fn(), onSelectTab: vi.fn(),
  onToggleTheme: vi.fn(), role: "SALES_STAFF", theme: "dark",
} as const;

describe("Bảng lệnh nhanh", () => {
  it.each(ADMIN_ROLES)("chỉ hiện tab của %s và ẩn lệnh khi chưa có trang bán hàng", (role) => {
    render(<AdminCommandPalette {...props} role={role} />);
    const options = screen.getAllByRole("option");
    const allowed = getAdminNavigation(role);
    expect(options).toHaveLength(allowed.length + 1);
    allowed.forEach(({ label }, index) => expect(options[index]).toHaveTextContent(label));
    expect(screen.queryByText(/Mở trang bán hàng/)).toBeNull();
  });

  it("giữ focus, báo lựa chọn, tìm không dấu và trả focus khi đóng", () => {
    const view = (isOpen: boolean) => <>
      <button>Mở</button>
      <AdminCommandPalette {...props} isOpen={isOpen} />
    </>;
    const { rerender } = render(view(false));
    const opener = screen.getByText("Mở");
    opener.focus();
    rerender(view(true));
    const input = screen.getByRole("combobox");
    expect(input).toHaveFocus();
    for (const shiftKey of [false, true]) {
      expect(fireEvent.keyDown(input, { key: "Tab", shiftKey })).toBe(false);
      expect(input).toHaveFocus();
    }
    for (const key of ["ArrowDown", "ArrowUp"]) {
      fireEvent.keyDown(input, { key });
      const active = screen.getByRole("option", { selected: true });
      expect(active).toHaveTextContent(key === "ArrowDown" ? "Tồn kho" : "Đơn hàng");
      expect(input).toHaveAttribute("aria-activedescendant", active.id);
    }
    fireEvent.change(input, { target: { value: "don hang" } });
    expect(screen.getByRole("option")).toHaveTextContent("Đơn hàng");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onSelectTab).toHaveBeenCalledWith("orders");
    expect(props.onClose).toHaveBeenCalledOnce();
    rerender(view(false));
    expect(opener).toHaveFocus();
  });

  it("đóng bằng Escape và dùng lệnh mở cửa hàng khi được cấp", () => {
    const onClose = vi.fn();
    const onGoStorefront = vi.fn();
    render(<AdminCommandPalette {...props} onClose={onClose} onGoStorefront={onGoStorefront} />);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("option", { name: /Mở trang bán hàng/ }));
    expect(onGoStorefront).toHaveBeenCalledOnce();
  });
});
