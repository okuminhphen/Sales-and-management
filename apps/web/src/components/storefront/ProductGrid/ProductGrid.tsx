import type { MouseEvent, Ref } from "react";
import type { CardLayout } from "../../../services/storefrontPage";
import ProductCard, { type CardProduct } from "../ProductCard/ProductCard";
import "./ProductGrid.scss";

/** Products the way the shop lays them out. Only rows show what each product is, the others have no space for it. */
const ProductGrid = ({ products, layout = "portrait", firstOnPage = false, onOpen, ref }: {
  products: CardProduct[]; layout?: CardLayout; firstOnPage?: boolean;
  onOpen?: (id: string) => (event: MouseEvent<HTMLAnchorElement>) => void; ref?: Ref<HTMLDivElement>;
}) => (
  <div className={`hs-product-grid hs-product-grid--${layout}`} ref={ref}>
    {products.map((product, index) => (
      <ProductCard key={product.id} onOpen={onOpen?.(product.id)} priority={firstOnPage && index < 2} product={product} />
    ))}
  </div>
);

export default ProductGrid;
