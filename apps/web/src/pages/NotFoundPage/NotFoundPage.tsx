import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

import { MotionReveal, TextRoll } from "../../components/motion";
import "../StoreContentPage.scss";

const NotFoundPage = () => (
  <section className="hs-content-page hs-content-page__not-found">
    <MotionReveal>
      <p className="hs-content-page__error-code">404</p>
      <p className="hs-content-page__eyebrow">Đường dẫn không tồn tại</p>
      <h1>Không tìm thấy trang</h1>
      <p className="hs-content-page__lede">
        Liên kết có thể đã thay đổi hoặc nội dung không còn tồn tại.
      </p>
      <Link className="hs-content-page__primary-link" to="/">
        <ArrowLeft aria-hidden="true" size={16} />
        <TextRoll text="Về trang chủ" />
      </Link>
    </MotionReveal>
  </section>
);

export default NotFoundPage;
