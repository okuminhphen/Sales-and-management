import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../src/components/RevenueChart/RevenueChart", () => ({ default: () => <div>Revenue chart</div> }));
vi.mock("../../../src/components/OrderStatusChart/OrderStatusChart", () => ({ default: () => <div>Status chart</div> }));

import DashboardView from "../../../src/pages/AdminPage/DashboardView";

describe("DashboardView", () => {
  it("renders operational KPIs and a recent-orders empty state", () => {
    render(<DashboardView metrics={{ revenue: "0.0000", revenueChange: 0, productsCount: 3, ordersCount: 0, ordersChange: 0, pendingCount: 0 }} orders={[]} />);
    expect(screen.getByRole("heading", { name: "Tình hình kinh doanh" })).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("Chưa có đơn hàng gần đây")).toBeInTheDocument();
  });
});
