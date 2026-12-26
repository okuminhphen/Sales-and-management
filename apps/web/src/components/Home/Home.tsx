import { useEffect, useState } from "react";
import {
  ArrowRight,
  Headphones,
  Heart,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
} from "lucide-react";
import { Link } from "react-router-dom";

import defaultHero from "../../assets/hero-fashion.jpg";
import promoSneaker from "../../assets/promo-sneaker.jpg";
import promoBag from "../../assets/promo-bag.jpg";
import { MotionReveal } from "../motion";
import { useShop } from "../../providers/ShopProvider";
import { normalizeHero, normalizeInternalPath, readShopBanner, type ShopBanner } from "../../services/shopBanner";
import { shopProducts } from "../../services/shopProductService";
import { Button, FeedbackState } from "../ui";
import BlockPage from "../storefront/blocks/BlockPage";
import ProductCard, {
  type CardProduct,
  productCard,
} from "../storefront/ProductCard/ProductCard";
import "./StoreHome.scss";

type RequestStatus = "loading" | "succeeded" | "failed";

interface HomeViewProps {
  onRetry?: () => void;
  error: string | null;
  hero: ShopBanner | null;
  products: CardProduct[];
  status: RequestStatus;
}

const fallbackHero: ShopBanner = {
  imageUrl: defaultHero,
  name: "Sản phẩm của HappyShop",
  url: "/products",
};

const CATEGORY_TILES = [
  { label: "Mới nhất", sub: "Tất cả sản phẩm", to: "/products", icon: ShoppingBag, tone: "" },
  { label: "Khám phá theo tên", sub: "Từ A đến Z", to: "/products?sort=name-asc", icon: Sparkles, tone: "mint" },
  { label: "Chọn theo mức giá", sub: "Thấp đến cao", to: "/products?sort=price-asc", icon: Tag, tone: "peach" },
  { label: "Còn hàng", sub: "Lọc theo tồn kho", to: "/products?inStock=true", icon: Heart, tone: "" },
];

const FeaturedProducts = ({ products }: { products: CardProduct[] }) => products.length > 0 ? (
  <div className="hs-home__product-grid">
    {products.map((product) => (
      <ProductCard
        key={product.id}
        product={product}
      />
    ))}
  </div>
) : (
  <FeedbackState
    message="Các sản phẩm mới sẽ sớm xuất hiện tại đây."
    state="empty"
    title="Chưa có sản phẩm nổi bật"
  />
);

