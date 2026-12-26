import { ArrowUpRight, Clock, Mail, MapPin, Phone } from "lucide-react";
import { Link } from "react-router-dom";

import { MotionReveal, SpotlightCard, TextRoll } from "../../components/motion";
import "../StoreContentPage.scss";

const ContactPage = () => (
  <article className="hs-content-page">
    <header className="hs-content-page__hero hs-content-page__hero--centered">
      <MotionReveal>
        <p className="hs-content-page__eyebrow">01 / HỖ TRỢ TRỰC TIẾP</p>
        <h1>Chúng tôi ở đây để hỗ trợ</h1>
        <p className="hs-content-page__lede">
          Bạn có câu hỏi về kích thước hoặc đơn hàng? Hãy liên hệ HappyShop
          qua email hoặc điện thoại trong giờ hỗ trợ.
        </p>
      </MotionReveal>
    </header>

    <section className="hs-content-page__section" aria-labelledby="contact-options-title">
      <h2 className="hs-visually-hidden" id="contact-options-title">Kênh hỗ trợ</h2>
      <div className="hs-content-page__cards hs-content-page__cards--contact">
        <SpotlightCard className="hs-content-page__bento-card">
          <div className="hs-content-page__card-top">
            <span>01</span>
            <Mail aria-hidden="true" size={20} strokeWidth={1.7} />
          </div>
          <h3>Email</h3>
          <a href="mailto:support@happyshop.vn">
            support@happyshop.vn <ArrowUpRight aria-hidden="true" size={15} />
          </a>
          <p>Gửi câu hỏi về sản phẩm hoặc đơn hàng.</p>
        </SpotlightCard>

        <SpotlightCard className="hs-content-page__bento-card">
          <div className="hs-content-page__card-top">
            <span>02</span>
            <Phone aria-hidden="true" size={20} strokeWidth={1.7} />
          </div>
          <h3>Điện thoại</h3>
          <a href="tel:+842873000888">
            (028) 7300 0888 <ArrowUpRight aria-hidden="true" size={15} />
          </a>
          <p>Tư vấn sản phẩm và hỗ trợ đơn hàng trực tiếp.</p>
        </SpotlightCard>

        <SpotlightCard className="hs-content-page__bento-card">
          <div className="hs-content-page__card-top">
            <span>03</span>
            <Clock aria-hidden="true" size={20} strokeWidth={1.7} />
          </div>
          <h3>Giờ hỗ trợ</h3>
          <p>08:00–21:00, từ Thứ Hai đến Chủ Nhật.</p>
        </SpotlightCard>

        <SpotlightCard className="hs-content-page__bento-card">
          <div className="hs-content-page__card-top">
            <span>04</span>
            <MapPin aria-hidden="true" size={20} strokeWidth={1.7} />
          </div>
          <h3>Mua sắm trực tuyến</h3>
          <p>Tìm sản phẩm theo tên, khoảng giá hoặc tình trạng còn hàng.</p>
          <Link to="/products">
            <TextRoll text="Xem sản phẩm" /> <ArrowUpRight aria-hidden="true" size={15} />
          </Link>
        </SpotlightCard>
      </div>
    </section>
  </article>
);

export default ContactPage;
