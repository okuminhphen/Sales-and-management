import { useId } from "react";
import { getPickupBranches } from "../../services/branchService";
import { Button } from "../ui";
import PickupPlaces from "../storefront/PickupPlaces/PickupPlaces";
import { useLoaded } from "../storefront/blocks/useLoaded";

/** Goods too big to carry: who moves them and where they are, before somebody orders. */
const CollectNote = () => {
  const id = useId();
  const { data, failed, retry } = useLoaded("pickup", () => getPickupBranches());
  return (
    <section aria-labelledby={id} className="hs-product-detail__collect">
      <h2 id={id}>Nhận hàng</h2>
      <p>Bạn tự bố trí vận chuyển từ điểm nhận.</p>
      {data && data.length > 0 && <PickupPlaces places={data} />}
      {data?.length === 0 && <p>Cửa hàng chưa mở điểm nhận nào.</p>}
      {failed && <p>Chưa tải được điểm nhận. <Button aria-label="Tải lại điểm nhận" onClick={retry} size="sm" variant="ghost">Tải lại</Button></p>}
    </section>
  );
};

export default CollectNote;
