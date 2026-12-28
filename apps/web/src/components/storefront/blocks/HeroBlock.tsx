import { useState } from "react";
import { Link } from "react-router-dom";
import { photoUrl } from "../../../services/photoUrl";
import { readShopBanner } from "../../../services/shopBanner";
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
const findPicture = async (shopName: string, signal: AbortSignal, skipBanner: boolean) => {
  const banner = skipBanner ? null : await readShopBanner(shopName).catch(() => null);
  if (banner) return { ...banner, source: "banner" as const };
  const [product] = (await shopProducts.list({ limit: 1 }, signal)).items;
  return product?.image ? { imageUrl: product.image.url, name: product.name, url: `/product/${product.id}`, source: "product" as const } : null;
};

const HeroPicture = ({ shopName, image, alt }: { shopName: string; image?: string; alt?: string }) => {
  const [source, setSource] = useState<"chosen" | "banner" | "product" | "none">(image ? "chosen" : "banner");
  const { data: picture } = useLoaded(source, async signal =>
    source === "banner" || source === "product" ? findPicture(shopName, signal, source === "product") : null);
  if (source === "chosen" && image) {
    return <div className="hs-block-hero__media">
      <img width="1152" height="864" alt={alt ?? ""} fetchPriority="high" onError={() => setSource("banner")} src={photoUrl(image, 1152, 864)} />
    </div>;
  }
  if (!picture) return null;
  return <Link className="hs-block-hero__media" to={picture.url}>
    <img width="1152" height="864" alt={picture.name} fetchPriority="high" src={photoUrl(picture.imageUrl, 1152, 864)}
      onError={() => setSource(picture.source === "banner" ? "product" : "none")} />
  </Link>;
};

const HeroBlock = ({ block, shopName, image }: { block: Hero; shopName: string; image?: string }) => {
  const { style, title, text, action } = block;
  return (
    <section className={`hs-block hs-block-hero hs-block-hero--${style}`}>
      <div className="hs-block-hero__copy">
        <h1>{title}</h1>
        {text && <p>{text}</p>}
        <Link className="hs-block__button" to={action ? addressOf(action) : "/products"}>{action?.label ?? "Xem sản phẩm"}</Link>
      </div>
      {style === "photo" && <HeroPicture key={image} shopName={shopName} image={image} alt={block.imageAlt} />}
    </section>
  );
};

export default HeroBlock;
