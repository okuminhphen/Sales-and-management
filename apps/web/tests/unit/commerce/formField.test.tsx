import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import FormField from "../../../src/components/storefront/FormField/FormField";

describe("FormField", () => {
  it("keeps nullable API values controlled for the component lifetime", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { rerender } = render(
      <FormField label="Họ và tên" name="fullName" value={null} />,
    );

    expect(screen.getByRole("textbox", { name: "Họ và tên" })).toHaveValue("");

    rerender(<FormField label="Họ và tên" name="fullName" value="Nguyễn An" />);
    expect(screen.getByRole("textbox", { name: "Họ và tên" })).toHaveValue(
      "Nguyễn An",
    );
    expect(consoleError).not.toHaveBeenCalledWith(
      expect.stringContaining("uncontrolled input"),
    );
    expect(consoleError).not.toHaveBeenCalledWith(
      expect.stringContaining("value` prop on `input` should not be null"),
    );
    consoleError.mockRestore();
  });

  it("connects visible label, helper and error text to the field", () => {
    const handleChange = vi.fn();
    render(
      <FormField
        error="Số điện thoại không hợp lệ"
        helperText="Dùng số có thể nhận cuộc gọi"
        label="Số điện thoại"
        name="phone"
        onChange={handleChange}
        required
        value=""
      />,
    );

    const input = screen.getByRole("textbox", { name: /Số điện thoại/ });
    const describedBy = input.getAttribute("aria-describedby") ?? "";
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(describedBy).toContain("helper");
    expect(describedBy).toContain("error");
    expect(screen.getByText("Số điện thoại không hợp lệ")).toHaveAttribute(
      "role",
      "alert",
    );

    fireEvent.change(input, { target: { value: "0901234567" } });
    expect(handleChange).toHaveBeenCalledOnce();
  });
});

