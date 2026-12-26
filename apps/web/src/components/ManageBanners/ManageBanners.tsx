import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FaEdit, FaImage, FaPlus, FaTrash } from "react-icons/fa";
import { isAxiosError } from "axios";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
  DataTableShell,
} from "../admin/AdminOperations";
import { Button, StatusBadge } from "../ui";
import { createBannerService, deleteBanner, getAllBannersService, updateBannerService } from "../../services/bannerService";
import type { ApiEnvelope } from "../../types/http";
import "./ManageBannersOperations.scss";

type BannerStatus = "active" | "inactive";
export type BannerDto = { id: string; imageUrl: string; name: string; status: BannerStatus; url: string | null };
export type BannerFormState = { name: string; status: BannerStatus; url: string };

const EMPTY_FORM: BannerFormState = { name: "", status: "active", url: "" };

const parseImageUrl = (value: unknown): string => {
  let image = value;
  if (typeof image === "string") {
    const rawImage = image;
    try { image = JSON.parse(rawImage); } catch { return /^https?:\/\//i.test(rawImage) ? rawImage : ""; }
  }
  if (typeof image !== "object" || image === null) return "";
  const url = (image as Record<string, unknown>).url;
  return typeof url === "string" && /^https?:\/\//i.test(url) ? url : "";
};

const parseBanner = (value: unknown): BannerDto | null => {
  if (typeof value !== "object" || value === null) return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || typeof item.name !== "string" || (item.status !== "active" && item.status !== "inactive")) return null;
  if (item.url !== null && item.url !== undefined && typeof item.url !== "string") return null;
  return { id: item.id, imageUrl: parseImageUrl(item.image), name: item.name, status: item.status, url: typeof item.url === "string" ? item.url : null };
};

export const buildBannerPayload = (form: BannerFormState, file: File | null): FormData => {
  const payload = new FormData();
  payload.append("name", form.name.trim());
  payload.append("url", form.url.trim());
  payload.append("status", form.status);
  if (file) payload.append("banner", file);
  return payload;
};

const requestError = (error: unknown, fallback: string): string =>
  isAxiosError<ApiEnvelope<unknown>>(error) ? error.response?.data?.EM || fallback : fallback;

