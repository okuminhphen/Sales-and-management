import { useShop } from "../../../providers/ShopProvider";

/** The wordmark of happyshop, or the name its owner gave another shop. */
const ShopBrand = () => {
  const { isHappyshop, name } = useShop();
  return isHappyshop ? <><span>Happy</span>Shop</> : <bdi>{name}</bdi>;
};

export default ShopBrand;
