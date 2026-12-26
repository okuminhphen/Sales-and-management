import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../src/components/RevenueChart/RevenueChart", () => ({ default: () => <div>Revenue chart</div> }));

import type { OrderDto } from "../../../src/types/order";
import DashboardView from "../../../src/pages/AdminPage/DashboardView";

const metrics = { revenue: "0.0000", revenueChange: 0, productsCount: 3, ordersCount: 0, ordersChange: 0, pendingCount: 0 };
const needs = { refund: 0, exception: 0, payment: 0, overdue: 0, confirm: 0, prepare: 0 };
const show = (waiting = needs) => render(<MemoryRouter><DashboardView metrics={metrics} needs={waiting} orders={[]} periods={[]} /></MemoryRouter>);

describe("DashboardView", () => {
  it("uses the same completed label as the orders page", () => {
    const order = { id: "1", code: "ORD-1", status: "COMPLETED", orderDate: "2026-12-25", totalPrice: "330000.0000" } as OrderDto;
    render(<MemoryRouter><DashboardView metrics={metrics} needs={needs} orders={[order]} periods={[]} /></MemoryRouter>);
    expect(screen.getByText("Hoàn tất")).toBeVisible();
  });

  it("renders operational KPIs and a recent-orders empty state", async () => {
    show();
    expect(screen.getByRole("heading", { name: "Tình hình kinh doanh" })).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("Chưa có đơn hàng gần đây")).toBeInTheDocument();
    expect(await screen.findByText("Không có đơn nào đang chờ")).toBeInTheDocument();
  });

  it("leads from each reason to the orders that wait for it", () => {
    show({ ...needs, refund: 2, prepare: 1 });
    expect(screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Chờ hoàn tiền 2", "/?tab=orders&need=refund"], ["Cần chuẩn bị 1", "/?tab=orders&need=prepare"]]);
  });
});