const ManageBanners = () => {
  const [banners, setBanners] = useState<BannerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<BannerDto | null>(null);
  const [toDelete, setToDelete] = useState<BannerDto | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<BannerFormState>(EMPTY_FORM);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const mutationBusy = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await getAllBannersService();
      const data = response.data as ApiEnvelope<unknown>;
      if (+data.EC !== 0 || !Array.isArray(data.DT)) throw new TypeError("Invalid banner response");
      const parsed = data.DT.map(parseBanner);
      if (!parsed.every((banner): banner is BannerDto => banner !== null)) throw new TypeError("Invalid banner response");
      setBanners(parsed);
    } catch (loadError) {
      setError(requestError(loadError, "Không thể tải danh sách banner."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => { if (previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    return term ? banners.filter((banner) => banner.name.toLocaleLowerCase("vi").includes(term)) : banners;
  }, [banners, search]);

  const openForm = (banner: BannerDto | null = null) => {
    if (mutationBusy.current) return;
    setSelected(banner);
    setForm(banner ? { name: banner.name, status: banner.status, url: banner.url ?? "" } : EMPTY_FORM);
    setFile(null);
    setPreviewUrl(banner?.imageUrl ?? "");
    setFieldError(null);
    setMutationError(null);
    setFormOpen(true);
  };

  const handleInput = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setFieldError(null);
    setMutationError(null);
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] ?? null;
    setFile(nextFile);
    setPreviewUrl(nextFile ? URL.createObjectURL(nextFile) : selected?.imageUrl ?? "");
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutationBusy.current) return;
    if (!form.name.trim()) {
      setFieldError("Vui lòng nhập tên banner");
      return;
    }
    if (!selected && !file) {
      setMutationError("Vui lòng chọn ảnh banner trước khi tạo.");
      return;
    }
    mutationBusy.current = true; setSaving(true);
    setMutationError(null);
    try {
      const payload = buildBannerPayload(form, file);
      if (selected) await updateBannerService(selected.id, payload);
      else await createBannerService(payload);
      setFormOpen(false);
      await load();
    } catch (saveError) {
      setMutationError(requestError(saveError, "Không thể lưu banner. Hãy kiểm tra ảnh và thông tin đã nhập."));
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
      await deleteBanner(toDelete.id);
      setToDelete(current => current?.id === toDelete.id ? null : current);
      await load();
    } catch (deleteError) {
      setMutationError(requestError(deleteError, "Không thể xóa banner."));
      setToDelete(current => current?.id === toDelete.id ? null : current);
      if (isAxiosError(deleteError) && deleteError.response?.status === 404) await load();
    } finally {
      mutationBusy.current = false;
      setDeleting(false);
    }
  };

  return (
    <section className="hs-banner-page">
      <AdminPageHeader action={<Button onClick={() => openForm()}><FaPlus /> Thêm banner</Button>} description="Quản lý hình ảnh chiến dịch hiển thị trên trang chủ khách hàng." eyebrow="Nội dung" title="Quản lý banner" />
      {mutationError && !formOpen && <div className="hs-banner-page__error" role="alert">{mutationError}</div>}
      <AdminToolbar onClear={() => setSearch("")} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Tên banner" searchValue={search} />
      <DataTableShell caption="Danh sách banner" empty={filtered.length === 0} error={error} loading={loading} onRetry={() => void load()}>
        <thead><tr><th scope="col">Banner</th><th scope="col">Liên kết</th><th scope="col">Trạng thái</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((banner) => <tr key={banner.id}><td><div className="hs-banner-page__preview">{banner.imageUrl ? <img width="320" height="180" loading="lazy" alt="" src={banner.imageUrl} /> : <span><FaImage /></span>}<strong>{banner.name}</strong></div></td><td>{banner.url ? <a href={banner.url} rel="noreferrer" target="_blank">{banner.url}</a> : "Không có liên kết"}</td><td><StatusBadge status={banner.status === "active" ? "success" : "neutral"}>{banner.status === "active" ? "Đang hiển thị" : "Đang ẩn"}</StatusBadge></td><td><div className="hs-banner-page__actions"><Button aria-label={`Sửa ${banner.name}`} onClick={() => openForm(banner)} size="sm" variant="secondary"><FaEdit /></Button><Button aria-label={`Xóa ${banner.name}`} onClick={() => setToDelete(banner)} size="sm" variant="danger"><FaTrash /></Button></div></td></tr>)}</tbody>
      </DataTableShell>

      <AdminDialog description="Ảnh mới chỉ được tải lên khi bạn chọn tệp; lúc sửa có thể giữ nguyên ảnh hiện tại." footer={<><Button data-autofocus disabled={saving} onClick={() => setFormOpen(false)} variant="secondary">Hủy</Button><Button form="banner-form" loading={saving} type="submit">{selected ? "Lưu thay đổi" : "Tạo banner"}</Button></>} onClose={() => !saving && setFormOpen(false)} open={formOpen} title={selected ? "Sửa banner" : "Thêm banner"}>
        <form className="hs-banner-page__form" id="banner-form" onSubmit={save}>
          {mutationError && <div className="hs-banner-page__error" role="alert">{mutationError}</div>}
          <AdminFormField error={fieldError ?? undefined} label="Tên banner" name="name" onChange={handleInput} required value={form.name} />
          <div className="hs-banner-page__file"><label htmlFor="banner-image">Ảnh banner{!selected && <span aria-hidden="true"> *</span>}</label><input accept="image/*" id="banner-image" name="banner" onChange={handleFile} required={!selected} type="file" />{previewUrl && <img width="320" height="180" loading="lazy" alt="Xem trước banner" onError={() => setPreviewUrl("")} src={previewUrl} />}</div>
          <AdminFormField label="URL đích" name="url" onChange={handleInput} placeholder="https://..." type="text" value={form.url} />
          <AdminFormField label="Trạng thái" name="status" onChange={handleInput} options={[{ label: "Đang hiển thị", value: "active" }, { label: "Ẩn", value: "inactive" }]} type="select" value={form.status} />
        </form>
      </AdminDialog>
      <ConfirmDialog confirmLabel="Xóa banner" description={`Xóa banner ${toDelete?.name ?? "đã chọn"} khỏi hệ thống?`} loading={deleting} onCancel={() => setToDelete(null)} onConfirm={remove} open={Boolean(toDelete)} title="Xác nhận xóa banner" />
    </section>
  );
};

export default ManageBanners;
