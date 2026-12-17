import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Surface } from "../../../src/components/ui";

describe("Surface", () => {
  it("renders a neutral div by default", () => {
    render(<Surface data-testid="surface">Nội dung</Surface>);

    const surface = screen.getByTestId("surface");
    expect(surface.tagName).toBe("DIV");
    expect(surface).toHaveClass("hs-surface", "hs-surface--none");
  });

  it("supports an explicit semantic element and bounded elevation", () => {
    render(
      <Surface as="article" elevation="raised" data-testid="product-story">
        Câu chuyện sản phẩm
      </Surface>,
    );

    const surface = screen.getByTestId("product-story");
    expect(surface.tagName).toBe("ARTICLE");
    expect(surface).toHaveClass("hs-surface--raised");
    expect(surface.querySelector("h1, h2, h3, h4, h5, h6")).toBeNull();
  });
});
