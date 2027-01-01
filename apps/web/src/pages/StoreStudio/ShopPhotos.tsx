import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import FormField from "../../components/storefront/FormField";
import { useLoaded } from "../../components/storefront/blocks/useLoaded";
import { Button } from "../../components/ui";
import { storeStudio, studioError, type ShopPhoto } from "../../services/storeStudio";
import type { BlockOf, StorefrontPage } from "../../services/storefrontPage";
import { photoUrl } from "../../services/photoUrl";

type Picture = BlockOf<"hero" | "story">;
type PhotoList = {
  onUpload: (delta: number) => void;
  selected: (id: string) => boolean; deleting: boolean; remove: (id: string) => Promise<void>;
  storeId: string; photos: ShopPhoto[]; failed: boolean; retry: () => void; add: (photo: ShopPhoto) => void;
};
const Photos = createContext<PhotoList | null>(null);
export const usePhotos = () => useContext(Photos);

/** Draft, assistant and preview share one list. Uploads can finish before the initial list arrives. */
export function ShopPhotos({ storeId, home, children, onUpload }: { onUpload: (delta: number) => void; storeId: string; home: StorefrontPage["home"]; children: ReactNode }) {
  const { data, failed, retry } = useLoaded(storeId, signal => storeStudio.photos(storeId, signal));
  const [uploads, setUploads] = useState<ShopPhoto[]>([]);
  const add = (photo: ShopPhoto) => setUploads(old => [photo, ...old.filter(item => item.id !== photo.id)]);
  const [deleted, setDeleted] = useState(new Set<string>());
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const selected = (id: string) => home.some(block => !(block.type === "hero" && block.style === "plain") && "imageAssetId" in block && block.imageAssetId === id);
  async function remove(id: string) {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await storeStudio.deletePhoto(storeId, id);
      setDeleted(old => new Set(old).add(id));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  }
  const photos = [...uploads, ...(Array.isArray(data) ? data.filter(item => !uploads.some(p => p.id === item.id)) : [])]
    .filter(item => !deleted.has(item.id));
  return <Photos.Provider value={{ onUpload, storeId, photos, failed, retry, add, selected, deleting, remove }}>{children}</Photos.Provider>;
}

type Attempt = { file: File; key: string };

