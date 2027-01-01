import { useId, type ReactNode } from "react";
import { useLoaded } from "../../components/storefront/blocks/useLoaded";
import FormField from "../../components/storefront/FormField";
import type { ProductCategoryOption } from "../../services/productService";
import { shopProducts } from "../../services/shopProductService";
import type { StoreDraft } from "../../services/storeStudio";
import type { BlockOf, StorefrontBlock } from "../../services/storefrontPage";
import { PhotoField } from "./ShopPhotos";
import { OrderedPicks, ProductPicker } from "./GoodsPicker";
import { maxPicked, problemAt, productSources, withSource, type Problem } from "./pageEditing";

type Props<T extends StorefrontBlock = StorefrontBlock> = {
  block: T; index: number; draft: StoreDraft; groups: ProductCategoryOption[]; problems: Problem[]; onChange: (block: StorefrontBlock) => void;
};

export function Choice<T extends string>({ label, value, options, onChange, error }: {
  label: string; value: T; options: Record<string, string>; onChange: (value: T) => void; error?: string;
}) {
  const id = useId();
  return <div className="studio-field"><label>{label}
    <select aria-describedby={error ? id : undefined} aria-invalid={error ? true : undefined} onChange={(event) => onChange(event.target.value as T)} value={value}>
      {!(value in options) && <option value={value}>{value ? "Mục không còn nữa" : "Hãy chọn"}</option>}
      {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>{error && <p className="hs-form-field__error" id={id} role="alert">{error}</p>}</div>;
}

function Words({ label, value, rows, onChange, error }: { label: string; value: string; rows: number; onChange: (value: string) => void; error?: string }) {
  const id = useId();
  return <div className="studio-field"><label>{label}
    <textarea aria-describedby={error ? id : undefined} aria-invalid={error ? true : undefined} onChange={(event) => onChange(event.target.value)} rows={rows} value={value} />
  </label>{error && <p className="hs-form-field__error" id={id} role="alert">{error}</p>}</div>;
}

/** Ids stay in the order of the list, which an object with number-like keys would not keep. */
const groupOptions = (groups: ProductCategoryOption[]) => groups.map(({ id, name, parentId }) => {
  const parent = groups.find((group) => group.id === parentId);
  return { id, label: parent ? `${parent.name} › ${name}` : name };
});

const GroupChoice = ({ groups, value, onChange, error }: { groups: ProductCategoryOption[]; value: string; onChange: (id: string) => void; error?: string }) => (
  <Choice error={error} label="Nhóm hàng" onChange={onChange} options={Object.fromEntries(groupOptions(groups).map(({ id, label }) => [id, label]))} value={value} />
);

const HeroFields = ({ block, index, draft, groups, problems, onChange }: Props<BlockOf<"hero">>) => {
  const { action } = block;
  const say = (field: string) => problemAt(problems, "home", index, "action", field);
  const label = action?.label ?? "Xem sản phẩm";
  return <>
    <Words error={problemAt(problems, "home", index, "text")} label="Lời giới thiệu ngắn (không bắt buộc)" onChange={(text) => onChange({ ...block, text })} rows={2} value={block.text ?? ""} />
    <Choice label="Kiểu trình bày" onChange={(style) => { const { imageAssetId: _id, imageAlt: _alt, ...bare } = block; onChange(style === "plain" ? { ...bare, style } : { ...block, style }); }} options={{ photo: "Có ảnh", plain: "Chỉ có chữ" }} value={block.style} />
    <Choice label="Nút bấm dẫn tới" onChange={(to) => onChange({ ...block, action: to === "category" ? { label, to, categoryId: "" }
      : to === "product" ? { label, to, productId: "" } : { label, to: "products" } })}
      options={{ products: "Tất cả sản phẩm", category: "Một nhóm hàng", product: "Một sản phẩm" }} value={action?.to ?? "products"} />
    <FormField error={say("label")} label="Chữ trên nút" maxLength={40} onChange={(event) =>
      onChange({ ...block, action: { ...(action ?? { to: "products" }), label: event.target.value } })} value={label} />
    {action?.to === "category" && <GroupChoice error={say("categoryId")} groups={groups} onChange={(categoryId) => onChange({ ...block, action: { ...action, categoryId } })} value={action.categoryId} />}
    {action?.to === "product" && <ProductPicker error={say("productId")} label="Sản phẩm của nút" max={1} storeId={draft.storeId}
      onChange={([productId = ""]) => onChange({ ...block, action: { ...action, productId } })} value={[action.productId]} />}
  </>;
};

const CategoriesFields = ({ block, index, groups, problems, onChange }: Props<BlockOf<"categories">>) => <>
  <Choice label="Kiểu trình bày" onChange={(style) => onChange({ ...block, style })} options={{ tiles: "Ô lớn", chips: "Nhãn gọn" }} value={block.style} />
  <OrderedPicks add="Thêm nhóm hàng" empty="Đang hiện mọi nhóm chính của cửa hàng." error={problemAt(problems, "home", index, "categoryIds")} label="Nhóm hàng hiện ra"
    max={maxPicked} onChange={(ids) => { const { categoryIds: _all, ...rest } = block; onChange(ids.length ? { ...rest, categoryIds: ids } : rest); }}
    options={groupOptions(groups)} value={block.categoryIds ?? []} />
</>;

const ProductsFields = ({ block, index, draft, groups, problems, onChange }: Props<BlockOf<"products">>) => {
  const say = (field: string) => problemAt(problems, "home", index, field);
  return <>
    <Choice label="Lấy sản phẩm từ" onChange={(source) => onChange(withSource(block, source))} options={productSources} value={block.source} />
    {block.source === "category" && <GroupChoice error={say("categoryId")} groups={groups} onChange={(categoryId) => onChange({ ...block, categoryId })} value={block.categoryId} />}
    {block.source === "picked"
      ? <ProductPicker error={say("productIds")} label="Sản phẩm đã chọn" max={maxPicked} onChange={(productIds) => onChange({ ...block, productIds })} storeId={draft.storeId} value={block.productIds} />
      : <Choice label="Số sản phẩm" onChange={(limit) => onChange({ ...block, limit: Number(limit) })} options={{ 4: "4", 8: "8", 12: "12" }} value={String(block.limit)} />}
  </>;
};

const codes = (items: StoreDraft["fields"]) => Object.fromEntries(items.map(({ code, label }) => [code, label]));

const FinderFields = ({ block, index, draft, groups, problems, onChange }: Props<BlockOf<"finder">>) => {
  const { categoryId } = block;
  // Inside one group only what its goods can be found by is worth offering.
  const { data } = useLoaded(categoryId ?? "", async (signal) => categoryId ? shopProducts.filters(categoryId, signal, `/stores/${encodeURIComponent(draft.storeId)}`) : null);
  const useful = !data || data.filters.some(({ code }) => code === block.field);
  return <>
    {categoryId !== undefined && <GroupChoice error={problemAt(problems, "home", index, "categoryId")} groups={groups} onChange={(id) => onChange({ ...block, categoryId: id })} value={categoryId} />}
    <Choice error={useful ? problemAt(problems, "home", index, "field") : "Hàng đang bán trong nhóm chưa có thông tin này, nên khối sẽ không hiện."} label="Khách tìm theo"
      onChange={(field) => onChange({ ...block, field })} options={codes(data?.filters.length ? data.filters : draft.fields)} value={block.field} />
  </>;
};

/** The fields of one block after its title. */
export function BlockFields(props: Props) {
  const { block, index, draft, problems, onChange } = props;
  const rest = (): ReactNode => {
    switch (block.type) {
      case "hero": return <HeroFields {...props} block={block} />;
      case "categories": return <CategoriesFields {...props} block={block} />;
      case "products": return <ProductsFields {...props} block={block} />;
      case "finder": return <FinderFields {...props} block={block} />;
      case "compare": return <Choice error={problemAt(problems, "home", index, "productKind")} label="Loại hàng" onChange={(productKind) => onChange({ ...block, productKind })} options={codes(draft.kinds)} value={block.productKind} />;
      case "story": return <Words error={problemAt(problems, "home", index, "text")} label="Nội dung" onChange={(text) => onChange({ ...block, text })} rows={5} value={block.text} />;
      default: return null;
    }
  };
  return <>
    <FormField error={problemAt(problems, "home", index, "title")} label="Tiêu đề" maxLength={100}
      onChange={(event) => onChange({ ...block, title: event.target.value })} value={block.title} />
    {rest()}
    {(block.type === "story" || (block.type === "hero" && block.style === "photo")) &&
      <PhotoField block={block} error={problemAt(problems, "home", index, "imageAssetId") ?? problemAt(problems, "home", index, "imageAlt")} onChange={onChange} />}
  </>;
}