export const HomeView = ({ error, hero, products, status, onRetry }: HomeViewProps) => {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const activeHero = hero ?? fallbackHero;
  const heroImage = !failedImages.includes(activeHero.imageUrl) ? activeHero.imageUrl : !failedImages.includes(defaultHero) ? defaultHero : null;

  if (status === "loading") {
    return (
      <div className="hs-home hs-home__state">
        <FeedbackState
          message="Vui lòng đợi trong khi tải danh mục sản phẩm."
          state="loading"
          title="Đang chuẩn bị cửa hàng"
        />
      </div>
    );
  }

  if (status === "failed") {
    return (
      <div className="hs-home hs-home__state">
        <FeedbackState
          action={onRetry && <Button onClick={onRetry}>Thử tải lại sản phẩm</Button>}
          message={error ?? "Vui lòng kiểm tra kết nối và thử lại."}
          state="error"
          title="Không thể tải sản phẩm"
        />
      </div>
    );
  }

  return (
    <div className="hs-home">
      <section className="hs-home__hero-shell">
        <div className="hs-home__hero">
          <MotionReveal className="hs-home__hero-copy">
            <p className="hs-home__eyebrow">THỜI TRANG HIỆN ĐẠI · HAPPYSHOP</p>
            <h1>
              Phong cách cho{" "}
              <span className="hs-home__highlight">
                từng ngày thật vui
                <svg
                  aria-hidden="true"
                  className="hs-home__swoosh"
                  fill="none"
                  viewBox="0 0 220 14"
                >
                  <path
                    d="M3 10.5C58 3 145 1.5 217 8.5"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="4"
                  />
                </svg>
              </span>
            </h1>
            <p className="hs-home__hero-lead">
              Xem giá, chọn mẫu và kiểm tra tình trạng còn hàng tại chi nhánh bạn muốn đến nhận.
            </p>
            <div className="hs-home__hero-actions">
              <Link className="hs-home__primary-link" to={activeHero.url}>
                {hero ? activeHero.name : "Xem sản phẩm"} <ArrowRight aria-hidden="true" size={16} />
              </Link>
              <Link className="hs-home__secondary-link" to="/about">
                Câu chuyện HappyShop
              </Link>
            </div>
          </MotionReveal>

          <div className="hs-home__hero-visual">
            <span aria-hidden="true" className="hs-home__script-note">
              Phong cách theo cách bạn <Heart size={14} strokeWidth={2.2} />
            </span>
            <Link className="hs-home__hero-media" to={activeHero.url}>
              {heroImage ? (
                <img
                  alt={activeHero.name}
                  width="1152"
                  height="864"
                  fetchPriority="high"
                  onError={() => setFailedImages((current) => [...current, heroImage])}
                  src={heroImage}
                />
              ) : (
                <div
                  aria-label={`Chưa có ảnh cho ${activeHero.name}`}
                  className="hs-home__hero-placeholder"
                  role="img"
                />
              )}
            </Link>
          </div>
        </div>

        <div className="hs-home__trust-wrap">
          <div aria-label="Cam kết dịch vụ" className="hs-home__benefits">
            <article>
              <span className="hs-home__benefit-icon"><Truck aria-hidden="true" size={20} /></span>
              <div>
                <h2>Nhận tại cửa hàng</h2>
                <p>Chọn chi nhánh tiện nhất</p>
              </div>
            </article>
            <article>
              <span className="hs-home__benefit-icon"><ShieldCheck aria-hidden="true" size={20} /></span>
              <div>
                <h2>Cách thanh toán</h2>
                <p>VNPay hoặc tiền mặt tại quầy</p>
              </div>
            </article>
            <article>
              <span className="hs-home__benefit-icon"><RefreshCw aria-hidden="true" size={20} /></span>
              <div>
                <h2>Kiểm tra đơn hàng</h2>
                <p>Minh bạch trong tài khoản</p>
              </div>
            </article>
            <article>
              <span className="hs-home__benefit-icon"><Headphones aria-hidden="true" size={20} /></span>
              <div>
                <h2>Hỗ trợ khách hàng</h2>
                <p><Link to="/contact">Các kênh liên hệ</Link></p>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="hs-home__section" aria-labelledby="home-collections-title">
        <div className="hs-home__section-heading">
          <div>
            <h2 id="home-collections-title">Khám phá sản phẩm</h2>
            <p className="hs-home__section-sub">Tìm chính xác phong cách bạn đang cần</p>
          </div>
          <Link className="hs-home__text-link" to="/products">
            Xem tất cả <ArrowRight aria-hidden="true" size={14} />
          </Link>
        </div>

        <div className="hs-home__categories">
          {CATEGORY_TILES.map(({ icon: Icon, label, sub, to, tone }) => (
            <Link className={`hs-home__cat-tile${tone && " hs-home__cat-tile--" + tone}`} key={label} to={to}>
              <span aria-hidden="true" className="hs-home__cat-icon">
                <Icon size={26} strokeWidth={1.75} />
              </span>
              <strong>{label}</strong>
              <small>{sub}</small>
            </Link>
          ))}
        </div>
      </section>

      <section className="hs-home__section" aria-labelledby="home-featured-title">
        <div className="hs-home__section-heading">
          <div>
            <h2 id="home-featured-title">Sản phẩm tại HappyShop</h2>
            <p className="hs-home__section-sub">Chọn sản phẩm để xem giá và tình trạng còn hàng</p>
          </div>
          <Link className="hs-home__text-link" to="/products">
            Xem toàn bộ sản phẩm <ArrowRight aria-hidden="true" size={14} />
          </Link>
        </div>
        <FeaturedProducts products={products} />
      </section>

      <section className="hs-home__section hs-home__promos" aria-label="Tìm theo tên sản phẩm">
        <article className="hs-home__promo hs-home__promo--emerald">
          <div className="hs-home__promo-copy">
            <h3>Giày</h3>
            <p className="hs-home__promo-highlight">Từng bước mỗi ngày</p>
            <Link className="hs-home__promo-btn" to="/products?search=giày">
              Tìm giày <ArrowRight aria-hidden="true" size={14} />
            </Link>
          </div>
          <img alt="Giày thể thao" width="960" height="540" loading="lazy" src={promoSneaker} />
        </article>

        <article className="hs-home__promo hs-home__promo--peach">
          <div className="hs-home__promo-copy">
            <h3>Túi xách</h3>
            <p className="hs-home__promo-subtitle">Tự tin trong từng khoảnh khắc</p>
            <Link className="hs-home__promo-btn" to="/products?search=túi">
              Tìm túi <ArrowRight aria-hidden="true" size={14} />
            </Link>
          </div>
          <img alt="Túi xách" width="960" height="540" loading="lazy" src={promoBag} />
        </article>
      </section>

      <section className="hs-home__cta-band" aria-labelledby="home-contact-title">
        <div className="hs-home__cta-inner">
          <div>
            <h2 id="home-contact-title">Cần tư vấn chọn đồ hoặc hỗ trợ đơn hàng?</h2>
            <p>Xem số điện thoại, email và giờ hỗ trợ của HappyShop.</p>
          </div>
          <Link className="hs-home__gold-cta" to="/contact">
            Liên hệ HappyShop <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>
      </section>
    </div>
  );
};

/** Happyshop keeps the page it was built with until its owner publishes one. */
const HappyshopHome = () => {
  const { name } = useShop();
  const [hero, setHero] = useState<ShopBanner | null>(null);
  const [products, setProducts] = useState<CardProduct[]>([]);
  const [status, setStatus] = useState<RequestStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    shopProducts.list({ limit: 8 }, controller.signal).then(({ items }) => {
      if (controller.signal.aborted) return;
      setProducts(items.map(productCard));
      setStatus("succeeded");
    }).catch(() => { if (!controller.signal.aborted) setStatus("failed"); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    let active = true;
    readShopBanner(name).then((banner) => { if (active) setHero(banner); }, () => { if (active) setHero(null); });
    return () => {
      active = false;
    };
  }, [name]);

  return <HomeView error={null} hero={hero} products={products} status={status} onRetry={() => setAttempt((value) => value + 1)} />;
};

const Home = () => {
  const { page, name } = useShop();
  return page ? <BlockPage page={page} shopName={name} /> : <HappyshopHome />;
};

export default Home;
export { normalizeHero, normalizeInternalPath };
