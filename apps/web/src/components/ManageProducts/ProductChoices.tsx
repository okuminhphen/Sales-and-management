import { useId, useRef, useState } from "react";
import { FaTimes } from "react-icons/fa";
import type { FormField, KindForm, StoreProduct, StoreSku } from "../../services/storeProductService";
import { AdminFormField } from "../admin/AdminOperations";
import { Button } from "../ui";
import { addValue, choiceText, keyOf, skuRows, type Problems, type ProductForm, type SkuInput, type SkuRow } from "./productForm";

type Change = (next: ProductForm, ...places: string[]) => void;
type Props = { form: ProductForm; kind: KindForm; maxVariants: number; problems: Problems; product?: StoreProduct; onChange: Change;
  onStock: (sku: StoreSku, label: string) => void };

/** A message that belongs to a group of fields. It takes the focus when no single field is wrong. */
export function GroupProblem({ children }: { children?: string }) {
  return children ? <p className="hs-admin-form-field__error" data-problem role="alert" tabIndex={-1}>{children}</p> : null;
}
const available = (sku: StoreSku) => sku.stock.reduce((total, branch) => total + branch.available, 0);

function AxisValues({ axis, form, kind, locked, maxVariants, onChange, problem, usedCodes }: Omit<Props, "problems" | "onStock" | "product"> & {
  axis: FormField; locked: boolean; problem?: string; usedCodes: ReadonlySet<string> }) {
  const [typed, setTyped] = useState("");
  const [refusal, setRefusal] = useState<string>();
  const input = useRef<HTMLInputElement & HTMLSelectElement>(null);
  const errorId = useId();
  const values = form.axes[axis.code] ?? [];
  const places = [`options.${axis.code}`, "options", "variants"];
  const add = (value: string) => {
    const next = addValue(form, kind, axis, value, maxVariants);
    if (typeof next === "string") return setRefusal(next);
    setRefusal(undefined); setTyped("");
    onChange(next, ...places);
  };
  const remove = (value: string) => {
    onChange({ ...form, axes: { ...form.axes, [axis.code]: values.filter((one) => one !== value) } }, ...places);
    input.current?.focus();
  };
  const message = refusal ?? problem;
  const shared = { ref: input, "aria-label": `Thêm ${axis.label}`, "aria-invalid": message ? true : undefined, "aria-describedby": message ? errorId : undefined };
  return (
    <fieldset className="hs-product-form__axis">
      <legend>{axis.label}{axis.type === "number" && ` (${axis.unit})`}</legend>
      {values.length > 0 && <ul>
        {values.map((value) => <li key={value}>
          <span>{choiceText(axis, value)}</span>
          {!(locked && usedCodes.has(value)) && <button aria-label={`Bỏ ${axis.label} ${choiceText(axis, value)}`} onClick={() => remove(value)} type="button"><FaTimes aria-hidden="true" /></button>}
        </li>)}
      </ul>}
      <div className="hs-product-form__add">
        {axis.type === "choice"
          ? <select {...shared} onChange={(event) => { if (event.target.value) add(event.target.value); }} value="">
            <option value="">Chọn để thêm</option>
            {Object.entries(axis.choices).filter(([code]) => !values.includes(code)).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
          : <>
            <input {...shared} inputMode={axis.type === "number" ? "decimal" : undefined} onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(typed); } }} value={typed} />
            <Button onClick={() => add(typed)} variant="secondary">Thêm</Button>
          </>}
      </div>
      {message && <p className="hs-admin-form-field__error" id={errorId} role="alert">{message}</p>}
    </fieldset>
  );
}

