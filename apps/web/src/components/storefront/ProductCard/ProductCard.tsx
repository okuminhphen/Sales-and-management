import { useMemo, useState, type MouseEventHandler } from "react";
import { FaArrowRight, FaImage } from "react-icons/fa";
import { Link } from "react-router-dom";

import { formatV2Money } from "../../../services/database-v2.contract";
import type { ShopProductRow } from "../../../services/shopProductService";
import "./ProductCard.scss";

export type CardProduct = {
  id: string;
  name: string;
  images?: unknown;
  /** The lowest price, or the only one. */
  price: number | string;
  maxPrice?: string;
  inStock?: boolean;
  specs?: ShopProductRow["specs"];
};

export const productCard = ({ id, name, image, minPrice, maxPrice, inStock, specs }: ShopProductRow): CardProduct =>
  ({ id, name, images: image ? [image] : [], price: minPrice, maxPrice, inStock, specs });

interface ProductCardProps {
  priority?: boolean;
  product: CardProduct;
  onOpen?: MouseEventHandler<HTMLAnchorElement>;
}

const firstImageUrl = (value: unknown, depth = 0): string | null => {
  if (depth > 3 || value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = firstImageUrl(item, depth + 1);
      if (url) return url;
    }
    return null;
  }
  if (typeof value === "object") {
    const url = (value as Record<string, unknown>).url;
    return typeof url === "string" && url.trim() ? url.trim() : null;
  }
  if (typeof value !== "string") return null;

  const candidate = value.trim();
  if (!candidate) return null;
  if (candidate.startsWith("[") || candidate.startsWith("{") || candidate.startsWith('"')) {
    try {
      return firstImageUrl(JSON.parse(candidate) as unknown, depth + 1);
    } catch {
      return null;
    }
  }
  return candidate;
};

const formatProductPrice = (value: CardProduct["price"]): string => {
  const exact = formatV2Money(value);
  if (exact) return `${exact} ₫`;
  const numericValue = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numericValue)) return "Liên hệ";
  return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(numericValue)} ₫`;
};

const ProductCard = ({ priority = false, product, onOpen }: ProductCardProps) => {
  const imageUrl = useMemo(() => firstImageUrl(product.images), [product.images]);
  const [failedImage, setFailedImage] = useState<{ product: CardProduct; url: string | null } | null>(null);
  const showImage = Boolean(imageUrl) && !(failedImage?.product === product && failedImage.url === imageUrl);

  return (
    <article className="hs-product-card">
      <Link
        aria-label={`Xem ${product.name}`}
        className="hs-product-card__link"
        to={`/product/${product.id}`}
        onClick={onOpen}
      >
        <div className="hs-product-card__media">
          {product.inStock === false && <span className="hs-product-card__badge">Hết hàng</span>}
          {showImage ? (
            <img
              alt={product.name}
              decoding="async"
              fetchPriority={priority ? "high" : "auto"}
              loading={priority ? "eager" : "lazy"}
              onError={() => setFailedImage({ product, url: imageUrl })}
              src={imageUrl ?? undefined}
            />
          ) : (
            <div
              aria-label={`Chưa có ảnh cho ${product.name}`}
              className="hs-product-card__placeholder"
              role="img"
            >
              <FaImage aria-hidden="true" />
            </div>
          )}
        </div>
        <div className="hs-product-card__content">
          <div>
            <h3>{product.name}</h3>
            <p>{product.maxPrice !== undefined && product.maxPrice !== product.price && "Từ "}{formatProductPrice(product.price)}</p>
            {product.specs && product.specs.length > 0 && (
              <ul className="hs-product-card__specs">{product.specs.map(({ code, label, value }) => <li key={code}>{label}: {value}</li>)}</ul>
            )}
          </div>
          <span aria-hidden="true" className="hs-product-card__arrow">
            <FaArrowRight />
          </span>
        </div>
      </Link>
    </article>
  );
};

export default ProductCard;
export { firstImageUrl, formatProductPrice };
