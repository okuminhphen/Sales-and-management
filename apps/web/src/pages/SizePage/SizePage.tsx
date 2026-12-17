import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FaEdit, FaPlus, FaRuler, FaTrash } from "react-icons/fa";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
  DataTableShell,
} from "../../components/admin/AdminOperations";
import { Button } from "../../components/ui";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { createSizeThunk, deleteSizeThunk, fetchSizes, updateSizeThunk } from "../../store/slices/sizeSlice";
import type { SizeDto } from "../../types/catalog";
import "./SizeOperations.scss";

export const normalizeSizeName = (value: string): string => value.trim();

const failureMessage = (value: unknown, fallback: string): string => {
  if (typeof value === "string" && value) return value;
  if (value instanceof Error && value.message) return value.message;
  return fallback;
};

const SizePage = () => {
  const dispatch = useAppDispatch();
  const { sizes, status, error, mutationStatus, mutationError } = useAppSelector((state) => state.size);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<SizeDto | null>(null);
  const [toDelete, setToDelete] = useState<SizeDto | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const mutationBusy = useRef(false);

  useEffect(() => {
    if (status === "idle") void dispatch(fetchSizes());
  }, [dispatch, status]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    return term ? sizes.filter((size) => size.name.toLocaleLowerCase("vi").includes(term)) : sizes;
  }, [search, sizes]);

  const openCreate = () => {
    if (mutationBusy.current) return;
    setSelected(null);
    setName("");
    setFieldError(null);
    setLocalError(null);
    setFormOpen(true);
  };

  const openEdit = (size: SizeDto) => {
    if (mutationBusy.current) return;
    setSelected(size);
    setName(size.name);
    setFieldError(null);
    setLocalError(null);
    setFormOpen(true);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutationBusy.current) return;
    const normalizedName = normalizeSizeName(name);
    if (!normalizedName) {
      setFieldError("Vui lòng nhập tên kích thước");
      return;
    }
    mutationBusy.current = true;
    setLocalError(null);
    try {
      if (selected) await dispatch(updateSizeThunk({ id: selected.id, name: normalizedName })).unwrap();
      else await dispatch(createSizeThunk({ name: normalizedName })).unwrap();
      setFormOpen(false);
    } catch (saveError) {
      setLocalError(failureMessage(saveError, "Không thể lưu kích thước."));
    } finally {
      mutationBusy.current = false;
    }
  };

  const remove = async () => {
    if (!toDelete || mutationBusy.current) return;
    mutationBusy.current = true;
    setLocalError(null);
    try {
      await dispatch(deleteSizeThunk(toDelete.id)).unwrap();
      setToDelete(null);
    } catch (deleteError) {
      setLocalError(failureMessage(deleteError, "Không thể xóa kích thước vì đang được sử dụng."));
      setToDelete(null);
    } finally {
      mutationBusy.current = false;
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setName(event.target.value);
    setFieldError(null);
    setLocalError(null);
  };

  const visibleError = localError || mutationError;

  return (
    <section className="hs-size-page">
      <AdminPageHeader action={<Button onClick={openCreate}><FaPlus /> Thêm kích thước</Button>} description="Quản lý các nhãn kích thước được dùng cho biến thể sản phẩm." eyebrow="Danh mục sản phẩm" title="Quản lý kích thước" />
      {visibleError && <div className="hs-size-page__error" role="alert">{visibleError}</div>}
      <AdminToolbar onClear={() => setSearch("")} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Tên kích thước" searchValue={search} />
      <DataTableShell caption="Danh sách kích thước" empty={filtered.length === 0} error={error} loading={status === "loading"} onRetry={() => void dispatch(fetchSizes())}>
        <thead><tr><th scope="col">ID</th><th scope="col">Kích thước</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((size) => <tr key={size.id}><td><code>{size.id}</code></td><td><div className="hs-size-page__name"><FaRuler /><strong>{size.name}</strong></div></td><td><div className="hs-size-page__actions"><Button aria-label={`Sửa ${size.name}`} onClick={() => openEdit(size)} size="sm" variant="secondary"><FaEdit /></Button><Button aria-label={`Xóa ${size.name}`} onClick={() => setToDelete(size)} size="sm" variant="danger"><FaTrash /></Button></div></td></tr>)}</tbody>
      </DataTableShell>

      <AdminDialog description="Dùng tên ngắn, nhất quán như S, M, L hoặc 38, 39, 40." footer={<><Button data-autofocus disabled={mutationStatus === "loading"} onClick={() => setFormOpen(false)} variant="secondary">Hủy</Button><Button form="size-form" loading={mutationStatus === "loading"} type="submit">{selected ? "Lưu thay đổi" : "Tạo kích thước"}</Button></>} onClose={() => mutationStatus !== "loading" && setFormOpen(false)} open={formOpen} title={selected ? "Sửa kích thước" : "Thêm kích thước"}>
        <form className="hs-size-page__form" id="size-form" onSubmit={save}><AdminFormField error={fieldError ?? undefined} label="Tên kích thước" name="name" onChange={handleChange} placeholder="Ví dụ: M" required value={name} />{localError && <div className="hs-size-page__error" role="alert">{localError}</div>}</form>
      </AdminDialog>
      <ConfirmDialog confirmLabel="Xóa kích thước" description={`Xóa kích thước ${toDelete?.name ?? "đã chọn"}? Biến thể đang liên kết có thể khiến thao tác bị từ chối.`} loading={mutationStatus === "loading"} onCancel={() => setToDelete(null)} onConfirm={remove} open={Boolean(toDelete)} title="Xác nhận xóa kích thước" />
    </section>
  );
};

export default SizePage;
