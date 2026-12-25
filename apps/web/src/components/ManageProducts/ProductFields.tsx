import type { FormField } from "../../services/storeProductService";
import { AdminFormField } from "../admin/AdminOperations";
import { Button } from "../ui";
import { GroupProblem } from "./ProductChoices";
import { sizeGuideMeasures } from "../../utils/sizeGuide";
import type { Problems, ProductForm, SizeRow } from "./productForm";

type Props = { fields: readonly FormField[]; required?: boolean; form: ProductForm; problems: Problems; onChange: (next: ProductForm, ...places: string[]) => void };
const MAX_SIZE_ROWS = 30;

function SizeGuide({ form, label, problem, onChange }: { form: ProductForm; label: string; problem?: string; onChange: (rows: SizeRow[]) => void }) {
  const rows = form.sizeGuide;
  const columns = Object.entries({ size: "Cỡ", ...sizeGuideMeasures });
  const next = (form.axes.size ?? form.axes.shoeSize ?? []).find((size) => !rows.some((row) => row.size === size));
  return (
    <fieldset className="hs-product-form__guide">
      <legend>{label}</legend>
      {rows.length > 0 && <div aria-label={label} className="hs-product-form__guide-scroll" role="region" tabIndex={0}>
        <table>
          <thead><tr>{columns.map(([code, name]) => <th key={code} scope="col">{name}{code !== "size" && " (cm)"}</th>)}<th><span className="visually-hidden">Bỏ dòng</span></th></tr></thead>
          <tbody>{rows.map((row, index) => <tr key={index}>
            {columns.map(([code, name]) => <td key={code}><input aria-label={`${name}, dòng ${index + 1}`} inputMode={code === "size" ? undefined : "decimal"}
              onChange={(event) => onChange(rows.map((one, at) => at === index ? { ...one, [code]: event.target.value } : one))} value={row[code] ?? ""} /></td>)}
            <td><Button aria-label={`Bỏ dòng ${index + 1}`} onClick={() => onChange(rows.filter((_, at) => at !== index))} size="sm" variant="ghost">Bỏ</Button></td>
          </tr>)}</tbody>
        </table>
      </div>}
      <GroupProblem>{problem}</GroupProblem>
      <Button disabled={rows.length >= MAX_SIZE_ROWS} onClick={() => onChange([...rows, { size: next ?? "" }])} size="sm" variant="secondary">Thêm một cỡ</Button>
    </fieldset>
  );
}

/** The fields one kind of product asks for, as the server describes them. */
export function ProductFields({ fields, required, form, problems, onChange }: Props) {
  return <>{fields.map((field) => {
    const place = `attributes.${field.code}`;
    if (field.type === "sizeGuide") return <SizeGuide form={form} key={field.code} label={field.label} onChange={(sizeGuide) => onChange({ ...form, sizeGuide }, place)} problem={problems[place]} />;
    return <AdminFormField error={problems[place]} key={field.code} label={field.type === "number" ? `${field.label} (${field.unit})` : field.label} name={field.code} required={required}
      onChange={(event) => onChange({ ...form, attributes: { ...form.attributes, [field.code]: event.target.value } }, place)}
      options={field.type === "choice" ? [{ value: "", label: "Chưa chọn" }, ...Object.entries(field.choices).map(([value, label]) => ({ value, label }))] : undefined}
      type={field.type === "choice" ? "select" : "text"} value={form.attributes[field.code]} />;
  })}</>;
}
