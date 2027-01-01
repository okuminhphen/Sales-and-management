import { type KeyboardEvent, useId, useState } from "react";

import type { ShopFilters } from "../../services/shopProductService";
import { moneyText, readMoney } from "../../utils/money";
import { isChosen, numberText, readNumber, toggled } from "./productQuery";

type Change = (changes: Record<string, string | string[]>) => void;
const shownAtFirst = 8;

/** Text until the customer leaves the field or presses Enter, a filter after that. */
const NumberFilter = ({ label, hint, value, read, show, onChange }: {
  label: string; hint?: string; value: string; read: (typed: string) => string | null; show: (value: string) => string; onChange: (value: string) => void;
}) => {
  const id = useId();
  const [typed, setTyped] = useState(show(value));
  const [wrong, setWrong] = useState(false);
  const [shown, setShown] = useState(value);
  // While rendering and not in an effect, which would also run after the first render and wipe what was typed until then.
  if (shown !== value) { setShown(value); setTyped(show(value)); setWrong(false); }
  const commit = () => {
    const next = typed.trim() ? read(typed) : "";
    setWrong(next === null);
    if (next !== null && next !== value) onChange(next);
  };
  return (
    <>
    <label className="hs-product-filters__number" htmlFor={id}>
      {label}
      <input aria-describedby={wrong ? `${id}-problem` : undefined} aria-invalid={wrong || undefined} id={id} inputMode="decimal" onBlur={commit}
        onChange={(event) => setTyped(event.target.value)} onKeyDown={(event: KeyboardEvent) => { if (event.key === "Enter") commit(); }}
        placeholder={hint} type="text" value={typed} />
    </label>
    {wrong && <small id={`${id}-problem`}>Nhập một số.</small>}
    </>
  );
};

const MatchFilter = ({ filter, params, onChange }: {
  filter: Extract<ShopFilters["filters"][number], { how: "match" }>; params: URLSearchParams; onChange: Change;
}) => {
  const [all, setAll] = useState(false);
  const { code, label, values } = filter;
  const shown = values.filter((value, index) => all || index < shownAtFirst || isChosen(params, code, value.code));
  return (
    <fieldset>
      <legend>{label}</legend>
      {shown.map((value) => (
        <label className="hs-product-filters__value" key={value.code}>
          <input checked={isChosen(params, code, value.code)} onChange={() => onChange({ [code]: toggled(params, code, value.code) })} type="checkbox" />
          {value.label}
        </label>
      ))}
      {!all && values.length > shownAtFirst && <button onClick={() => setAll(true)} type="button">Xem thêm {label}</button>}
    </fieldset>
  );
};

const ProductFilters = ({ data, params, onChange }: { data: ShopFilters; params: URLSearchParams; onChange: Change }) => {
  const price = (name: "minPrice" | "maxPrice", label: string) => {
    const edge = data[name];
    return <NumberFilter hint={edge ? moneyText(edge) : undefined} label={label} onChange={(value) => onChange({ [name]: value })}
      read={readMoney} show={moneyText} value={params.get(name) ?? ""} />;
  };
  return (
    <div className="hs-product-filters">
      <label className="hs-product-filters__value">
        <input checked={params.get("inStock") === "true"} onChange={(event) => onChange({ inStock: event.target.checked ? "true" : "" })} type="checkbox" />
        Chỉ hiện hàng còn
      </label>
      <div className="hs-product-filters__prices">{price("minPrice", "Giá từ (₫)")}{price("maxPrice", "Giá đến (₫)")}</div>
      {data.filters.map((filter) => filter.how === "match"
        ? <MatchFilter filter={filter} key={filter.code} onChange={onChange} params={params} />
        : <NumberFilter hint={numberText(String(filter.max))} key={filter.code} label={`${filter.label} tối đa (${filter.unit})`}
            onChange={(value) => onChange({ [filter.code]: value })} read={readNumber} show={numberText} value={params.get(filter.code) ?? ""} />)}
    </div>
  );
};

export default ProductFilters;
