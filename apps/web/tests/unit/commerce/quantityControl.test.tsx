import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import QuantityControl from "../../../src/components/storefront/QuantityControl/QuantityControl";

describe("QuantityControl", () => {
  it("exposes named controls and clamps typed values to the allowed range", () => {
    const onChange = vi.fn();
    render(<QuantityControl max={5} onChange={onChange} value={1} />);

    expect(screen.getByRole("button", { name: "Giảm số lượng" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Tăng số lượng" }));
    expect(onChange).toHaveBeenCalledWith(2);

    fireEvent.change(screen.getByRole("spinbutton", { name: "Số lượng" }), {
      target: { value: "99" },
    });
    expect(onChange).toHaveBeenLastCalledWith(5);
  });
});

