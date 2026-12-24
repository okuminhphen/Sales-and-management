import { FaFacebookF, FaYoutube } from "react-icons/fa";
import { Link } from "react-router-dom";

import { useShop } from "../../providers/ShopProvider";
import ShopBrand from "../storefront/ShopBrand/ShopBrand";
import "./StoreFooter.scss";

const Footer = () => {
  const { isHappyshop, name } = useShop();
  const currentYear = new Date().getFullYear();

  return (
    <div className="hs-store-footer">
      <div className="hs-store-footer__inner">
        <section className="hs-store-footer__brand" aria-labelledby="footer-brand-title">
          <h2 id="footer-brand-title"><ShopBrand /></h2>
          {isHappyshop && <p>
            Những lựa chọn thời trang dễ mặc, bền dáng và đồng hành cùng nhịp
            sống mỗi ngày.
          </p>}
        </section>

        <nav aria-label="Điều hướng chân trang" className="hs-store-footer__nav">
          <h2>Khám phá</h2>
          <ul>
            <li><Link to="/">Trang chủ</Link></li>
            <li><Link to="/products">Sản phẩm</Link></li>
            {isHappyshop && <>
              <li><Link to="/about">Câu chuyện</Link></li>
              <li><Link to="/contact">Liên hệ</Link></li>
            </>}
          </ul>
        </nav>

        {/* A shop has no contact details of its own yet, and those of happyshop would mislead its customers. */}
        {isHappyshop && <section className="hs-store-footer__support" aria-labelledby="footer-support-title">
          <h2 id="footer-support-title">Luôn sẵn sàng hỗ trợ</h2>
          <p>Thứ Hai – Chủ Nhật, 8:00–21:00</p>
          <a href="mailto:support@happyshop.vn">support@happyshop.vn</a>
          <div className="hs-store-footer__socials" aria-label="Mạng xã hội">
            <a
              aria-label="HappyShop trên Facebook"
              href="https://www.facebook.com/phung.2003"
              rel="noreferrer"
              target="_blank"
            >
              <FaFacebookF aria-hidden="true" />
            </a>
            <a
              aria-label="HappyShop trên YouTube"
              href="https://www.youtube.com/@senachill"
              rel="noreferrer"
              target="_blank"
            >
              <FaYoutube aria-hidden="true" />
            </a>
          </div>
        </section>}
      </div>

      <div className="hs-store-footer__legal">
        <p>© {currentYear} {name}. Bản quyền được bảo lưu.</p>
        {isHappyshop && <p>Thời trang được chọn lọc cho những ngày thật vui.</p>}
      </div>
    </div>
  );
};

export default Footer;
