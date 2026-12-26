import { useState } from "react";
import { Link } from "react-router-dom";
import { readShopBanner, type ShopBanner } from "../../../services/shopBanner";
import { shopProducts } from "../../../services/shopProductService";
import type { BlockOf } from "../../../services/storefrontPage";
import { useLoaded } from "./useLoaded";

type Hero = BlockOf<"hero">;
const addressOf = (action: NonNullable<Hero["action"]>): string => {
  switch (action.to) {
    case "category": return `/products?category=${action.categoryId}`;
    case "product": return `/product/${action.productId}`;
    default: return "/products";
  }
};

/** What the shop put on its banner, or else its newest product. */
const findPicture = async (shopName: string, signal: AbortSignal): Promise<ShopBanner | null> => {
  const banner = await readShopBanner(shopName).catch(() => null);
  if (banner) return banner;
  const [product] = (await shopProducts.list({ limit: 1 }, signal)).items;
  return product?.image ? { imageUrl: product.image.url, name: product.name, url: `/product/${product.id}` } : null;
};

const HeroPicture = ({ shopName }: { shopName: string }) => {
  const { data: picture } = useLoaded("picture", (signal) => findPicture(shopName, signal));
  const [broken, setBroken] = useState(false);
  // The words carry the page. A picture that is missing leaves no hole and no message.
  if (!picture || broken) return null;
  return (
    <Link className="hs-block-hero__media" to={picture.url}>
      <img width="1152" height="864" alt={picture.name} fetchPriority="high" onError={() => setBroken(true)} src={picture.imageUrl} />
    </Link>
  );
};

const HeroBlock = ({ block, shopName }: { block: Hero; shopName: string }) => {
  const { style, title, text, action } = block;
  return (
    <section className={`hs-block hs-block-hero hs-block-hero--${style}`}>
      <div className="hs-block-hero__copy">
        <h1>{title}</h1>
        {text && <p>{text}</p>}
        <Link className="hs-block__button" to={action ? addressOf(action) : "/products"}>{action?.label ?? "Xem sản phẩm"}</Link>
      </div>
      {style === "photo" && <HeroPicture shopName={shopName} />}
    </section>
  );
};

export default HeroBlock;
