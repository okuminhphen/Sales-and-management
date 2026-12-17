import { FaArrowRight, FaLeaf, FaRulerCombined, FaUsers } from "react-icons/fa";
import { Link } from "react-router-dom";

import editorialImage from "../../assets/banner.jpg";
import "../StoreContentPage.scss";

const AboutPage = () => (
  <article className="hs-content-page">
    <section className="hs-content-page__hero hs-content-page__hero--split">
      <div className="hs-content-page__hero-copy">
        <p className="hs-content-page__eyebrow">Câu chuyện HappyShop</p>
        <h1>Mặc đẹp theo cách của bạn</h1>
        <p className="hs-content-page__lede">
          HappyShop chọn những thiết kế dễ phối, thoải mái và đủ bền để trở
          thành phần quen thuộc trong tủ đồ — không chỉ cho một mùa.
        </p>
        <Link className="hs-content-page__primary-link" to="/products">
          Khám phá bộ sưu tập <FaArrowRight aria-hidden="true" />
        </Link>
      </div>
      <img
        alt="Bộ sưu tập thời trang mới của HappyShop"
        className="hs-content-page__hero-image"
        height="720"
        src={editorialImage}
        width="960"
      />
    </section>

    <section className="hs-content-page__section" aria-labelledby="about-values-title">
      <p className="hs-content-page__eyebrow">Điều chúng tôi theo đuổi</p>
      <h2 id="about-values-title">Thời trang gần gũi, lựa chọn có chủ đích</h2>
      <div className="hs-content-page__cards">
        <article>
          <FaRulerCombined aria-hidden="true" />
          <h3>Vừa vặn trước tiên</h3>
          <p>Thông tin kích thước rõ ràng để bạn chọn nhanh và tự tin hơn.</p>
        </article>
        <article>
          <FaLeaf aria-hidden="true" />
          <h3>Mua ít, mặc nhiều</h3>
          <p>Ưu tiên kiểu dáng linh hoạt, chất liệu dễ chăm sóc và dùng lâu.</p>
        </article>
        <article>
          <FaUsers aria-hidden="true" />
          <h3>Phục vụ bằng sự lắng nghe</h3>
          <p>Đội ngũ HappyShop luôn hỗ trợ từ lúc chọn đồ đến sau khi nhận hàng.</p>
        </article>
      </div>
    </section>
  </article>
);

export default AboutPage;
