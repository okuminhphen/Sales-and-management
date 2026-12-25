import { Link } from "react-router-dom";
import { shopProducts } from "../../../services/shopProductService";
import type { BlockOf, CardLayout } from "../../../services/storefrontPage";
import ProductGrid from "../ProductGrid/ProductGrid";
import { productCard } from "../ProductCard/ProductCard";
import BlockSection from "./BlockSection";
import { useLoaded } from "./useLoaded";

type Products = BlockOf<"products">;
const questionOf = (block: Products): URLSearchParams => {
  if (block.source === "picked") return new URLSearchParams(block.productIds.map((id) => ["id", id]));
  const question = new URLSearchParams({ limit: String(block.limit) });
  if (block.source === "available") question.set("inStock", "true");
  if (block.source === "category") question.set("categoryId", block.categoryId);
  return question;
};
const allOf = (block: Products): string => block.source === "available" ? "/products?inStock=true"
  : block.source === "category" ? `/products?category=${block.categoryId}` : "/products";

const ProductsBlock = ({ block, layout }: { block: Products; layout: CardLayout }) => {
  const question = questionOf(block);
  const { data, failed, loading, retry } = useLoaded(question.toString(), (signal) => shopProducts.list(question, signal));
  if (data?.items.length === 0) return null;
  return (
    <BlockSection aside={<Link aria-label={`Xem tất cả: ${block.title}`} className="hs-block__more" to={allOf(block)}>Xem tất cả</Link>}
      loading={loading} name="products" retry={failed ? retry : undefined} title={block.title}>
      {data ? <ProductGrid layout={layout} products={data.items.map(productCard)} /> : <p className="hs-block__waiting">Đang tải sản phẩm…</p>}
    </BlockSection>
  );
};

export default ProductsBlock;
