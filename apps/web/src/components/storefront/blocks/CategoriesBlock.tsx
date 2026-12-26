import { Link } from "react-router-dom";
import { getProductCategories } from "../../../services/productService";
import { shopProducts } from "../../../services/shopProductService";
import type { BlockOf } from "../../../services/storefrontPage";
import { countsWithChildren } from "../../ProductsPage/productQuery";
import BlockSection from "./BlockSection";
import { useLoaded } from "./useLoaded";

/** Ways into the shop. A group without goods on sale is left out, because it would lead to an empty page. */
const CategoriesBlock = ({ block: { title, style, categoryIds } }: { block: BlockOf<"categories"> }) => {
  const { data, failed, loading, retry } = useLoaded("groups", async (signal) => {
    const [all, { categories }] = await Promise.all([getProductCategories(signal), shopProducts.filters("", signal)]);
    return { all, counts: countsWithChildren(all, categories) };
  });
  const all = data?.all ?? [];
  const wanted = categoryIds ? categoryIds.flatMap((id) => all.filter((group) => group.id === id)) : all.filter(({ parentId }) => !parentId);
  const groups = wanted.filter(({ id }) => data?.counts.get(id));
  if (data && groups.length === 0) return null;
  return (
    <BlockSection loading={loading} name="categories" retry={failed ? retry : undefined} title={title}>
      <ul className={`hs-block-groups hs-block-groups--${style}`}>
        {groups.map(({ id, name }) => (
          <li key={id}><Link to={`/products?category=${id}`}><strong>{name}</strong>{" "}<small>{data?.counts.get(id)} sản phẩm</small></Link></li>
        ))}
      </ul>
    </BlockSection>
  );
};

export default CategoriesBlock;
