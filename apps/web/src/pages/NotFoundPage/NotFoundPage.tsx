import { FaArrowLeft } from "react-icons/fa";
import { Link } from "react-router-dom";

import "../StoreContentPage.scss";

const NotFoundPage = () => (
  <section className="hs-content-page hs-content-page__not-found">
    <p className="hs-content-page__error-code">404</p>
    <p className="hs-content-page__eyebrow">Trang đã đi lạc</p>
    <h1>Không tìm thấy trang</h1>
    <p className="hs-content-page__lede">
      Liên kết có thể đã thay đổi hoặc nội dung không còn tồn tại.
    </p>
    <Link className="hs-content-page__primary-link" to="/">
      <FaArrowLeft aria-hidden="true" /> Về trang chủ
    </Link>
  </section>
);

export default NotFoundPage;
