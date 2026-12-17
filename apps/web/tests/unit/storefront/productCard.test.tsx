import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import ProductCard from "../../../src/components/storefront/ProductCard/ProductCard";

describe("ProductCard", () => {
  it("retries the same image URL once for a new acknowledged product snapshot, without retrying the failed snapshot", () => {
    const product = { id: "12", name: "Áo linen", price: "129000.0000", images: ["/temporary.jpg"] };
    const view = render(<MemoryRouter><ProductCard product={product} /></MemoryRouter>);
    fireEvent.error(screen.getByRole("img", { name: "Áo linen" }));
    view.rerender(<MemoryRouter><ProductCard product={product} /></MemoryRouter>);
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();
    const updated = { ...product };
    view.rerender(<MemoryRouter><ProductCard product={updated} /></MemoryRouter>);
    expect(screen.getByRole("img", { name: "Áo linen" })).toHaveAttribute("src", "/temporary.jpg");
    fireEvent.error(screen.getByRole("img", { name: "Áo linen" }));
    view.rerender(<MemoryRouter><ProductCard product={updated} /></MemoryRouter>);
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();
  });

  it("retries an unchanged image URL once for a new catalog snapshot without looping on ordinary renders", () => {
    const product = { id: "12", name: "Áo linen", price: "129000.0000", images: ["/temporarily-unavailable.jpg"] };
    const view = render(<MemoryRouter><ProductCard product={product} /></MemoryRouter>);
    fireEvent.error(screen.getByRole("img", { name: "Áo linen" }));
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();

    view.rerender(<MemoryRouter><ProductCard product={product} priority /></MemoryRouter>);
    expect(screen.queryByRole("img", { name: "Áo linen" })).not.toBeInTheDocument();

    const refreshedProduct = { ...product };
    view.rerender(<MemoryRouter><ProductCard product={refreshedProduct} /></MemoryRouter>);
    const retriedImage = screen.getByRole("img", { name: "Áo linen" });
    expect(retriedImage).toHaveAttribute("src", "/temporarily-unavailable.jpg");
    fireEvent.error(retriedImage);
    view.rerender(<MemoryRouter><ProductCard product={refreshedProduct} priority /></MemoryRouter>);
    expect(screen.queryByRole("img", { name: "Áo linen" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();
    expect(screen.getByRole("link", { name: "Xem Áo linen" })).toHaveAttribute("href", "/product/12");
  });

  it("loads a repaired image URL for the same product after refreshing the catalog", () => {
    const product = { id: "12", name: "Áo linen", price: "129000.0000", images: ["/broken.jpg"] };
    const view = render(<MemoryRouter><ProductCard product={product} /></MemoryRouter>);
    fireEvent.error(screen.getByRole("img", { name: "Áo linen" }));
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();
    view.rerender(<MemoryRouter><ProductCard product={{ ...product, images: ["/repaired.jpg"] }} /></MemoryRouter>);
    expect(screen.getByRole("img", { name: "Áo linen" })).toHaveAttribute("src", "/repaired.jpg");
  });

  it("renders an exact formatted price and a safe product image", () => {
    render(
      <MemoryRouter>
        <ProductCard
          product={{
            id: "12",
            images: JSON.stringify([{ url: "/uploads/linen-shirt.webp" }]),
            name: "Sơ mi linen",
            price: "1299000.0000",
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("img", { name: "Sơ mi linen" })).toHaveAttribute(
      "src",
      "/uploads/linen-shirt.webp",
    );
    expect(screen.getByText("1.299.000 ₫")).toBeVisible();
    expect(screen.getByRole("link", { name: "Xem Sơ mi linen" })).toHaveAttribute(
      "href",
      "/product/12",
    );
  });

  it("uses a non-empty fallback when the image is missing or fails", () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <ProductCard product={{ id: "13", images: null, name: "Váy midi", price: 790000 }} />
      </MemoryRouter>,
    );

    expect(container.querySelector("img")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Chưa có ảnh cho Váy midi")).toBeVisible();

    rerender(
      <MemoryRouter>
        <ProductCard product={{ id: "14", images: ["/broken.jpg"], name: "Áo khoác", price: 990000 }} />
      </MemoryRouter>,
    );
    fireEvent.error(screen.getByRole("img", { name: "Áo khoác" }));
    expect(screen.getByLabelText("Chưa có ảnh cho Áo khoác")).toBeVisible();
  });
});
