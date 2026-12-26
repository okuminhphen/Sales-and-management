import { Link } from "react-router-dom";

import { orderNeeds, type OrderNeeds } from "../../services/shopOrdersService";
import { FeedbackState, Surface } from "../ui";
import { needView } from "./orderNeeds";
import "../AdminCharts.scss";

/** What waits for the shop, each reason leading to its orders. */
export const OrderNeedsPanel = ({ needs }: { needs: OrderNeeds }) => {
  const waiting = orderNeeds.filter((need) => needs[need] > 0);
  return (
    <Surface as="article" className="hs-chart-panel" elevation="raised">
      <header><div><p>Hôm nay</p><h3>Cần xử lý</h3></div></header>
      {waiting.length === 0
        ? <FeedbackState headingLevel={4} message="Đơn mới, đơn quá hạn và tiền cần hoàn sẽ hiện ở đây." state="empty" title="Không có đơn nào đang chờ" />
        : <ul className="hs-chart-panel__links">{waiting.map((need) => <li key={need}>
            <Link to={`?tab=orders&need=${need}`}><span>{needView[need].label}</span>{" "}<strong>{needs[need]}</strong></Link></li>)}</ul>}
    </Surface>
  );
};
