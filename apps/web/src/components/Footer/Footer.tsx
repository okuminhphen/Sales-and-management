import { ShoppingBag } from "lucide-react";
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
          <div className="hs-store-footer__logo-row">
            <span aria-hidden="true" className="hs-store-footer__mark"><ShoppingBag size={18} /></span>
            <h2 id="footer-brand-title"><ShopBrand /></h2>
          </div>
          {isHappyshop && <p>
            Xem sản phẩm thời trang, đặt hàng trực tuyến và chọn điểm nhận tại cửa hàng.
          </p>}
        </section>

        <nav aria-label="Điều hướng chân trang" className="hs-store-footer__nav">
          <h2>Liên kết nhanh</h2>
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
          <h2 id="footer-support-title">Liên hệ hỗ trợ</h2>
          <p>Thứ Hai – Chủ Nhật, 8:00–21:00</p>
          <a href="mailto:support@happyshop.vn">support@happyshop.vn</a>
          <p className="hs-store-footer__phone">(028) 7300 0888</p>
        </section>}

        {isHappyshop && <section className="hs-store-footer__payments" aria-label="Kết nối và thanh toán">
          <h2>Theo dõi & Thanh toán</h2>
          <div className="hs-store-footer__socials" aria-label="Mạng xã hội">
            <a
              aria-label={name + " trên Facebook"}
              href="https://www.facebook.com/phung.2003"
              rel="noreferrer"
              target="_blank"
            >
              <FaFacebookF aria-hidden="true" />
            </a>
            <a
              aria-label={name + " trên YouTube"}
              href="https://www.youtube.com/@senachill"
              rel="noreferrer"
              target="_blank"
            >
              <FaYoutube aria-hidden="true" />
            </a>
          </div>
          <div aria-label="Phương thức thanh toán" className="hs-store-footer__badges">
            <span>VNPay</span>
            <span>Tiền mặt tại quầy</span>
          </div>
        </section>}
      </div>

      <div className="hs-store-footer__legal">
        <p>© {currentYear} {name}. Bản quyền được bảo lưu.</p>
        {isHappyshop && <p>Mặc đẹp theo cách của bạn.</p>}
      </div>
    </div>
  );
};

export default Footer;
