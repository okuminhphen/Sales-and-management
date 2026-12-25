import { useState } from "react";
import { Link } from "react-router-dom";
import { formatV2Money } from "../../../services/database-v2.contract";
import { shopProducts, type Labelled, type ShopProduct } from "../../../services/shopProductService";
import type { BlockOf } from "../../../services/storefrontPage";
import { Button } from "../../ui";
import BlockSection from "./BlockSection";
import { useLoaded } from "./useLoaded";

/** The most the server lists at once. */
const most = 100;
const unknown = "Chưa công bố";
type Offer = { id: string; name: string };
type Fact = Labelled & { value: string };

/** What the shop said about a product: its choices first, then what it is. */
const factsOf = ({ options, specs }: ShopProduct): Fact[] =>
  [...options.map(({ code, label, values }) => ({ code, label, value: values.map((value) => value.label).join(", ") })), ...specs];
const priceOf = ({ minPrice, maxPrice }: ShopProduct) => `${minPrice === maxPrice ? "" : "Từ "}${formatV2Money(minPrice)} ₫`;

const Side = ({ label, offers, value, onChange }: { label: string; offers: Offer[]; value: string; onChange: (id: string) => void }) => (
  <label>{label}
    <select onChange={(event) => onChange(event.target.value)} value={value}>
      {offers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>
);

const Comparison = ({ title, offers }: { title: string; offers: Offer[] }) => {
  const [picked, setPicked] = useState<{ first?: string; second?: string }>({});
  const listed = (id: string | undefined) => offers.find((offer) => offer.id === id);
  const second = listed(picked.second);
  const first = listed(picked.first) ?? offers.find(({ id }) => id !== second?.id)!;
  const other = second ?? offers.find(({ id }) => id !== first.id)!;
  const read = (id: string) => (signal: AbortSignal) => shopProducts.read(id, signal);
  const sides = [{ ...first, ...useLoaded(first.id, read(first.id)) }, { ...other, ...useLoaded(other.id, read(other.id)) }];
  const facts = sides.map(({ data }) => data ? factsOf(data) : []);
  const labels = new Map(facts.flat().map(({ code, label }) => [code, label]));
  const cells = (of: (product: ShopProduct, side: number) => string) => sides.map(({ id, data }, side) =>
    <td key={id}>{data ? of(data, side) : "–"}</td>);

  return <>
    <div className="hs-block-compare__sides">
      <Side label="Sản phẩm thứ nhất" offers={offers.filter(({ id }) => id !== other.id)} onChange={(id) => setPicked({ first: id, second: other.id })} value={first.id} />
      <Side label="Sản phẩm thứ hai" offers={offers.filter(({ id }) => id !== first.id)} onChange={(id) => setPicked({ first: first.id, second: id })} value={other.id} />
    </div>
    <table aria-busy={sides.some(({ loading }) => loading)} aria-label={title} className="hs-block-compare">
      <thead><tr><td />{sides.map(({ id, name, failed, retry }) => <th key={id} scope="col">
        <Link to={`/product/${id}`}>{name}</Link>
        {failed && <Button aria-label={`Tải lại: ${name}`} onClick={retry} size="sm" variant="secondary">Tải lại</Button>}
      </th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">Giá</th>{cells(priceOf)}</tr>
        <tr><th scope="row">Tình trạng</th>{cells(({ variants }) => variants.some(({ inStock }) => inStock) ? "Còn hàng" : "Hết hàng")}</tr>
        {[...labels].map(([code, label]) => <tr key={code}><th scope="row">{label}</th>
          {cells((_product, side) => facts[side].find((fact) => fact.code === code)?.value ?? unknown)}</tr>)}
      </tbody>
    </table>
  </>;
};

/** Two products of one kind next to each other. It needs two to be worth showing. */
const CompareBlock = ({ block: { title, productKind } }: { block: BlockOf<"compare"> }) => {
  const { data, failed, loading, retry } = useLoaded(productKind, (signal) => shopProducts.list({ productKind, sort: "name_asc", limit: most }, signal));
  if (data && data.items.length < 2) return null;
  return (
    <BlockSection loading={loading} name="compare" retry={failed ? retry : undefined} title={title}>
      {data ? <Comparison key={productKind} offers={data.items} title={title} /> : <p className="hs-block__waiting">Đang tải sản phẩm…</p>}
      {data && data.totalItems > data.items.length && <p className="hs-block-compare__more">Đang cho chọn trong {data.items.length} sản phẩm đầu, xếp theo tên.</p>}
    </BlockSection>
  );
};

export default CompareBlock;
