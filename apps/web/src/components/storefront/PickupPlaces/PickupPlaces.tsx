import type { PickupBranchDto } from "../../../types/organization";
import "./PickupPlaces.scss";

/** Branches a customer can collect from. */
const PickupPlaces = ({ places }: { places: readonly PickupBranchDto[] }) => (
  <ul className="hs-pickup-places">
    {places.map(({ id, name, address }) => <li key={id}><strong>{name}</strong>{address && <span>{address}</span>}</li>)}
  </ul>
);

export default PickupPlaces;
