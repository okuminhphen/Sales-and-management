import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { expect, it, vi } from "vitest";
import SizePage from "../../../src/pages/SizePage/SizePage";
import size from "../../../src/store/slices/sizeSlice";
import { createSize, fetchSizes } from "../../../src/services/sizeService";
vi.mock("../../../src/services/sizeService", () => ({ createSize: vi.fn(), fetchSizes: vi.fn(), updateSize: vi.fn(), deleteSize: vi.fn() }));
it("META03 sends only one size create when the same form submits twice in one render", async () => {
  vi.mocked(fetchSizes).mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
  vi.mocked(createSize).mockReturnValue(new Promise(() => {}));
  const { container } = render(<Provider store={configureStore({ reducer: { size } })}><SizePage /></Provider>);
  await screen.findByText("Không có kết quả");
  fireEvent.click(screen.getByRole("button", { name: "Thêm kích thước" }));
  fireEvent.change(screen.getByRole("textbox", { name: /Tên kích thước/ }), { target: { value: "XL" } });
  const form = container.querySelector("#size-form")!;
  act(() => { fireEvent.submit(form); fireEvent.submit(form); });
  expect(createSize).toHaveBeenCalledTimes(1);
});
