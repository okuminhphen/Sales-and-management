import { FaClock, FaEnvelope, FaMapMarkerAlt, FaPhoneAlt } from "react-icons/fa";
import { Link } from "react-router-dom";

import "../StoreContentPage.scss";

const ContactPage = () => (
  <article className="hs-content-page">
    <header className="hs-content-page__hero hs-content-page__hero--centered">
      <p className="hs-content-page__eyebrow">Liên hệ HappyShop</p>
      <h1>Chúng tôi ở đây để hỗ trợ</h1>
      <p className="hs-content-page__lede">
        Cần tư vấn kích thước, kiểm tra đơn hàng hoặc hỗ trợ đổi trả? Hãy chọn
        kênh thuận tiện nhất cho bạn.
      </p>
    </header>

    <section className="hs-content-page__section" aria-labelledby="contact-options-title">
      <h2 className="hs-visually-hidden" id="contact-options-title">Kênh hỗ trợ</h2>
      <div className="hs-content-page__cards hs-content-page__cards--contact">
        <article>
          <FaEnvelope aria-hidden="true" />
          <h3>Email</h3>
          <a href="mailto:support@happyshop.vn">support@happyshop.vn</a>
          <p>Phản hồi trong vòng một ngày làm việc.</p>
        </article>
        <article>
          <FaPhoneAlt aria-hidden="true" />
          <h3>Điện thoại</h3>
          <a href="tel:+842873000888">(028) 7300 0888</a>
          <p>Tư vấn sản phẩm và hỗ trợ đơn hàng.</p>
        </article>
        <article>
          <FaClock aria-hidden="true" />
          <h3>Giờ hỗ trợ</h3>
          <p>08:00–21:00, từ Thứ Hai đến Chủ Nhật.</p>
        </article>
        <article>
          <FaMapMarkerAlt aria-hidden="true" />
          <h3>Mua sắm trực tuyến</h3>
          <p>Xem trọn bộ sản phẩm và tình trạng còn hàng mới nhất.</p>
          <Link to="/products">Xem sản phẩm</Link>
        </article>
      </div>
    </section>
  </article>
);

export default ContactPage;
