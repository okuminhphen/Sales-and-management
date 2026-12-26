import { ArrowRight, Compass, Layers, Ruler, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

import heroFashion from "../../assets/hero-fashion.jpg";
import promoBag from "../../assets/promo-bag.jpg";
import { MotionReveal } from "../../components/motion";
import "../StoreContentPage.scss";

const AboutPage = () => (
  <article className="hs-content-page">
    <section className="hs-content-page__hero hs-content-page__hero--split">
      <MotionReveal className="hs-content-page__hero-copy">
        <p className="hs-content-page__eyebrow">Câu chuyện HappyShop</p>
        <h1>Mặc đẹp theo cách của bạn</h1>
        <p className="hs-content-page__lede">
          Bạn đang tìm món đồ hợp với chiếc áo yêu thích hay muốn thử một phong cách mới?
          Hãy bắt đầu từ những món bạn thường mặc và xem thêm các lựa chọn tại HappyShop.
        </p>
        <Link className="hs-content-page__primary-link" to="/products">
          Khám phá bộ sưu tập <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </MotionReveal>

      <div className="hs-content-page__collage">
        <img
          alt="Thời trang tại HappyShop"
          className="hs-content-page__hero-image"
          height="720"
          src={heroFashion}
          width="960"
        />
        <img
          alt="Phụ kiện tuyển chọn tại HappyShop"
          className="hs-content-page__accent-image"
          loading="lazy"
          width="960"
          height="540"
          src={promoBag}
        />
      </div>
    </section>

    <section className="hs-content-page__section" aria-labelledby="about-values-title">
      <div className="hs-content-page__section-head">
        <div>
          <p className="hs-content-page__eyebrow">Điều chúng tôi theo đuổi</p>
          <h2 id="about-values-title">Chọn món đồ hợp với bạn</h2>
        </div>
        <p>Bạn có thể lọc sản phẩm theo giá, xem các lựa chọn còn hàng và chọn điểm nhận khi đặt đơn.</p>
      </div>

      <div className="hs-content-page__cards">
        <article className="hs-content-page__bento-card">
          <span className="hs-content-page__card-icon"><Ruler aria-hidden="true" size={20} /></span>
          <h3>Vừa vặn trước tiên</h3>
          <p>Nếu sản phẩm có bảng kích thước, hãy đối chiếu với số đo của bạn trước khi chọn.</p>
        </article>

        <article className="hs-content-page__bento-card">
          <span className="hs-content-page__card-icon"><Layers aria-hidden="true" size={20} /></span>
          <h3>Mua ít, mặc nhiều</h3>
          <p>Thử hình dung ba cách phối món đồ bạn thích với những gì đã có trong tủ.</p>
        </article>

        <article className="hs-content-page__bento-card">
          <span className="hs-content-page__card-icon"><Sparkles aria-hidden="true" size={20} /></span>
          <h3>Khi bạn cần hỏi thêm</h3>
          <p>Bạn có thể liên hệ HappyShop để được tư vấn về sản phẩm và đơn hàng.</p>
        </article>
      </div>

      <div className="hs-content-page__closing-strip">
        <div className="hs-content-page__closing-copy">
          <Compass aria-hidden="true" size={18} />
          <span>Muốn tìm hiểu thêm hoặc cần tư vấn trực tiếp từ HappyShop?</span>
        </div>
        <Link className="hs-content-page__gold-link" to="/contact">
          Liên hệ ngay <ArrowRight aria-hidden="true" size={15} />
        </Link>
      </div>
    </section>
  </article>
);

export default AboutPage;
