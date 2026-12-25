import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { ProductStatus, StoreSku } from "../../services/storeProductService";
import { AdminFormField, AdminPageHeader } from "../admin/AdminOperations";
import { Button, FeedbackState } from "../ui";
import { GroupProblem, ProductChoices } from "./ProductChoices";
import { ProductFields } from "./ProductFields";
import { ProductPictures } from "./ProductPictures";
import { StockDialog } from "./StockDialog";
import { skuRows, withKind, type ProductForm } from "./productForm";
import { useProductEditor, type ProductEditorState } from "./useProductEditor";

export type CategoryChoices = { list?: { id: string; label: string }[]; failed: boolean; retry: () => void };
type Props = { id: string; accountId?: string; categories: CategoryChoices; onCreated: (id: string) => void; onClose: () => void };

/** What each button saves the product as. The first one is the usual next step. */
const actions: Record<ProductStatus, { label: string; status: ProductStatus }[]> = {
  draft: [{ label: "Đăng bán", status: "active" }, { label: "Lưu nháp", status: "draft" }],
  active: [{ label: "Lưu thay đổi", status: "active" }, { label: "Ngừng bán", status: "inactive" }],
  inactive: [{ label: "Lưu thay đổi", status: "inactive" }, { label: "Bán lại", status: "active" }],
};

/** Problems that no field on the screen shows. */
const elsewhere = ({ problems, form, kind }: ProductEditorState): string[] => {
  const rows = form && kind ? skuRows(form, kind) : [];
  const shown = new Set(["name", "description", "categoryId", "productKind", "basePrice", "options", "variants",
    ...[...kind?.required ?? [], ...kind?.optional ?? []].map(({ code }) => `attributes.${code}`), ...(kind?.axes ?? []).map(({ code }) => `options.${code}`),
    ...rows.flatMap(({ key }) => [`sku:${key}`, `price:${key}`])]);
  return Object.entries(problems).filter(([place]) => !shown.has(place)).map(([place, text]) => `${place}: ${text}`);
};

function About({ editor, form, categories }: { editor: ProductEditorState; form: ProductForm; categories: CategoryChoices }) {
  const { problems, schema, schemaFailure, kind, change } = editor;
  const missing = form.categoryId && categories.list && !categories.list.some(({ id }) => id === form.categoryId);
  return (
    <section aria-labelledby="product-about" className="hs-product-form__section">
      <h2 id="product-about">Thông tin chung</h2>
      <div className="hs-product-form__fields">
        <AdminFormField error={problems.categoryId} label="Danh mục" name="categoryId" required type="select" value={form.categoryId}
          onChange={(event) => change({ ...form, categoryId: event.target.value }, "categoryId", "productKind")}
          options={[{ value: "", label: categories.list ? "Chọn danh mục" : "Đang tải…" }, ...(missing ? [{ value: form.categoryId, label: "Danh mục hiện tại" }] : []),
            ...(categories.list ?? []).map(({ id, label }) => ({ value: id, label }))]} />
        <AdminFormField disabled={!schema} error={problems.productKind} label="Loại hàng" name="productKind" required type="select" value={form.kind}
          helperText={form.categoryId ? undefined : "Chọn danh mục trước."}
          onChange={(event) => change(withKind(form, schema?.kinds.find(({ code }) => code === event.target.value)), "productKind")}
          options={[{ value: "", label: form.categoryId && !schema && !schemaFailure ? "Đang tải…" : "Chọn loại hàng" }, ...(schema?.kinds ?? []).map(({ code, label }) => ({ value: code, label }))]} />
        <AdminFormField error={problems.name} label="Tên sản phẩm" name="name" onChange={(event) => change({ ...form, name: event.target.value }, "name")} required value={form.name} />
        <AdminFormField error={problems.basePrice} helperText="Bằng đồng, ví dụ 490.000." label="Giá bán" name="basePrice"
          onChange={(event) => change({ ...form, price: event.target.value }, "basePrice")} required value={form.price} />
        {kind && <ProductFields fields={kind.required} form={form} onChange={change} problems={problems} required />}
      </div>
      {categories.failed && <p className="hs-product-form__failure" role="alert">Không tải được danh mục. <Button onClick={categories.retry} size="sm" variant="secondary">Thử lại</Button></p>}
      {categories.list?.length === 0 && <p>Cửa hàng chưa có danh mục. <Link to="?tab=categorys">Tạo danh mục trước</Link>.</p>}
      {schemaFailure && <p className="hs-product-form__failure" role="alert">{schemaFailure.message} <Button onClick={editor.retrySchema} size="sm" variant="secondary">Thử lại</Button></p>}
      <AdminFormField error={problems.description} label="Mô tả" name="description" onChange={(event) => change({ ...form, description: event.target.value }, "description")}
        rows={5} type="textarea" value={form.description} />
      {kind && kind.optional.length > 0 && <>
        <h3>Thông tin thêm</h3>
        <div className="hs-product-form__fields"><ProductFields fields={kind.optional} form={form} onChange={change} problems={problems} /></div>
      </>}
    </section>
  );
}

