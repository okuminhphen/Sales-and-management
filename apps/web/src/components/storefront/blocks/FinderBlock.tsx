import { type FormEvent, useId, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { shopProducts, type ShopFilter } from "../../../services/shopProductService";
import type { BlockOf } from "../../../services/storefrontPage";
import { numberText, readNumber } from "../../ProductsPage/productQuery";
import { Button } from "../../ui";
import BlockSection from "./BlockSection";
import { useLoaded } from "./useLoaded";

const shown = 12;

/** "How much room do you have?" The answer is the widest thing that fits. */
const Room = ({ filter, to }: { filter: Extract<ShopFilter, { how: "atMost" }>; to: (value: string) => string }) => {
  const id = useId();
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const find = (event: FormEvent) => {
    event.preventDefault();
    const value = readNumber(typed);
    setWrong(value === null);
    if (value !== null) navigate(to(value));
  };
  return (
    <form noValidate onSubmit={find}>
      <label htmlFor={id}>{filter.label} tối đa ({filter.unit})</label>
      <div className="hs-block__field">
        <input aria-describedby={wrong ? `${id}-problem` : undefined} aria-invalid={wrong || undefined} id={id} inputMode="decimal"
          onChange={(event) => setTyped(event.target.value)} placeholder={numberText(String(filter.max))} type="text" value={typed} />
        <Button size="lg" type="submit">Tìm</Button>
      </div>
      {wrong && <p className="hs-block__problem" id={`${id}-problem`}>Nhập một số, ví dụ {numberText(String(filter.max))}.</p>}
    </form>
  );
};

/** One question that leads to the list with its filter already set. */
const FinderBlock = ({ block: { title, field, categoryId } }: { block: BlockOf<"finder"> }) => {
  const { data, failed, loading, retry } = useLoaded(`${categoryId}:${field}`, (signal) => shopProducts.filters(categoryId ?? "", signal));
  const inGroup = categoryId ? { category: categoryId } : undefined;
  const to = (value: string) => `/products?${new URLSearchParams({ ...inGroup, [field]: value })}`;
  const filter = data?.filters.find(({ code }) => code === field);
  if (data && !filter) return null;
  return (
    <BlockSection loading={loading} name="finder" retry={failed ? retry : undefined} title={title}>
      {filter?.how === "atMost" && <Room filter={filter} to={to} />}
      {filter?.how === "match" && <ul className="hs-block-groups hs-block-groups--chips">
        {filter.values.slice(0, shown).map(({ code, label }) => (
          <li key={code}><Link aria-label={`${filter.label} ${label}`} to={to(code)}>{label}</Link></li>
        ))}
        {filter.values.length > shown && <li><Link to={inGroup ? `/products?${new URLSearchParams(inGroup)}` : "/products"}>Xem tất cả</Link></li>}
      </ul>}
    </BlockSection>
  );
};

export default FinderBlock;
