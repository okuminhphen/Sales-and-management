import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MotionReveal } from "../../../src/components/motion";

it("hiện nội dung khi trình duyệt thiếu IntersectionObserver", () => {
  vi.stubGlobal("IntersectionObserver", undefined);
  try {
    render(<MotionReveal>Danh mục</MotionReveal>);
    expect(screen.getByText("Danh mục")).toBeVisible();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("không cần thư viện cuộn hay ngoại lệ theo trình duyệt", () => {
  const source = readFileSync(join(__dirname, "../../../src/components/motion/MotionPrimitives.tsx"), "utf8");
  expect(source).not.toMatch(/gsap|lenis|userAgent|SmoothScrollProvider/i);
});