export function ProductEditor({ id, accountId, categories, onCreated, onClose }: Props) {
  const editor = useProductEditor({ id, accountId, onCreated });
  const { product, form, kind, schema, problems, failure, busy } = editor;
  const [stock, setStock] = useState<{ sku: StoreSku; label: string }>();
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (Object.keys(problems).length > 0 && !busy) body.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-problem]')?.focus();
    // Only a refused save moves the focus, never the typing that repairs it.
  }, [failure, busy]);

  const back = <Button onClick={onClose} variant="secondary">Về danh sách sản phẩm</Button>;
  if (editor.loadFailure) return <FeedbackState action={back} message={editor.loadFailure.message} state="error" title="Không mở được sản phẩm" />;
  if (!form) return <FeedbackState message="Vui lòng chờ trong giây lát." state="loading" title="Đang mở sản phẩm" />;
  const status = product?.status ?? "draft";
  const unplaced = elsewhere(editor);
  return (
    <section className="hs-product-form">
      <AdminPageHeader action={back} eyebrow="Sản phẩm" title={product?.name ?? "Sản phẩm mới"}
        description={product ? "Thay đổi có hiệu lực với khách ngay khi bạn lưu." : "Lưu nháp lúc nào cũng được. Khách chỉ thấy sản phẩm sau khi bạn đăng bán."} />
      {editor.reopened && <p className="hs-product-form__note" role="status"><span>Đã mở lại nội dung bạn chưa lưu.</span> <Button onClick={editor.startOver} size="sm" variant="secondary">Bỏ nội dung này</Button></p>}
      <div ref={body}>
        <fieldset className="hs-product-form__body" disabled={busy}>
          <About categories={categories} editor={editor} form={form} />
          {kind && schema && <ProductChoices form={form} kind={kind} maxVariants={schema.maxVariants} onChange={editor.change}
            onStock={(sku, label) => setStock({ sku, label })} problems={problems} product={product} />}
          <ProductPictures current={product?.images ?? []} files={editor.files} name={form.name} onChoose={editor.chooseFiles} />
        </fieldset>
      </div>
      <footer className="hs-product-form__actions">
        <div aria-live="polite">
          {editor.done && <p>Đã lưu sản phẩm.</p>}
          {editor.unsaved && !failure && <p>Có thay đổi chưa lưu.</p>}
        </div>
        {failure && <p className="hs-product-form__failure" role="alert">{failure.message}{unplaced.length > 0 && ` ${unplaced.join(" ")}`}</p>}
        {editor.pictureFailure && <p className="hs-product-form__failure" role="alert">Sản phẩm đã lưu nhưng ảnh chưa tải lên được. <Button
          loading={busy} onClick={() => void editor.sendPictures(product!.id)} size="sm" variant="secondary">Tải ảnh lại</Button></p>}
        {failure?.code === "VERSION_CONFLICT"
          ? <Button onClick={editor.startOver} variant="secondary">Bỏ thay đổi và tải bản mới nhất</Button>
          : actions[status].map(({ label, status: next }, index) => <Button key={next} loading={busy && index === 0} disabled={busy || editor.waiting} onClick={() => void editor.save(next)}
            variant={index === 0 ? "primary" : "secondary"}>{label}</Button>)}
      </footer>
      {stock && <StockDialog onClose={() => setStock(undefined)} title={`${product!.name} · ${stock.label}`} variantId={stock.sku.id}
        onDone={() => { setStock(undefined); void editor.refreshStock(); }} />}
    </section>
  );
}
