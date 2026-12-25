import { Link } from "react-router-dom";

import { useShop } from "../../providers/ShopProvider";
import { useAppSelector } from "../../store/hooks";
import "../StoreContentPage.scss";

const ClosedShopPage = () => {
  const { name } = useShop();
  const userId = useAppSelector((state) => state.user.currentUser?.userId);
  return (
    <section className="hs-content-page hs-content-page__not-found">
      <h1>{name} đang tạm đóng</h1>
      <p className="hs-content-page__lede">Cửa hàng hiện không nhận đơn mới. Nếu đã mua hàng ở đây, bạn vẫn xem được đơn của mình.</p>
      {userId ? <Link className="hs-content-page__primary-link" to={`/orders/user/${userId}`}>Xem đơn đã đặt</Link>
        : <Link className="hs-content-page__primary-link" to="/login">Đăng nhập để xem đơn</Link>}
    </section>
  );
};

export default ClosedShopPage;
