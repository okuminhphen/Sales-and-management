import { useEffect, useRef, useState } from "react";
import {
  FaArrowRight,
  FaExchangeAlt,
  FaHeadset,
  FaLeaf,
  FaShippingFast,
} from "react-icons/fa";
import { Link } from "react-router-dom";

import defaultHero from "../../assets/banner.jpg";
import { useShop } from "../../providers/ShopProvider";
import { getActiveBannerService } from "../../services/bannerService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchProducts } from "../../store/slices/productSlice";
import type { ProductDto } from "../../types/catalog";
import { Button, FeedbackState } from "../ui";
import ProductCard, {
  firstImageUrl,
} from "../storefront/ProductCard/ProductCard";
import "./StoreHome.scss";

type RequestStatus = "idle" | "loading" | "succeeded" | "failed";

interface HeroContent {
  imageUrl: string;
  name: string;
  url: string;
}

interface HomeViewProps {
  onRetry?: () => void;
  error: string | null;
  hero: HeroContent | null;
  products: ProductDto[];
  status: RequestStatus;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const normalizeInternalPath = (value: unknown): string => {
  if (typeof value !== "string" || !value.startsWith("/") || /[\\\u0000-\u001f]/.test(value)) return "/products";
  try { return new URL(value, "https://happyshop.invalid").origin === "https://happyshop.invalid" ? value : "/products"; }
  catch { return "/products"; }
};

const normalizeHero = (value: unknown, shopName = "HappyShop"): HeroContent | null => {
  if (!isRecord(value)) return null;
  const imageUrl = firstImageUrl(value.image);
  if (!imageUrl) return null;
  return {
    imageUrl,
    name:
      typeof value.name === "string" && value.name.trim()
        ? value.name.trim()
        : `Sản phẩm ${shopName}`,
    url: normalizeInternalPath(value.url),
  };
};

const fallbackHero: HeroContent = {
  imageUrl: defaultHero,
  name: "Sản phẩm của HappyShop",
  url: "/products",
};

const FeaturedProducts = ({ products }: { products: ProductDto[] }) => products.length > 0 ? (
  <div className="hs-home__product-grid">
    {products.slice(0, 8).map((product, index) => (
      <ProductCard
        key={product.id}
        priority={index < 2}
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
  const { isHappyshop, name } = useShop();
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const activeHero = hero ?? fallbackHero;
  const heroImage = !failedImages.includes(activeHero.imageUrl) ? activeHero.imageUrl : !failedImages.includes(defaultHero) ? defaultHero : null;

  if (status === "idle" || status === "loading") {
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

  // The words and pictures below are about happyshop. Another shop shows only what it owns until it can design its page.
  if (!isHappyshop) {
    return (
      <div className="hs-home">
        <section className="hs-home__section hs-home__section--products" aria-labelledby="home-shop-title">
          <div className="hs-home__section-heading">
            <h1 id="home-shop-title">{name}</h1>
            <Link className="hs-home__text-link" to="/products">Xem toàn bộ sản phẩm</Link>
          </div>
          {hero && !failedImages.includes(hero.imageUrl) && (
            <Link className="hs-home__hero-media hs-home__banner" to={hero.url}>
              <img alt={hero.name} fetchPriority="high" onError={() => setFailedImages(current => [...current, hero.imageUrl])} src={hero.imageUrl} />
              <span>{hero.name}</span>
            </Link>
          )}
          <FeaturedProducts products={products} />
        </section>
      </div>
    );
  }

  return (
    <div className="hs-home">
      <section className="hs-home__hero">
        <div className="hs-home__hero-copy">
          <p className="hs-home__eyebrow">HappyShop · Everyday style</p>
          <h1>Phong cách cho từng ngày thật vui</h1>
          <p>
            Khám phá những thiết kế dễ mặc, vừa vặn và linh hoạt — được chọn để
            bạn tự tin từ ngày thường đến những dịp đáng nhớ.
          </p>
          <div className="hs-home__hero-actions">
            <Link className="hs-home__primary-link" to={activeHero.url}>
              Xem sản phẩm <FaArrowRight aria-hidden="true" />
            </Link>
            <Link className="hs-home__text-link" to="/about">
              Câu chuyện HappyShop
            </Link>
          </div>
        </div>
        <Link className="hs-home__hero-media" to={activeHero.url}>
          {heroImage ? <img
            alt={activeHero.name}
            fetchPriority="high"
            onError={() => setFailedImages(current => [...current, heroImage])}
            src={heroImage}
          /> : <div className="hs-home__hero-placeholder" role="img" aria-label={`Chưa có ảnh cho ${activeHero.name}`} />}
          <span>{activeHero.name}</span>
        </Link>
      </section>

      <section className="hs-home__section" aria-labelledby="home-collections-title">
        <div className="hs-home__section-heading">
          <div>
            <p className="hs-home__eyebrow">Chọn theo cảm hứng</p>
            <h2 id="home-collections-title">Ba cách làm mới tủ đồ</h2>
          </div>
          <Link className="hs-home__text-link" to="/products">Xem tất cả</Link>
        </div>
        <div className="hs-home__collections">
          <Link to="/products">
            <img alt="Sản phẩm của HappyShop" loading="lazy" src={defaultHero} />
            <span><small>01</small> Xem toàn bộ sản phẩm</span>
          </Link>
          <Link to="/products?sort=name-asc">
            <img alt="Khám phá danh mục sản phẩm" loading="lazy" src={defaultHero} />
            <span><small>02</small> Khám phá theo tên</span>
          </Link>
          <Link to="/products?sort=price-asc">
            <img alt="Tìm sản phẩm theo mức giá" loading="lazy" src={defaultHero} />
            <span><small>03</small> Chọn theo mức giá</span>
          </Link>
        </div>
      </section>

      <section className="hs-home__section hs-home__section--products" aria-labelledby="home-featured-title">
        <div className="hs-home__section-heading">
          <div>
            <p className="hs-home__eyebrow">Khám phá cửa hàng</p>
            <h2 id="home-featured-title">Sản phẩm tại HappyShop</h2>
          </div>
          <Link className="hs-home__text-link" to="/products">Xem toàn bộ sản phẩm</Link>
        </div>
        <FeaturedProducts products={products} />
      </section>

      <section className="hs-home__story">
        <img alt="Phong cách đời thường cùng HappyShop" loading="lazy" src={defaultHero} />
        <div>
          <p className="hs-home__eyebrow">Mua ít hơn, mặc nhiều hơn</p>
          <h2>Những món đồ đi cùng bạn lâu dài</h2>
          <p>
            Chúng tôi ưu tiên phom dáng linh hoạt, bảng màu dễ phối và trải nghiệm
            chọn kích thước rõ ràng để mỗi lần mua sắm đều nhẹ nhàng hơn.
          </p>
          <Link className="hs-home__primary-link" to="/about">
            Hiểu thêm về chúng tôi <FaArrowRight aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section className="hs-home__benefits" aria-label="Cam kết dịch vụ">
        <article><FaShippingFast aria-hidden="true" /><h2>Nhận tại cửa hàng</h2><p>Chọn điểm nhận và theo dõi trạng thái đơn trong tài khoản.</p></article>
        <article><FaExchangeAlt aria-hidden="true" /><h2>Kiểm tra đơn hàng</h2><p>Xem lại sản phẩm và thông tin thanh toán trong lịch sử đơn.</p></article>
        <article><FaHeadset aria-hidden="true" /><h2>Hỗ trợ trực tuyến</h2><p>Mở cửa sổ hỗ trợ để gửi câu hỏi về sản phẩm và đơn hàng.</p></article>
        <article><FaLeaf aria-hidden="true" /><h2>Lựa chọn có chủ đích</h2><p>Thiết kế dễ phối, phù hợp với nhiều khoảnh khắc.</p></article>
      </section>

      <section className="hs-home__newsletter" aria-labelledby="newsletter-title">
        <div>
          <p className="hs-home__eyebrow">Khám phá HappyShop</p>
          <h2 id="newsletter-title">Tìm lựa chọn phù hợp với bạn</h2>
          <p>Xem sản phẩm hiện có hoặc liên hệ để được hỗ trợ.</p>
        </div>
        <Link className="hs-home__primary-link" to="/contact">Liên hệ HappyShop <FaArrowRight aria-hidden="true" /></Link>
      </section>
    </div>
  );
};

const Home = () => {
  const dispatch = useAppDispatch();
  const { products, status, error } = useAppSelector((state) => state.product);
  const { name } = useShop();
  const [hero, setHero] = useState<HeroContent | null>(null);
  const retryBusy = useRef(false);
  const retry = async () => {
    if (retryBusy.current || status === "loading") return;
    retryBusy.current = true;
    try { await dispatch(fetchProducts()).unwrap(); } catch { /* The store owns the visible error. */ }
    finally { retryBusy.current = false; }
  };

  useEffect(() => {
    if (status === "idle") void dispatch(fetchProducts());
  }, [dispatch, status]);

  useEffect(() => {
    let active = true;
    void getActiveBannerService()
      .then((response) => {
        const items: unknown = response.data?.DT;
        if (!active || !Array.isArray(items)) return;
        const normalized = items.map((item) => normalizeHero(item, name)).find(Boolean) ?? null;
        setHero(normalized);
      })
      .catch(() => {
        if (active) setHero(null);
      });
    return () => {
      active = false;
    };
  }, [name]);

  return <HomeView error={error} hero={hero} products={products} status={status} onRetry={() => void retry()} />;
};

export default Home;
export { normalizeHero, normalizeInternalPath };