function SkuLine({ row, saved, problems, basePrice, onStock, onChange }: { row: SkuRow; saved?: StoreSku; problems: Problems; basePrice: string;
  onStock: Props["onStock"]; onChange: (input: Partial<SkuInput>, place: string) => void }) {
  const label = row.label || "Sản phẩm";
  return (
    <li aria-label={label} className={`hs-product-form__sku${row.offered ? "" : " is-off"}`} role="group">
      <label className="hs-product-form__offer">
        <input checked={row.offered} onChange={(event) => onChange({ offered: event.target.checked }, "variants")} type="checkbox" />
        <span><span className="visually-hidden">Bán </span><strong>{label}</strong></span>
      </label>
      <AdminFormField disabled={!row.offered} error={problems[`sku:${row.key}`]} label="Mã SKU" name={`sku-${row.key}`}
        onChange={(event) => onChange({ sku: event.target.value }, `sku:${row.key}`)} value={row.sku} />
      <AdminFormField disabled={!row.offered} error={problems[`price:${row.key}`]} label="Giá riêng" name={`price-${row.key}`}
        onChange={(event) => onChange({ price: event.target.value }, `price:${row.key}`)} placeholder={basePrice || "Theo giá bán"} value={row.price} />
      <div className="hs-product-form__stock">
        {saved ? <><span>Có thể bán {available(saved)}</span>
          <Button aria-label={`Sửa tồn ${label}`} onClick={() => onStock(saved, label)} size="sm" variant="secondary">Sửa tồn</Button></>
          : <span>Lưu trước khi nhập tồn</span>}
      </div>
    </li>
  );
}

/** The choices of a customer, and one line for every SKU they make. */
export function ProductChoices({ form, kind, maxVariants, problems, product, onChange, onStock }: Props) {
  const locked = product?.optionsLocked ?? false;
  const rows = skuRows(form, kind);
  const saved = new Map(product?.variants.map((sku) => [keyOf(sku.choices), sku]));
  const retired = product?.retired.filter((sku) => available(sku) > 0) ?? [];
  const usedIn = (axis: string) => new Set(product?.options.find((option) => option.axis === axis)?.values.map(String));
  const axes = locked ? kind.axes.filter(({ code }) => product!.options.some(({ axis }) => axis === code)) : kind.axes;
  const describe = (sku: StoreSku) => kind.axes.filter(({ code }) => code in sku.choices).map((axis) => choiceText(axis, String(sku.choices[axis.code]))).join(" · ") || sku.sku;
  const edit = (row: SkuRow) => (input: Partial<SkuInput>, place: string) => onChange({ ...form, skus: { ...form.skus,
    // The suggested code follows the name until it is edited, so only what was typed is kept.
    [row.key]: { sku: form.skus[row.key]?.sku, price: row.price, offered: row.offered, ...input } } }, place);
  return (
    <section aria-labelledby="product-choices" className="hs-product-form__section">
      <h2 id="product-choices">Lựa chọn và SKU</h2>
      <p>{locked
        ? "Sản phẩm đã có tồn hoặc đơn nên giữ nguyên bộ lựa chọn. Bạn vẫn thêm được giá trị mới, hoặc bỏ chọn phân loại không bán nữa."
        : "Thêm giá trị nếu khách phải chọn trước khi mua. Bỏ trống khi sản phẩm chỉ có một loại."}</p>
      {axes.length > 0 && <div className="hs-product-form__axes">
        {axes.map((axis) => <AxisValues axis={axis} form={form} key={axis.code} kind={kind} locked={locked} maxVariants={maxVariants} onChange={onChange}
          problem={problems[`options.${axis.code}`]} usedCodes={usedIn(axis.code)} />)}
      </div>}
      <GroupProblem>{problems.options ?? problems.variants}</GroupProblem>
      <ul className="hs-product-form__skus">
        {rows.map((row) => <SkuLine basePrice={form.price} key={row.key} onChange={edit(row)} onStock={onStock} problems={problems} row={row} saved={saved.get(row.key)} />)}
      </ul>
      {retired.length > 0 && <p>Đã ngừng bán nhưng còn tồn: {retired.map((sku) => `${describe(sku)} (${available(sku)})`).join(", ")}.</p>}
    </section>
  );
}
