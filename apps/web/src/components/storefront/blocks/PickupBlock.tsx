import { getPickupBranches } from "../../../services/branchService";
import type { BlockOf } from "../../../services/storefrontPage";
import PickupPlaces from "../PickupPlaces/PickupPlaces";
import BlockSection from "./BlockSection";
import { useLoaded } from "./useLoaded";

/** Where goods can be collected. A shop without such a place says nothing here. */
const PickupBlock = ({ block: { title } }: { block: BlockOf<"pickup"> }) => {
  const { data, failed, loading, retry } = useLoaded("pickup", () => getPickupBranches());
  if (data?.length === 0) return null;
  return (
    <BlockSection loading={loading} name="pickup" retry={failed ? retry : undefined} title={title}>
      {data && <PickupPlaces places={data} />}
    </BlockSection>
  );
};

export default PickupBlock;
