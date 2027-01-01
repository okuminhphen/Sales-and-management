import { useEffect, useId, useState } from "react";
import { FaArrowUp, FaTimes } from "react-icons/fa";
import { useLoaded } from "../../components/storefront/blocks/useLoaded";
import { Button, IconButton } from "../../components/ui";
import { shopProducts } from "../../services/shopProductService";

type Item = { id: string; label: string };

type OrderedProps = { label: string; options: Item[]; value: string[]; onChange: (value: string[]) => void; add: string; empty: string; max?: number; error?: string };

/** Chosen things in their own order, and a list of what can still be added. */
export function OrderedPicks({ label, options, value, onChange, add, empty, max = Infinity, error }: OrderedProps) {
  const id = useId();
  const rest = options.filter((option) => !value.includes(option.id));
  return <fieldset aria-describedby={error ? id : undefined} className="studio-picks">
    <legend>{label}</legend>
    {value.length === 0 ? <p>{empty}</p> : <Chosen items={value.map((key) => options.find((option) => option.id === key) ?? { id: key, label: "Mục không còn nữa" })} onChange={onChange} />}
    {rest.length > 0 && value.length < max && <label>{add}
      <select onChange={(event) => { if (event.target.value) onChange([...value, event.target.value]); }} value="">
        <option value="">Chọn để thêm</option>
        {rest.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>}
    {error && <p className="hs-form-field__error" id={id} role="alert">{error}</p>}
  </fieldset>;
}

const Chosen = ({ items, onChange }: { items: Item[]; onChange: (value: string[]) => void }) => {
  const ids = items.map(({ id }) => id);
  return <ol>{items.map((item, index) => <li key={item.id}>
    <span>{item.label}</span>
    {index > 0 && <IconButton label={`Đưa ${item.label} lên trước`} size="sm"
      onClick={() => onChange([...ids.slice(0, index - 1), item.id, ids[index - 1], ...ids.slice(index + 1)])}><FaArrowUp /></IconButton>}
    <IconButton label={`Bỏ ${item.label}`} onClick={() => onChange(ids.filter((id) => id !== item.id))} size="sm"><FaTimes /></IconButton>
  </li>)}</ol>;
};

type ProductProps = { storeId: string; label: string; value: string[]; max: number; onChange: (value: string[]) => void; error?: string };

/** Finds products on sale in one shop by name and keeps them in the chosen order. */
export function ProductPicker({ storeId, label, value, max, onChange, error }: ProductProps) {
  const id = useId();
  const shop = `/stores/${encodeURIComponent(storeId)}`;
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const pause = window.setTimeout(() => setAsked(typed.trim()), 300);
    return () => window.clearTimeout(pause);
  }, [typed]);
  const found = useLoaded(asked, (signal) => shopProducts.list({ limit: 8, ...(asked && { q: asked }) }, signal, shop));
  const unknown = value.filter((key) => key && !(key in names));
  const named = useLoaded(unknown.join(), async (signal) => unknown.length ? shopProducts.list(new URLSearchParams(unknown.map((key) => ["id", key])), signal, shop) : null);
  useEffect(() => {
    if (!named.data?.items.length) return;
    setNames((current) => {
      const additions = named.data!.items.filter((item) => !(item.id in current));
      return additions.length ? { ...current, ...Object.fromEntries(additions.map((item) => [item.id, item.name])) } : current;
    });
  }, [named.data]);
  const labelOf = (key: string) => names[key] ?? named.data?.items.find((item) => item.id === key)?.name ?? (named.loading ? "Đang tải…" : named.failed ? "Chưa tải được tên sản phẩm" : "Sản phẩm không còn bán");
  const offers = found.data?.items.filter((item) => !value.includes(item.id)) ?? [];
  const pick = (item: Item) => {
    setNames((current) => ({ ...current, [item.id]: item.label }));
    onChange(max === 1 ? [item.id] : [...value, item.id]);
  };
  return <fieldset aria-describedby={error ? id : undefined} className="studio-picks">
    <legend>{label}</legend>
    {value.some(Boolean) && <Chosen items={value.filter(Boolean).map((key) => ({ id: key, label: labelOf(key) }))} onChange={onChange} />}
    {named.failed && <p role="alert">Chưa tải được tên sản phẩm đã chọn. <Button onClick={named.retry} size="sm" variant="ghost">Thử lại</Button></p>}
    {(max === 1 || value.length < max) && <>
      <label>Tìm sản phẩm
        <input onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
          placeholder="Tên sản phẩm" type="search" value={typed} />
      </label>
      {found.failed ? <p role="alert">Chưa tải được sản phẩm. <Button onClick={found.retry} size="sm" variant="ghost">Thử lại</Button></p>
        : found.loading ? <p>Đang tìm…</p> : offers.length === 0 ? <p>Không có sản phẩm nào để thêm.</p>
        : <ul aria-label="Kết quả tìm">{offers.map(({ id: key, name }) => <li key={key}>
          <button onClick={() => pick({ id: key, label: name })} type="button">+ {name}</button></li>)}</ul>}
    </>}
    {error && <p className="hs-form-field__error" id={id} role="alert">{error}</p>}
  </fieldset>;
}
