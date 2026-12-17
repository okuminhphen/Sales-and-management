import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FaBoxOpen, FaEdit, FaPlus, FaTrash } from "react-icons/fa";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
  DataTableShell,
} from "../admin/AdminOperations";
import { Button, StatusBadge } from "../ui";
import { formatV2Money } from "../../services/database-v2.contract";
import { fetchCategory, getProductById } from "../../services/productService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { createProduct, deleteProductAction, fetchProducts, updateProductAction } from "../../store/slices/productSlice";
import { fetchSizes } from "../../store/slices/sizeSlice";
import type { ProductDto } from "../../types/catalog";
import type { ApiEnvelope } from "../../types/http";
import "./ProductsOperations.scss";

type CategoryOption = { id: string; name: string };
export type ProductDescriptionField = { content: string; title: string };
export type ProductFormState = {
  categoryId: string;
  descriptions: ProductDescriptionField[];
  name: string;
  price: string;
  selectedSizeIds: string[];
};

const EMPTY_FORM: ProductFormState = { categoryId: "", descriptions: [{ content: "", title: "Mô tả" }], name: "", price: "", selectedSizeIds: [] };

const isCategoryOption = (value: unknown): value is CategoryOption => {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.name === "string";
};

const parseDescriptions = (value: unknown): ProductDescriptionField[] => {
  let parsed = value;
  try {
    while (typeof parsed === "string" && (parsed.trim().startsWith("[") || parsed.trim().startsWith("\""))) parsed = JSON.parse(parsed);
  } catch {
    return typeof value === "string" && value.trim() ? [{ title: "Mô tả", content: value }] : [{ title: "Mô tả", content: "" }];
  }
  if (!Array.isArray(parsed)) return [{ title: "Mô tả", content: typeof parsed === "string" ? parsed : "" }];
  const fields = parsed.map((item) => {
    if (typeof item !== "object" || item === null) return null;
    const record = item as Record<string, unknown>;
    return { title: typeof record.title === "string" ? record.title : "Mô tả", content: typeof record.content === "string" ? record.content : "" };
  }).filter((item): item is ProductDescriptionField => item !== null);
  return fields.length ? fields : [{ title: "Mô tả", content: "" }];
};

