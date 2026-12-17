import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FaEdit, FaPlus, FaTags, FaTrash } from "react-icons/fa";
import { isAxiosError } from "axios";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
  DataTableShell,
} from "../../components/admin/AdminOperations";
import { Button } from "../../components/ui";
import { createCategory, deleteCategory, getAllCategorys, updateCategory } from "../../services/categoryService";
import type { ApiEnvelope } from "../../types/http";
import "./CategoryOperations.scss";

export type CategoryDto = { description: string | null; id: string; name: string };
export type CategoryFormState = { description: string; name: string };

const EMPTY_FORM: CategoryFormState = { description: "", name: "" };

const isCategory = (value: unknown): value is CategoryDto => {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.name === "string"
    && (item.description === null || typeof item.description === "string");
};

export const normalizeCategoryPayload = (form: CategoryFormState): CategoryFormState => ({
  description: form.description.trim(),
  name: form.name.trim(),
});

const requestError = (error: unknown, fallback: string): string =>
  isAxiosError<ApiEnvelope<unknown>>(error) ? error.response?.data?.EM || fallback : fallback;

const Category = () => {
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState<CategoryDto | null>(null);
  const [toDelete, setToDelete] = useState<CategoryDto | null>(null);
  const [form, setForm] = useState<CategoryFormState>(EMPTY_FORM);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const mutationBusy = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await getAllCategorys();
      const data = response.data as ApiEnvelope<unknown>;
      if (+data.EC !== 0 || !Array.isArray(data.DT) || !data.DT.every(isCategory)) throw new TypeError("Invalid category response");
      setCategories(data.DT);
    } catch (loadError) {
      setError(requestError(loadError, "Không thể tải danh sách danh mục."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    if (!term) return categories;
    return categories.filter((category) => [category.name, category.description ?? ""].some((value) => value.toLocaleLowerCase("vi").includes(term)));
  }, [categories, search]);

  const openCreate = () => {
    if (mutationBusy.current) return;
    setSelected(null);
    setForm(EMPTY_FORM);
    setFieldError(null);
    setMutationError(null);
    setFormOpen(true);
  };

  const openEdit = (category: CategoryDto) => {
    if (mutationBusy.current) return;
    setSelected(category);
    setForm({ description: category.description ?? "", name: category.name });
    setFieldError(null);
    setMutationError(null);
    setFormOpen(true);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    setFieldError(null);
    setMutationError(null);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutationBusy.current) return;
    const payload = normalizeCategoryPayload(form);
    if (!payload.name) {
      setFieldError("Vui lòng nhập tên danh mục");
      return;
    }
    mutationBusy.current = true; setSaving(true);
    setMutationError(null);
    try {
      if (selected) await updateCategory(selected.id, payload);
      else await createCategory(payload);
      setFormOpen(false);
      await load();
    } catch (saveError) {
      setMutationError(requestError(saveError, "Không thể lưu danh mục. Hãy kiểm tra lại thông tin."));
    } finally {
      mutationBusy.current = false;
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete || mutationBusy.current) return;
    mutationBusy.current = true;
    setDeleting(true);
    try {
      await deleteCategory(toDelete.id);
      setToDelete(current => current?.id === toDelete.id ? null : current);
      await load();
    } catch (deleteError) {
      setMutationError(requestError(deleteError, "Không thể xóa danh mục vì đang được sử dụng hoặc bạn không có quyền."));
      setToDelete(current => current?.id === toDelete.id ? null : current);
      if (isAxiosError(deleteError) && deleteError.response?.status === 404) await load();
    } finally {
      setDeleting(false);
      mutationBusy.current = false;
    }
  };

  return (
    <section className="hs-category-page">
      <AdminPageHeader action={<Button onClick={openCreate}><FaPlus /> Thêm danh mục</Button>} description="Tổ chức sản phẩm thành các nhóm dễ tìm và dễ quản lý." eyebrow="Danh mục sản phẩm" title="Quản lý danh mục" />
      {mutationError && <div className="hs-category-page__error" role="alert">{mutationError}</div>}
      <AdminToolbar onClear={() => setSearch("")} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Tên hoặc mô tả danh mục" searchValue={search} />
      <DataTableShell caption="Danh sách danh mục" empty={filtered.length === 0} error={error} loading={loading} onRetry={() => void load()}>
        <thead><tr><th scope="col">Danh mục</th><th scope="col">Mô tả</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((category) => <tr key={category.id}><td><div className="hs-category-page__name"><FaTags /><strong>{category.name}</strong></div></td><td>{category.description || "Chưa có mô tả"}</td><td><div className="hs-category-page__actions"><Button aria-label={`Sửa ${category.name}`} onClick={() => openEdit(category)} size="sm" variant="secondary"><FaEdit /></Button><Button aria-label={`Xóa ${category.name}`} onClick={() => setToDelete(category)} size="sm" variant="danger"><FaTrash /></Button></div></td></tr>)}</tbody>
      </DataTableShell>

      <AdminDialog description="Tên danh mục được hiển thị trong bộ lọc sản phẩm của khách hàng." footer={<><Button data-autofocus disabled={saving} onClick={() => setFormOpen(false)} variant="secondary">Hủy</Button><Button form="category-form" loading={saving} type="submit">{selected ? "Lưu thay đổi" : "Tạo danh mục"}</Button></>} onClose={() => !saving && setFormOpen(false)} open={formOpen} title={selected ? "Sửa danh mục" : "Thêm danh mục"}>
        <form className="hs-category-page__form" id="category-form" onSubmit={save}><AdminFormField error={fieldError ?? undefined} label="Tên danh mục" name="name" onChange={handleChange} required value={form.name} /><AdminFormField label="Mô tả" name="description" onChange={handleChange} rows={4} type="textarea" value={form.description} />{mutationError && <div className="hs-category-page__error" role="alert">{mutationError}</div>}</form>
      </AdminDialog>
      <ConfirmDialog confirmLabel="Xóa danh mục" description={`Xóa danh mục ${toDelete?.name ?? "đã chọn"}? Sản phẩm đang liên kết có thể khiến thao tác bị từ chối.`} loading={deleting} onCancel={() => setToDelete(null)} onConfirm={remove} open={Boolean(toDelete)} title="Xác nhận xóa danh mục" />
    </section>
  );
};

export default Category;
