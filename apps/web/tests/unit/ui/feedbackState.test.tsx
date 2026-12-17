import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Button, FeedbackState } from "../../../src/components/ui";

describe("FeedbackState", () => {
  it("announces loading politely and exposes busy state", () => {
    render(
      <FeedbackState
        message="Dữ liệu sẽ xuất hiện ngay sau khi tải xong."
        state="loading"
        title="Đang tải sản phẩm"
      />,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("heading", { name: "Đang tải sản phẩm" })).toBeVisible();
  });

  it("announces errors assertively and delegates retry behavior", () => {
    render(
      <FeedbackState
        action={<Button>Thử lại</Button>}
        message="Không thể kết nối tới máy chủ."
        state="error"
        title="Tải dữ liệu thất bại"
      />,
    );

    expect(screen.getByRole("alert")).toHaveAttribute("aria-live", "assertive");
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeEnabled();
  });

  it("does not invent an action for an empty state", () => {
    render(
      <FeedbackState
        message="Hãy thay đổi bộ lọc để xem kết quả khác."
        state="empty"
        title="Chưa có sản phẩm"
      />,
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
