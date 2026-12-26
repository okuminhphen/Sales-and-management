import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { compile } from "sass";
import { expect, it, vi } from "vitest";
import { CreateStore } from "../../../src/pages/StoreStudio/CreateStore";

vi.mock("../../../src/services/storeStudio", async (original) => ({
  ...await original<object>(), storeAssistantEnabled: false,
}));

const src = (path: string) => join(__dirname, "../../../src", path);
const globalStyles = compile(src("styles/index.scss")).css;

it("nạp lớp ẩn nhãn cho trình đọc màn hình ngay cả khi chưa mở trang Câu chuyện", () => {
  expect(readFileSync(src("App.tsx"), "utf8")).toContain('import "./styles/index.scss"');
  expect(globalStyles).toMatch(/\.hs-visually-hidden\s*\{[^}]*position:\s*absolute/);
  expect(globalStyles).toMatch(/\.hs-visually-hidden\s*\{[^}]*clip-path:\s*inset\(50%\)/);
});

it("giữ vùng thông báo Studio trong DOM và ngoài bố cục cho đến khi có tin", () => {
  const styles = compile(src("pages/StoreStudio/StoreStudio.scss")).css;
  render(<MemoryRouter>
    <style>{globalStyles + styles}</style>
    <main className="hs-studio"><CreateStore industries={[{ code: "fashion", label: "Thời trang", categories: [] }]} /></main>
  </MemoryRouter>);
  const status = screen.getByRole("status");
  expect(status).toBeEmptyDOMElement();
  expect(getComputedStyle(status).position).toBe("absolute");
  expect(getComputedStyle(status).display).not.toBe("none");
  fireEvent.change(screen.getByRole("textbox", { name: "Mô tả cửa hàng" }), { target: { value: "Tôi bán quần áo" } });
  fireEvent.click(screen.getByRole("button", { name: "Gợi ý từ mô tả" }));
  expect(screen.getByRole("status")).toBe(status);
  expect(status).not.toBeEmptyDOMElement();
  expect(getComputedStyle(status).position).not.toBe("absolute");
});

it("chỉ dùng các bộ chữ và độ đậm cần thiết cho Be Vietnam Pro", () => {
  const fonts = readFileSync(src("index.tsx"), "utf8").match(/@fontsource[^"']+/g);
  expect(fonts?.sort()).toEqual(["latin", "latin-ext", "vietnamese"].flatMap((subset) =>
    [400, 500, 600, 700].map((weight) => "@fontsource/be-vietnam-pro/" + subset + "-" + weight + ".css")).sort());
  expect(globalStyles).toContain('--hs-font-body: "Be Vietnam Pro"');
});