export function PhotoField({ block, error, onChange }: { block: Picture; error?: string; onChange: (block: Picture) => void }) {
  const { onUpload, storeId, photos, failed, retry, add, selected, deleting, remove } = usePhotos()!;
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLButtonElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const active = useRef<AbortController | null>(null);
  const [uploading, setUploading] = useState(false);
  const busy = uploading || deleting;
  const [asked, setAsked] = useState<string>();
  const [deleteError, setDeleteError] = useState("");
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const number = photos.findIndex(photo => photo.id === asked) + 1;
  const [failure, setFailure] = useState<{ attempt?: Attempt; message: string }>();
  const [status, setStatus] = useState("");
  // Text and other fields may change while the upload is in flight.
  const latest = useRef({ block, onChange });
  latest.current = { block, onChange };
  // Let a detached field finish adding to the shop list, but never edit its replacement.
  useLayoutEffect(() => () => { active.current = null; }, []);
  useEffect(() => { if (asked) cancel.current?.focus(); }, [asked]);

  function ask(id: string, button: HTMLButtonElement) {
    if (busy) return;
    setStatus("");
    setDeleteError("");
    if (selected(id)) {
      setAsked(undefined);
      setDeleteError("Hãy bỏ ảnh khỏi khối đang dùng ảnh này trước khi xóa.");
      return;
    }
    trigger.current = button;
    setAsked(id);
  }

  async function confirmRemoval() {
    if (!asked || busy || selected(asked)) return;
    setStatus("Đang xóa ảnh…");
    try {
      await remove(asked);
      setStatus("Đã xóa ảnh.");
      pick.current?.focus();
    } catch (cause) {
      setStatus("");
      setDeleteError(studioError(cause).message);
      trigger.current?.focus();
    } finally {
      setAsked(undefined);
    }
  }

  function choose(id?: string) {
    setAsked(undefined);
    setDeleteError("");
    const { imageAssetId, imageAlt: _alt, ...rest } = latest.current.block;
    if (id !== imageAssetId) latest.current.onChange(id ? { ...rest, imageAssetId: id } : rest);
    setFailure(undefined);
    setStatus(id ? "Đã chọn ảnh." : "Đã bỏ ảnh khỏi khối.");
  }

  async function upload(attempt: Attempt) {
    if (active.current || deleting) return;
    setAsked(undefined);
    setDeleteError("");
    const controller = new AbortController();
    active.current = controller;
    onUpload(1);
    setUploading(true);
    setStatus("Đang tải ảnh lên…");
    try {
      const photo = await storeStudio.uploadPhoto(storeId, attempt.file, attempt.key, controller.signal);
      add(photo);
      if (active.current !== controller) return;
      if (document.activeElement === again.current) pick.current?.focus();
      choose(photo.id);
      setStatus("Đã tải và chọn ảnh.");
    } catch (cause) {
      if (active.current !== controller) return;
      const { code, message } = studioError(cause);
      if (code === "PHOTO_DELETED" && document.activeElement === again.current) pick.current?.focus();
      const permanent = ["PHOTO_DELETED", "PHOTO_TOO_LARGE", "INVALID_PHOTO", "PHOTO_LIMIT", "STORE_SUSPENDED", "VERIFIED_ACCOUNT_REQUIRED"].includes(code ?? "");
      setFailure({ attempt: permanent ? undefined : attempt, message });
      setStatus("");
    } finally {
      onUpload(-1);
      if (active.current === controller) { active.current = null; setUploading(false); }
    }
  }

  return <div className="studio-photo">
    <input hidden aria-label="Chọn tệp ảnh" type="file" ref={input} accept="image/jpeg,image/png,image/webp" onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      const bad = !["image/jpeg", "image/png", "image/webp"].includes(file.type) ? "Chỉ nhận ảnh JPG, PNG hoặc WebP."
        : file.size <= 0 || file.size > 5 * 1024 * 1024 ? "Ảnh phải có dung lượng từ 1 byte đến 5 MB."
        : photos.length >= 100 ? "Cửa hàng đã đủ 100 ảnh. Hãy xóa bớt ảnh trước." : "";
      if (bad) { setFailure({ message: bad }); setStatus(""); return; }
      void upload({ file, key: crypto.randomUUID() });
    }} />
    <Button ref={pick} aria-disabled={busy} variant="secondary" onClick={() => { if (!busy) input.current?.click(); }}>Tải ảnh lên</Button>
    <small>JPG, PNG hoặc WebP, tối đa 5 MB. Mỗi cửa hàng giữ tối đa 100 ảnh.</small>
    <span role="status">{status}</span>
    {failure && <>
      {!busy && <p role="alert">{failure.message}</p>}
      {failure.attempt && <Button ref={again} aria-disabled={busy} variant="ghost"
        onClick={() => { if (failure.attempt) void upload(failure.attempt); }}>Thử lại</Button>}
    </>}
    {failed && <p role="alert">Chưa đọc được ảnh đã tải. <Button variant="ghost" onClick={retry}>Tải lại danh sách</Button></p>}
    {photos.length > 0 && <div className="studio-photo__choices" role="group" aria-label="Chọn ảnh đã tải">
      {photos.map(({ id, url }, index) => <div key={id}>
        <button type="button" aria-label={`Chọn ảnh ${index + 1}`}
          aria-pressed={block.imageAssetId === id} aria-disabled={busy} onClick={() => { if (!busy) choose(id); }}>
          <img src={photoUrl(url, 160, 120)} width="80" height="60" loading="lazy" alt="" />
        </button>
        <Button size="sm" variant="ghost" aria-label={`Xóa ảnh ${index + 1}`} aria-disabled={busy}
          onClick={event => ask(id, event.currentTarget)}>Xóa</Button>
      </div>)}
    </div>}
    {asked && number > 0 && <div className="studio-photo__confirm">
      <img src={photoUrl(photos[number - 1].url, 160, 120)} width="80" height="60" alt="" />
      <span>Xóa ảnh {number} khỏi cửa hàng?</span>
      <Button ref={cancel} size="sm" variant="secondary" aria-disabled={busy}
        onClick={() => { if (!busy) { setAsked(undefined); trigger.current?.focus(); } }}>Giữ ảnh</Button>
      <Button size="sm" aria-label={`Xác nhận xóa ảnh ${number}`} disabled={busy}
        onClick={() => void confirmRemoval()}>Xác nhận xóa</Button>
    </div>}
    {deleteError && <p role="alert">{deleteError}</p>}
    {error && !block.imageAssetId && <p role="alert">{error}</p>}
    {block.imageAssetId ? <>
      <FormField error={error} label="Mô tả ảnh" maxLength={255} value={block.imageAlt ?? ""}
        helperText="Viết điều người không nhìn thấy ảnh cần biết. Để trống nếu ảnh chỉ để trang trí."
        onChange={event => onChange({ ...block, imageAlt: event.target.value })} />
      <Button variant="ghost" aria-disabled={busy} onClick={() => { if (!busy) { pick.current?.focus(); choose(); } }}>Bỏ ảnh</Button>
    </> : block.type === "hero" && <small>Khi chưa chọn ảnh, trang dùng ảnh quảng cáo đang bật hoặc ảnh món mới nhất.</small>}
  </div>;
}