export const parseProductImages = (value: ProductDto["images"]): string[] => {
  let parsed: unknown = value;
  try {
    while (typeof parsed === "string") parsed = JSON.parse(parsed);
  } catch {
    parsed = typeof value === "string" ? value.split(",") : [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.map((image) => typeof image === "string" ? image : typeof image === "object" && image !== null ? (image as Record<string, unknown>).url : "")
    .filter((url): url is string => typeof url === "string" && (/^https?:\/\//i.test(url) || url.startsWith("/")));
};

export const buildProductFormData = (form: ProductFormState, files: readonly File[]): FormData => {
  const data = new FormData();
  data.append("name", form.name.trim());
  data.append("price", form.price.trim());
  data.append("categoryId", form.categoryId);
  data.append("description", JSON.stringify(form.descriptions.map((item) => ({ title: item.title.trim(), content: item.content.trim() })).filter((item) => item.title || item.content)));
  data.append("sizes", JSON.stringify(form.selectedSizeIds.map((sizeId) => ({ sizeId }))));
  files.forEach((file) => data.append("images", file));
  return data;
};

const productToForm = (product: ProductDto): ProductFormState => ({
  categoryId: product.categoryId ?? "",
  descriptions: parseDescriptions(product.description),
  name: product.name,
  price: String(product.price),
  selectedSizeIds: (product.sizes ?? []).map((size) => size.id),
});

const mutationMessage = (value: unknown): string => {
  if (typeof value === "string" && value) return value;
  if (value instanceof Error && value.message) return value.message;
  return "Không thể lưu sản phẩm. Hãy kiểm tra lại thông tin.";
};

const Products = () => {
  const dispatch = useAppDispatch();
  const { products, status, error, createStatus, updateStatus, deleteStatus } = useAppSelector((state) => state.product);
  const { sizes, status: sizeStatus } = useAppSelector((state) => state.size);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ProductDto | null>(null);
  const [toDelete, setToDelete] = useState<ProductDto | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [files, setFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<string[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const mutationBusy = useRef(false);
  const detailBusy = useRef(false);

  const loadCategories = useCallback(async () => {
    setCategoriesError(null);
    try {
      const response = await fetchCategory();
      const data = response.data as ApiEnvelope<unknown>;
      if (+data.EC !== 0 || !Array.isArray(data.DT) || !data.DT.every(isCategoryOption)) throw new TypeError("Invalid category response");
      setCategories(data.DT);
    } catch {
      setCategoriesError("Không thể tải danh mục sản phẩm.");
    }
  }, []);

  useEffect(() => {
    if (status === "idle") void dispatch(fetchProducts());
    if (sizeStatus === "idle") void dispatch(fetchSizes());
    void loadCategories();
  }, [dispatch, loadCategories, sizeStatus, status]);

  useEffect(() => () => filePreviews.forEach((url) => URL.revokeObjectURL(url)), [filePreviews]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    return term ? products.filter((product) => product.name.toLocaleLowerCase("vi").includes(term)) : products;
  }, [products, search]);

  const openForm = async (product: ProductDto | null = null) => {
    if (detailBusy.current || mutationBusy.current) return;
    if (product) {
      setLoadingDetail(true);
      detailBusy.current = true;
      try { product = (await getProductById(product.id)).data.DT; }
      catch { setFormError("Không thể tải kích thước hiện tại. Chưa mở form sửa để tránh mất biến thể."); return; }
      finally { detailBusy.current = false; setLoadingDetail(false); }
    }
    setSelected(product);
    setForm(product ? productToForm(product) : EMPTY_FORM);
    setFiles([]);
    setFilePreviews([]);
    setFormError(null);
    setFormOpen(true);
  };

  const handleField = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setFormError(null);
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFiles = Array.from(event.target.files ?? []);
    setFiles(nextFiles);
    setFilePreviews(nextFiles.map((file) => URL.createObjectURL(file)));
    setFormError(null);
  };

  const toggleSize = (sizeId: string) => {
    setForm((current) => ({ ...current, selectedSizeIds: current.selectedSizeIds.includes(sizeId) ? current.selectedSizeIds.filter((id) => id !== sizeId) : [...current.selectedSizeIds, sizeId] }));
  };

  const updateDescription = (index: number, field: keyof ProductDescriptionField, value: string) => {
    setForm((current) => ({ ...current, descriptions: current.descriptions.map((description, itemIndex) => itemIndex === index ? { ...description, [field]: value } : description) }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutationBusy.current) return;
    if (!form.name.trim() || !form.price.trim() || !form.categoryId || form.selectedSizeIds.length === 0) {
      setFormError("Vui lòng nhập tên, giá, danh mục và chọn ít nhất một kích thước.");
      return;
    }
    if (!formatV2Money(form.price)) {
      setFormError("Giá sản phẩm chưa đúng định dạng số tiền.");
      return;
    }
    if (!selected && files.length === 0) {
      setFormError("Vui lòng chọn ít nhất một ảnh sản phẩm.");
      return;
    }
    mutationBusy.current = true;
    try {
      const payload = buildProductFormData(form, files);
      if (selected) await dispatch(updateProductAction({ id: selected.id, productData: payload })).unwrap();
      else await dispatch(createProduct(payload)).unwrap();
      setFormOpen(false);
      await dispatch(fetchProducts());
    } catch (saveError) {
      setFormError(mutationMessage(saveError));
    } finally {
      mutationBusy.current = false;
    }
  };

  const remove = async () => {
    if (!toDelete || mutationBusy.current) return;
    mutationBusy.current = true;
    try {
      await dispatch(deleteProductAction(toDelete.id)).unwrap();
      setToDelete(null);
    } catch (deleteError) {
      setFormError(mutationMessage(deleteError));
      setToDelete(null);
    } finally {
      mutationBusy.current = false;
    }
  };

  const saving = createStatus === "loading" || updateStatus === "loading";

  return (
    <section className="hs-manage-products">
      <AdminPageHeader action={<Button onClick={() => openForm()}><FaPlus /> Thêm sản phẩm</Button>} description="Quản lý thông tin catalog, kích thước và hình ảnh sản phẩm." eyebrow="Catalog" title="Quản lý sản phẩm" />
      {(categoriesError || (!formOpen && formError)) && <div className="hs-manage-products__error" role="alert">{categoriesError || formError}</div>}
      <AdminToolbar onClear={() => setSearch("")} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Tên sản phẩm" searchValue={search} />
      <DataTableShell caption="Danh sách sản phẩm" empty={filtered.length === 0} error={error} loading={status === "loading"} onRetry={() => void dispatch(fetchProducts())}>
        <thead><tr><th scope="col">Sản phẩm</th><th scope="col">Danh mục</th><th scope="col">Giá</th><th scope="col">Kích thước</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((product) => {
          const images = parseProductImages(product.images);
          const category = categories.find((item) => item.id === product.categoryId);
          return <tr key={product.id}><td><div className="hs-manage-products__product">{images[0] ? <img alt="" src={images[0]} /> : <span><FaBoxOpen /></span>}<div><strong>{product.name}</strong><small>Mã: {product.id}</small></div></div></td><td>{category?.name ?? "Chưa phân loại"}</td><td><strong>{formatV2Money(product.price) ? `${formatV2Money(product.price)} ₫` : "—"}</strong></td><td><div className="hs-manage-products__sizes">{(product.sizes ?? []).map((size) => <StatusBadge key={size.id}>{size.name}</StatusBadge>)}</div></td><td><div className="hs-manage-products__actions"><Button aria-label={`Sửa ${product.name}`} onClick={() => openForm(product)} size="sm" variant="secondary"><FaEdit /></Button><Button aria-label={`Xóa ${product.name}`} onClick={() => setToDelete(product)} size="sm" variant="danger"><FaTrash /></Button></div></td></tr>;
        })}</tbody>
      </DataTableShell>

      <AdminDialog description="Các kích thước được đồng bộ thành biến thể. Chỉ tải ảnh mới khi muốn thay bộ ảnh hiện tại." footer={<><Button data-autofocus disabled={saving} onClick={() => setFormOpen(false)} variant="secondary">Hủy</Button><Button form="product-form" loading={saving} type="submit">{selected ? "Lưu thay đổi" : "Tạo sản phẩm"}</Button></>} onClose={() => !saving && setFormOpen(false)} open={formOpen} title={selected ? "Sửa sản phẩm" : "Thêm sản phẩm"}>
        <form className="hs-manage-products__form" id="product-form" onSubmit={save}>
          {formError && <div className="hs-manage-products__error" role="alert">{formError}</div>}
          <AdminFormField label="Tên sản phẩm" name="name" onChange={handleField} required value={form.name} />
          <div className="hs-manage-products__form-grid"><AdminFormField label="Giá bán" name="price" onChange={handleField} placeholder="129000.0000" required value={form.price} /><AdminFormField label="Danh mục" name="categoryId" onChange={handleField} options={[{ label: "Chọn danh mục", value: "" }, ...categories.map((item) => ({ label: item.name, value: item.id }))]} required type="select" value={form.categoryId} /></div>
          <fieldset className="hs-manage-products__descriptions"><legend>Mô tả sản phẩm</legend>{form.descriptions.map((description, index) => <div key={index}><AdminFormField label={`Tiêu đề ${index + 1}`} name={`description-title-${index}`} onChange={(event) => updateDescription(index, "title", event.target.value)} value={description.title} /><AdminFormField label={`Nội dung ${index + 1}`} name={`description-content-${index}`} onChange={(event) => updateDescription(index, "content", event.target.value)} rows={3} type="textarea" value={description.content} /><Button aria-label={`Xóa phần mô tả ${index + 1}`} disabled={form.descriptions.length === 1} onClick={() => setForm((current) => ({ ...current, descriptions: current.descriptions.filter((_, itemIndex) => itemIndex !== index) }))} size="sm" variant="danger"><FaTrash /></Button></div>)}<Button onClick={() => setForm((current) => ({ ...current, descriptions: [...current.descriptions, { title: "", content: "" }] }))} size="sm" variant="ghost">Thêm phần mô tả</Button></fieldset>
          <fieldset className="hs-manage-products__size-picker"><legend>Kích thước *</legend>{sizes.map((size) => <label key={size.id}><input checked={form.selectedSizeIds.includes(size.id)} onChange={() => toggleSize(size.id)} type="checkbox" /><span>{size.name}</span></label>)}</fieldset>
          <div className="hs-manage-products__file"><label htmlFor="product-images">{selected ? "Thay bộ ảnh" : "Ảnh sản phẩm *"}</label><input accept="image/*" id="product-images" multiple onChange={handleFiles} required={!selected} type="file" /><div>{(filePreviews.length ? filePreviews : selected ? parseProductImages(selected.images) : []).map((url) => <img alt="Xem trước sản phẩm" key={url} src={url} />)}</div></div>
        </form>
      </AdminDialog>
      <ConfirmDialog confirmLabel="Xóa sản phẩm" description={`Xóa sản phẩm ${toDelete?.name ?? "đã chọn"}? Các liên kết biến thể có thể khiến thao tác bị từ chối.`} loading={deleteStatus === "loading"} onCancel={() => setToDelete(null)} onConfirm={remove} open={Boolean(toDelete)} title="Xác nhận xóa sản phẩm" />
    </section>
  );
};

export default Products;
